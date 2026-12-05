use super::*;
use axum::body::to_bytes;

const AUTHOR: &str = "secret-author";

fn solo_state(db: PgPool) -> AppState {
    let mut state = test_state(db);
    state.account_restrictions_solo_operator = true;
    state
}

fn lazy_state(solo: bool) -> AppState {
    let db = PgPoolOptions::new()
        .connect_lazy("postgres://bespotted:test@127.0.0.1:1/test")
        .unwrap();
    let mut state = test_state(db);
    state.account_restrictions_solo_operator = solo;
    state
}

fn hide_input(target_type: &str, target_id: &str) -> DirectHideInput {
    DirectHideInput {
        target_type: target_type.into(),
        target_id: target_id.into(),
        note: Some("seen in the feed".into()),
        notify_author: None,
        rule: Some("spam".into()),
        legal_basis: None,
    }
}

fn ban_input(target_type: &str, target_id: &str) -> DirectBanInput {
    DirectBanInput {
        target_type: target_type.into(),
        target_id: target_id.into(),
        reason: "repeated spam".into(),
        note: "seen in the feed".into(),
        kind: None,
        rule: Some("threats_harassment".into()),
        legal_basis: None,
    }
}

async fn hide(state: &AppState, actor: &str, input: DirectHideInput) -> Result<Value, ApiError> {
    let response = hide_moderation_target(
        State(state.clone()),
        Extension(UserId(actor.into())),
        Json(input),
    )
    .await?;
    assert_eq!(response.headers()[header::CACHE_CONTROL], "no-store");
    Ok(json_of(response).await)
}

async fn ban(state: &AppState, actor: &str, input: DirectBanInput) -> Result<Value, ApiError> {
    let response = ban_content_author(
        State(state.clone()),
        Extension(UserId(actor.into())),
        Json(input),
    )
    .await?;
    assert_eq!(response.headers()[header::CACHE_CONTROL], "no-store");
    Ok(json_of(response).await)
}

async fn json_of(response: Response) -> Value {
    let bytes = to_bytes(response.into_body(), 64 * 1024).await.unwrap();
    serde_json::from_slice(&bytes).unwrap()
}

async fn seed_content(db: &PgPool, spot_author: &str) {
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup,
             author_id, author_name, is_anonymous, created_at)
         VALUES ('anon-spot', 52, 21, 'anonymous post', '', FALSE, $1, 'Author', TRUE, NOW())",
    )
    .bind(spot_author)
    .execute(db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO replies
            (id, spot_id, parent_reply_id, author_id, author_name, body, created_at)
         VALUES
            ('root', 'anon-spot', NULL, 'replier', 'Replier', 'Root', NOW()),
            ('child', 'anon-spot', 'root', 'other', 'Other', 'Child', NOW()),
            ('kept', 'anon-spot', NULL, 'other', 'Other', 'Kept', NOW())",
    )
    .execute(db)
    .await
    .unwrap();
}

async fn seed_report(db: &PgPool, id: &str, target_type: &str, target_id: &str) {
    sqlx::query(
        "INSERT INTO reports
            (id, reporter_user_id, target_type, target_id, reason, status, created_at)
         VALUES ($1, $2, $3, $4, 'reason', 'pending', NOW())",
    )
    .bind(id)
    .bind(format!("reporter-{id}"))
    .bind(target_type)
    .bind(target_id)
    .execute(db)
    .await
    .unwrap();
}

async fn report_status(db: &PgPool, id: &str) -> String {
    sqlx::query_scalar("SELECT status FROM reports WHERE id = $1")
        .bind(id)
        .fetch_one(db)
        .await
        .unwrap()
}

async fn feed_ids(state: &AppState) -> Vec<String> {
    let query = Query(SpotQuery {
        lat: None,
        lng: None,
        id: None,
        following_only: None,
        hide_official: None,
        saved_only: None,
        topic: None,
        meetup_only: None,
        cursor_before: None,
        cursor_distance: None,
        cursor_id: None,
        sort: None,
        min_distance_km: None,
        radius_km: None,
        limit: None,
    });
    let spots = list_spots(
        State(state.clone()),
        Extension(UserId("viewer".into())),
        query,
    )
    .await
    .unwrap()
    .0;
    spots.into_iter().map(|spot| spot.id).collect()
}

async fn reply_ids(state: &AppState) -> Vec<String> {
    let query = Query(ReplyQuery {
        limit: None,
        cursor_after: None,
        cursor_id: None,
    });
    let replies = list_replies(
        State(state.clone()),
        Extension(UserId("viewer".into())),
        Path("anon-spot".into()),
        query,
    )
    .await
    .unwrap()
    .0;
    replies.into_iter().map(|reply| reply.id).collect()
}

#[tokio::test]
async fn direct_actions_are_admin_only_and_ban_needs_solo_mode() {
    let state = lazy_state(true);
    assert!(matches!(
        hide(&state, "viewer", hide_input("spot", "anon-spot")).await,
        Err(ApiError::Forbidden(_))
    ));
    assert!(matches!(
        ban(&state, "viewer", ban_input("spot", "anon-spot")).await,
        Err(ApiError::Forbidden(_))
    ));
    assert!(matches!(
        ban(&lazy_state(false), "admin", ban_input("spot", "anon-spot")).await,
        Err(ApiError::Forbidden(_))
    ));
    assert!(matches!(
        ban(&state, "admin", ban_input("user", "anon-spot")).await,
        Err(ApiError::BadRequest(_))
    ));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn operator_hides_an_anonymous_spot_without_a_report() {
    let db = setup_test_db().await;
    seed_content(&db, AUTHOR).await;
    seed_report(&db, "spot-report", "spot", "anon-spot").await;
    seed_report(&db, "reply-report", "reply", "child").await;
    let state = test_state(db);
    assert!(feed_ids(&state).await.contains(&"anon-spot".to_string()));

    let action = hide(&state, "admin", hide_input("spot", "anon-spot"))
        .await
        .unwrap();
    assert_eq!(action["actionType"], "hide_target");
    assert_eq!(action["reportId"], Value::Null);
    assert!(!action.to_string().contains(AUTHOR));

    assert!(!feed_ids(&state).await.contains(&"anon-spot".to_string()));
    assert_eq!(report_status(&state.db, "spot-report").await, "actioned");
    assert_eq!(report_status(&state.db, "reply-report").await, "actioned");
    let notices = list_moderation_notifications(&state.db, AUTHOR, 10, false, false)
        .await
        .unwrap();
    assert_eq!(notices.len(), 1);
    let notice = notices[0].moderation.as_ref().unwrap();
    assert_eq!(notice.rule.as_deref(), Some("spam"));
    assert_eq!(notice.automated_detection, Some(false));

    assert!(matches!(
        hide(&state, "admin", hide_input("spot", "anon-spot")).await,
        Err(ApiError::Conflict(_))
    ));
    let hidden = json_of(
        list_hidden_moderation_items(State(state.clone()), Extension(UserId("admin".into())))
            .await
            .unwrap(),
    )
    .await;
    assert_eq!(hidden[0]["targetId"], "anon-spot");
    assert_eq!(hidden[0]["reportId"], Value::Null);
    assert_eq!(hidden[0]["caseId"], Value::Null);

    restore_moderation_target(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Json(RestoreModerationTargetInput {
            target_type: "spot".into(),
            target_id: "anon-spot".into(),
            note: "mistake".into(),
        }),
    )
    .await
    .unwrap();
    assert!(feed_ids(&state).await.contains(&"anon-spot".to_string()));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn operator_hides_a_reply_with_its_subtree_and_can_mute_the_notice() {
    let db = setup_test_db().await;
    seed_content(&db, AUTHOR).await;
    let state = test_state(db);
    let mut input = hide_input("reply", "root");
    input.notify_author = Some(false);
    hide(&state, "admin", input).await.unwrap();
    assert_eq!(reply_ids(&state).await, ["kept"]);
    let notices = list_moderation_notifications(&state.db, "replier", 10, false, false)
        .await
        .unwrap();
    assert!(notices.is_empty());

    let mut illegal = hide_input("reply", "kept");
    illegal.rule = Some("illegal_content".into());
    assert!(matches!(
        hide(&state, "admin", illegal).await,
        Err(ApiError::BadRequest(_))
    ));
    assert!(matches!(
        hide(&state, "admin", hide_input("reply", "missing")).await,
        Err(ApiError::Conflict(_))
    ));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn operator_bans_the_author_of_an_anonymous_spot_without_a_report() {
    let db = setup_test_db().await;
    register_authenticated_account(&db, AUTHOR).await.unwrap();
    seed_content(&db, AUTHOR).await;
    seed_report(&db, "user-report", "user", AUTHOR).await;
    let state = solo_state(db);

    let result = ban(&state, "admin", ban_input("spot", "anon-spot"))
        .await
        .unwrap();
    assert_eq!(result["contentType"], "spot");
    assert_eq!(result["contentId"], "anon-spot");
    assert!(!result.to_string().contains(AUTHOR));

    let account = get_restriction_state(&state.db, AUTHOR).await.unwrap();
    assert_eq!(account.status, "restricted");
    assert_eq!(account.actions.len(), 2);
    for action in &account.actions {
        assert_eq!(action.report_id, None);
        assert_eq!(action.content_type.as_deref(), Some("spot"));
        assert_eq!(action.content_id.as_deref(), Some("anon-spot"));
        assert_eq!(action.actor_user_id, "admin");
    }
    assert_eq!(report_status(&state.db, "user-report").await, "actioned");
    assert!(!feed_ids(&state).await.contains(&"anon-spot".to_string()));
    assert!(matches!(
        ban(&state, "admin", ban_input("spot", "anon-spot")).await,
        Err(ApiError::Conflict(_))
    ));

    let restricted = json_of(
        list_restricted_account_items(State(state.clone()), Extension(UserId("admin".into())))
            .await
            .unwrap(),
    )
    .await;
    assert_eq!(restricted[0]["targetType"], "spot");
    assert_eq!(restricted[0]["reportId"], Value::Null);

    restore_account_restriction(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Path(AUTHOR.into()),
        Json(RestoreAccountRestrictionInput {
            reason: "appeal accepted".into(),
            note: "mistake".into(),
        }),
    )
    .await
    .unwrap();
    let account = get_restriction_state(&state.db, AUTHOR).await.unwrap();
    assert_eq!(account.status, "unrestricted");
    assert_eq!(account.actions[2].report_id, None);
    assert_eq!(account.actions[2].content_id.as_deref(), Some("anon-spot"));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn direct_ban_refuses_admins_self_and_missing_content_but_bans_reply_authors() {
    let db = setup_test_db().await;
    seed_content(&db, "admin2").await;
    sqlx::query(
        "INSERT INTO replies
            (id, spot_id, parent_reply_id, author_id, author_name, body, created_at)
         VALUES ('own', 'anon-spot', NULL, 'admin', 'Admin', 'Mine', NOW())",
    )
    .execute(&db)
    .await
    .unwrap();
    let state = solo_state(db);

    for target in [("spot", "anon-spot"), ("reply", "own")] {
        assert!(matches!(
            ban(&state, "admin", ban_input(target.0, target.1)).await,
            Err(ApiError::Conflict(_))
        ));
    }
    assert!(matches!(
        ban(&state, "admin", ban_input("spot", "missing")).await,
        Err(ApiError::NotFound(_))
    ));
    let banned_admins: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM account_moderation_actions
         WHERE target_user_id IN ('admin', 'admin2')",
    )
    .fetch_one(&state.db)
    .await
    .unwrap();
    assert_eq!(banned_admins, 0);

    ban(&state, "admin", ban_input("reply", "root"))
        .await
        .unwrap();
    let account = get_restriction_state(&state.db, "replier").await.unwrap();
    assert_eq!(account.status, "restricted");
    assert_eq!(account.actions[0].content_type.as_deref(), Some("reply"));
}
