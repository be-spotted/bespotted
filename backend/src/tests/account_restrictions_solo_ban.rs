use super::*;
use axum::body::to_bytes;
use axum::extract::FromRequest;

fn solo_state(db: PgPool) -> AppState {
    let mut state = test_state(db);
    state.admin_user_ids = Arc::new(HashSet::from(["admin".to_string()]));
    state.account_restrictions_enabled = true;
    state.account_restrictions_solo_operator = true;
    state
}

fn lazy_state(solo: bool, enabled: bool) -> AppState {
    let db = PgPoolOptions::new()
        .connect_lazy("postgres://bespotted:test@127.0.0.1:1/test")
        .unwrap();
    let mut state = test_state(db);
    state.account_restrictions_enabled = enabled;
    state.account_restrictions_solo_operator = solo;
    state
}

fn ban_input() -> ProposeAccountRestrictionInput {
    ProposeAccountRestrictionInput {
        reason: "repeated harassment".into(),
        note: "three reports reviewed".into(),
        kind: None,
        rule: Some("threats_harassment".into()),
        legal_basis: None,
    }
}

async fn seed_account(db: &PgPool, user_id: &str) {
    register_authenticated_account(db, user_id).await.unwrap();
    seed_user_profile(db, user_id, &format!("User {user_id}")).await;
}

async fn seed_report(db: &PgPool, id: &str, target_type: &str, target_id: &str, status: &str) {
    sqlx::query(
        "INSERT INTO reports
            (id, reporter_user_id, target_type, target_id, reason, status,
             reviewer_user_id, created_at, updated_at)
         VALUES ($1, $2, $3, $4, 'policy report', $5,
                 CASE WHEN $5 = 'reviewing' THEN 'admin' END, NOW(), NOW())",
    )
    .bind(id)
    .bind(format!("reporter-{id}"))
    .bind(target_type)
    .bind(target_id)
    .bind(status)
    .execute(db)
    .await
    .unwrap();
}

async fn seed_spot(db: &PgPool, id: &str, author: &str, anonymous: bool) {
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup,
             author_id, author_name, is_anonymous, created_at)
         VALUES ($1, 52, 21, 'reported post', '', FALSE, $2, 'Author', $3, NOW())",
    )
    .bind(id)
    .bind(author)
    .bind(anonymous)
    .execute(db)
    .await
    .unwrap();
}

async fn ban(state: &AppState, actor: &str, report_id: &str) -> Result<Response, ApiError> {
    ban_report_author(
        State(state.clone()),
        Extension(UserId(actor.into())),
        Path(report_id.into()),
        Json(ban_input()),
    )
    .await
}

async fn json_of(response: Response) -> Value {
    let bytes = to_bytes(response.into_body(), 64 * 1024).await.unwrap();
    serde_json::from_slice(&bytes).unwrap()
}

#[tokio::test]
async fn ban_route_is_closed_outside_solo_mode_and_dual_routes_close_in_solo() {
    for (enabled, solo) in [(true, false), (false, false)] {
        let state = lazy_state(solo, enabled);
        assert!(matches!(
            ban(&state, "admin", "report").await,
            Err(ApiError::Forbidden(_))
        ));
    }
    let solo_state = lazy_state(true, true);
    assert!(matches!(
        ban(&solo_state, "stranger", "report").await,
        Err(ApiError::Forbidden(_))
    ));
    let proposed = propose_account_restriction(
        State(solo_state.clone()),
        Extension(UserId("admin".into())),
        Path("report".into()),
        Json(ban_input()),
    )
    .await;
    assert!(matches!(proposed, Err(ApiError::Forbidden(_))));
    let approved = approve_account_restriction(
        State(solo_state),
        Extension(UserId("admin".into())),
        Path("proposal".into()),
        Json(ResolveAccountRestrictionInput { note: "n".into() }),
    )
    .await;
    assert!(matches!(approved, Err(ApiError::Forbidden(_))));
}

#[tokio::test]
async fn admin_status_reports_ban_capability_per_mode() {
    let cases = [
        (true, true, "admin", true),
        (true, true, "stranger", false),
        (true, false, "admin", false),
        (false, false, "admin", false),
    ];
    for (enabled, solo, user, expected) in cases {
        let response = get_admin_status(
            State(lazy_state(solo, enabled)),
            Extension(UserId(user.into())),
        )
        .await;
        let body = json_of(response).await;
        assert_eq!(body["canBanAccounts"], expected, "{enabled} {solo} {user}");
    }
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn solo_operator_bans_via_user_report_with_append_only_audit() {
    let db = setup_test_db().await;
    seed_account(&db, "abuser").await;
    seed_report(&db, "user-report", "user", "abuser", "reviewing").await;
    let state = solo_state(db);
    state.response_cache.write().await.insert(
        "cached".into(),
        CachedJsonPayload {
            bytes: b"[]".to_vec(),
            expires_at: Instant::now() + StdDuration::from_secs(60),
        },
    );

    let response = ban(&state, "admin", "user-report").await.unwrap();
    assert_eq!(response.headers()[header::CACHE_CONTROL], "no-store");
    let body = json_of(response).await;
    assert_eq!(body["proposal"]["actionType"], "propose_restriction");
    assert_eq!(body["activation"]["actionType"], "activate_restriction");
    assert_eq!(
        body["activation"]["relatedActionId"],
        body["proposal"]["id"]
    );

    let account = get_restriction_state(&state.db, "abuser").await.unwrap();
    assert_eq!(account.status, "restricted");
    assert_eq!(account.actions.len(), 2);
    for action in &account.actions {
        assert_eq!(action.actor_user_id, "admin");
        assert_eq!(action.reason, "repeated harassment");
        assert_eq!(action.note, "three reports reviewed");
        assert_eq!(action.report_id.as_deref(), Some("user-report"));
    }
    let status: String = sqlx::query_scalar("SELECT status FROM reports WHERE id = 'user-report'")
        .fetch_one(&state.db)
        .await
        .unwrap();
    assert_eq!(status, "actioned");
    assert!(state.response_cache.read().await.is_empty());

    let rewrite = sqlx::query("UPDATE account_moderation_actions SET note = 'edited'")
        .execute(&state.db)
        .await;
    assert!(rewrite.is_err());
    let removal = sqlx::query("DELETE FROM account_moderation_actions")
        .execute(&state.db)
        .await;
    assert!(removal.is_err());

    let again = ban(&state, "admin", "user-report").await;
    assert!(matches!(again, Err(ApiError::Conflict(_))));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn solo_ban_requires_claimed_report_and_rejects_self_ban() {
    let db = setup_test_db().await;
    seed_account(&db, "abuser").await;
    seed_account(&db, "admin").await;
    seed_report(&db, "pending-report", "user", "abuser", "pending").await;
    seed_report(&db, "self-report", "user", "admin", "reviewing").await;
    seed_spot(&db, "self-spot", "admin", false).await;
    seed_report(&db, "self-spot-report", "spot", "self-spot", "reviewing").await;
    seed_report(&db, "ghost-report", "spot", "deleted-spot", "reviewing").await;
    sqlx::query(
        "INSERT INTO reports
            (id, reporter_user_id, target_type, target_id, reason, status,
             reviewer_user_id, created_at, updated_at)
         VALUES ('other-claim', 'r', 'user', 'abuser', 'x', 'reviewing',
                 'someone-else', NOW(), NOW())",
    )
    .execute(&db)
    .await
    .unwrap();
    let state = solo_state(db);

    for report in ["pending-report", "other-claim"] {
        assert!(matches!(
            ban(&state, "admin", report).await,
            Err(ApiError::Conflict(_))
        ));
    }
    for report in ["self-report", "self-spot-report"] {
        assert!(matches!(
            ban(&state, "admin", report).await,
            Err(ApiError::Conflict(_))
        ));
    }
    assert!(matches!(
        ban(&state, "admin", "ghost-report").await,
        Err(ApiError::Conflict(_))
    ));
    assert!(matches!(
        ban(&state, "admin", "missing").await,
        Err(ApiError::NotFound(_))
    ));
    let rows: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM account_moderation_actions")
        .fetch_one(&state.db)
        .await
        .unwrap();
    assert_eq!(rows, 0);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn solo_ban_resolves_author_from_spot_and_reply_reports_without_closing_them() {
    let db = setup_test_db().await;
    seed_account(&db, "spot-author").await;
    seed_account(&db, "reply-author").await;
    seed_spot(&db, "anon-spot", "spot-author", true).await;
    seed_spot(&db, "host-spot", "someone", false).await;
    sqlx::query(
        "INSERT INTO replies (id, spot_id, author_id, author_name, body, created_at)
         VALUES ('bad-reply', 'host-spot', 'reply-author', 'Replier', 'rude', NOW())",
    )
    .execute(&db)
    .await
    .unwrap();
    seed_report(&db, "spot-report", "spot", "anon-spot", "reviewing").await;
    seed_report(&db, "reply-report", "reply", "bad-reply", "reviewing").await;
    let state = solo_state(db);

    let spot_ban = json_of(ban(&state, "admin", "spot-report").await.unwrap()).await;
    assert_eq!(spot_ban["activation"]["targetUserId"], "spot-author");
    let reply_ban = json_of(ban(&state, "admin", "reply-report").await.unwrap()).await;
    assert_eq!(reply_ban["activation"]["targetUserId"], "reply-author");
    for user in ["spot-author", "reply-author"] {
        let account = get_restriction_state(&state.db, user).await.unwrap();
        assert_eq!(account.status, "restricted");
        assert_eq!(account.actions.len(), 2);
    }

    let statuses: Vec<String> = sqlx::query_scalar(
        "SELECT status FROM reports WHERE id IN ('spot-report', 'reply-report')",
    )
    .fetch_all(&state.db)
    .await
    .unwrap();
    assert_eq!(statuses, vec!["reviewing", "reviewing"]);
    let hidden = hide_report_target(
        &state.db,
        "spot-report",
        "admin",
        "hide after ban",
        true,
        &HideGround {
            rule: "spam".into(),
            legal_basis: None,
        },
    )
    .await
    .unwrap();
    assert_eq!(hidden.status, "actioned");

    let queue = list_admin_reports(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Query(AdminReportQuery {
            status: Some("reviewing".into()),
            limit: None,
            cursor_priority: None,
            cursor_after: None,
            cursor_id: None,
        }),
    )
    .await
    .unwrap();
    let items = json_of(queue).await;
    let reply_item = items
        .as_array()
        .unwrap()
        .iter()
        .find(|item| item["id"] == "reply-report")
        .unwrap();
    assert_eq!(reply_item["targetAuthorRestricted"], true);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn solo_operator_restores_and_restricted_account_cannot_post() {
    let db = setup_test_db().await;
    seed_account(&db, "abuser").await;
    seed_current_legal_acceptance(&db, "abuser").await;
    seed_report(&db, "user-report", "user", "abuser", "reviewing").await;
    let state = solo_state(db);
    ban(&state, "admin", "user-report").await.unwrap();

    let boundary = "solo-ban-boundary";
    let mut body = String::new();
    for (name, value) in [
        ("latitude", "52.2297"),
        ("longitude", "21.0122"),
        ("caption", "Post od zbanowanego konta"),
        ("topics", "kawa"),
        ("author_name", "Abuser"),
    ] {
        body.push_str(&format!(
            "--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"\r\n\r\n{value}\r\n"
        ));
    }
    body.push_str(&format!("--{boundary}--\r\n"));
    let request = Request::builder()
        .method("POST")
        .uri("/api/spots")
        .header(
            header::CONTENT_TYPE,
            format!("multipart/form-data; boundary={boundary}"),
        )
        .body(Body::from(body))
        .unwrap();
    let multipart = Multipart::from_request(request, &state).await.unwrap();
    let created = create_spot(
        State(state.clone()),
        Extension(UserId("abuser".into())),
        multipart,
    )
    .await;
    assert!(matches!(created, Err(ApiError::AccountRestricted(_))));

    let denied = restore_account_restriction(
        State(state.clone()),
        Extension(UserId("stranger".into())),
        Path("abuser".into()),
        Json(RestoreAccountRestrictionInput {
            reason: "appeal accepted".into(),
            note: "wrong account".into(),
        }),
    )
    .await;
    assert!(matches!(denied, Err(ApiError::Forbidden(_))));

    restore_account_restriction(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Path("abuser".into()),
        Json(RestoreAccountRestrictionInput {
            reason: "appeal accepted".into(),
            note: "wrong account".into(),
        }),
    )
    .await
    .unwrap();
    let account = get_restriction_state(&state.db, "abuser").await.unwrap();
    assert_eq!(account.status, "unrestricted");
    assert_eq!(account.actions.len(), 3);
    assert_eq!(account.actions[2].action_type, "restore_account");
    assert_eq!(account.actions[2].actor_user_id, "admin");
    assert!(
        require_account_unrestricted(&state.db, "abuser")
            .await
            .is_ok()
    );

    let rebanned = ban(&state, "admin", "user-report").await;
    assert!(matches!(rebanned, Err(ApiError::Conflict(_))));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn same_actor_activation_stays_blocked_without_the_solo_ban_path() {
    let db = setup_test_db().await;
    seed_account(&db, "abuser").await;
    seed_report(&db, "user-report", "user", "abuser", "reviewing").await;
    let mut state = test_state(db);
    state.account_restrictions_enabled = true;

    let proposal = propose_restriction(
        &state.db,
        "user-report",
        "admin",
        "reason",
        "note",
        &test_ban_ground(),
    )
    .await
    .unwrap();
    let own_approval =
        resolve_restriction_proposal(&state.db, &proposal.id, "admin", "self approval", true).await;
    assert!(matches!(own_approval, Err(ApiError::Conflict(_))));

    let direct = sqlx::query(
        "INSERT INTO account_moderation_actions
            (id, action_type, target_user_id, report_id, actor_user_id,
             reason, note, related_action_id, rule)
         VALUES ('direct', 'activate_restriction', 'abuser', 'user-report',
                 'admin', 'reason', 'note', $1, 'threats_harassment')",
    )
    .bind(&proposal.id)
    .execute(&state.db)
    .await;
    assert!(direct.is_err());

    let second = resolve_restriction_proposal(&state.db, &proposal.id, "admin2", "second", true)
        .await
        .unwrap();
    assert_eq!(second.actor_user_id, "admin2");
    let independent = restore_account_restriction(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Path("abuser".into()),
        Json(RestoreAccountRestrictionInput {
            reason: "reason".into(),
            note: "note".into(),
        }),
    )
    .await;
    assert!(matches!(independent, Err(ApiError::Conflict(_))));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn restricted_accounts_list_shows_active_bans_for_the_operator_only() {
    let db = setup_test_db().await;
    seed_account(&db, "abuser").await;
    seed_report(&db, "user-report", "user", "abuser", "reviewing").await;
    let state = solo_state(db);

    let empty =
        list_restricted_account_items(State(state.clone()), Extension(UserId("admin".into())))
            .await
            .unwrap();
    assert_eq!(json_of(empty).await.as_array().unwrap().len(), 0);

    ban(&state, "admin", "user-report").await.unwrap();
    let listed = json_of(
        list_restricted_account_items(State(state.clone()), Extension(UserId("admin".into())))
            .await
            .unwrap(),
    )
    .await;
    let items = listed.as_array().unwrap();
    assert_eq!(items.len(), 1);
    assert_eq!(items[0]["userId"], "abuser");
    assert_eq!(items[0]["reason"], "repeated harassment");
    assert_eq!(items[0]["targetType"], "user");

    let denied =
        list_restricted_account_items(State(state), Extension(UserId("stranger".into()))).await;
    assert!(matches!(denied, Err(ApiError::Forbidden(_))));
}
