use super::*;
use axum::body::to_bytes;

mod reads;

const SPAMMER: &str = "spammer";
const VIEWER: &str = "viewer";
const OTHER: &str = "other";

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

fn shadow_input(target_type: &str, target_id: &str, reason: &str) -> DirectBanInput {
    DirectBanInput {
        target_type: target_type.into(),
        target_id: target_id.into(),
        reason: reason.into(),
        note: "same link in every post".into(),
        kind: Some("shadow".into()),
        rule: None,
        legal_basis: None,
    }
}

fn shadow_report_input(reason: &str) -> ProposeAccountRestrictionInput {
    ProposeAccountRestrictionInput {
        reason: reason.into(),
        note: "same link in every post".into(),
        kind: Some("shadow".into()),
        rule: None,
        legal_basis: None,
    }
}

async fn json_of(response: Response) -> Value {
    let bytes = to_bytes(response.into_body(), 256 * 1024).await.unwrap();
    serde_json::from_slice(&bytes).unwrap()
}

async fn shadowban_post(
    state: &AppState,
    actor: &str,
    target_type: &str,
    target_id: &str,
) -> Result<Value, ApiError> {
    let response = ban_content_author(
        State(state.clone()),
        Extension(UserId(actor.into())),
        Json(shadow_input(target_type, target_id, "spam")),
    )
    .await?;
    Ok(json_of(response).await)
}

async fn shadowban_report(
    state: &AppState,
    actor: &str,
    report_id: &str,
    reason: &str,
) -> Result<Value, ApiError> {
    let response = ban_report_author(
        State(state.clone()),
        Extension(UserId(actor.into())),
        Path(report_id.into()),
        Json(shadow_report_input(reason)),
    )
    .await?;
    Ok(json_of(response).await)
}

async fn lift(state: &AppState) {
    restore_account_restriction(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Path(SPAMMER.into()),
        Json(RestoreAccountRestrictionInput {
            reason: "not spam after all".into(),
            note: "appeal reviewed".into(),
        }),
    )
    .await
    .unwrap();
}

async fn seed_spot(db: &PgPool, id: &str, author: &str, topic: &str) {
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup,
             author_id, author_name, created_at)
         VALUES ($1, 51.1, 17.03, $2, $3, FALSE, $4, 'Author', NOW())",
    )
    .bind(id)
    .bind(format!("caption of {id}"))
    .bind(topic)
    .bind(author)
    .execute(db)
    .await
    .unwrap();
    sqlx::query("INSERT INTO spot_topics (spot_id, topic) VALUES ($1, $2)")
        .bind(id)
        .bind(topic)
        .execute(db)
        .await
        .unwrap();
}

/// A spam spot and a spam reply under someone else's spot.
async fn seed(db: &PgPool) {
    for (user, name) in [(SPAMMER, "Tani Spam"), (VIEWER, "Viewer"), (OTHER, "Other")] {
        register_authenticated_account(db, user).await.unwrap();
        seed_user_profile(db, user, name).await;
    }
    seed_spot(db, "spam-spot", SPAMMER, "promocja").await;
    seed_spot(db, "other-spot", OTHER, "kawa").await;
    sqlx::query(
        "INSERT INTO replies (id, spot_id, parent_reply_id, author_id, author_name, body, created_at)
         VALUES ('spam-reply', 'other-spot', NULL, $1, 'Tani Spam', 'buy now', NOW())",
    )
    .bind(SPAMMER)
    .execute(db)
    .await
    .unwrap();
}

async fn seed_reviewing_report(db: &PgPool, id: &str, target_type: &str, target_id: &str) {
    sqlx::query(
        "INSERT INTO reports
            (id, reporter_user_id, target_type, target_id, reason, status,
             reviewer_user_id, created_at, updated_at)
         VALUES ($1, $2, $3, $4, 'Spam', 'reviewing', 'admin', NOW(), NOW())",
    )
    .bind(id)
    .bind(format!("reporter-{id}"))
    .bind(target_type)
    .bind(target_id)
    .execute(db)
    .await
    .unwrap();
}

#[tokio::test]
async fn shadowban_is_operator_only_solo_only_and_spam_only() {
    let solo = lazy_state(true);
    assert!(matches!(
        shadowban_post(&solo, VIEWER, "spot", "spam-spot").await,
        Err(ApiError::Forbidden(_))
    ));
    assert!(matches!(
        shadowban_report(&solo, VIEWER, "report", "spam").await,
        Err(ApiError::Forbidden(_))
    ));
    let dual = lazy_state(false);
    assert!(matches!(
        shadowban_post(&dual, "admin", "spot", "spam-spot").await,
        Err(ApiError::Forbidden(_))
    ));
    assert!(matches!(
        shadowban_report(&dual, "admin", "report", "spam").await,
        Err(ApiError::Forbidden(_))
    ));
    let proposal = propose_account_restriction(
        State(dual),
        Extension(UserId("admin".into())),
        Path("report".into()),
        Json(shadow_report_input("spam")),
    )
    .await;
    assert!(matches!(proposal, Err(ApiError::Forbidden(_))));

    assert!(matches!(
        shadowban_report(&solo, "admin", "report", "harassment").await,
        Err(ApiError::BadRequest(_))
    ));
    let not_spam = ban_content_author(
        State(solo.clone()),
        Extension(UserId("admin".into())),
        Json(shadow_input("spot", "spam-spot", "impersonation")),
    )
    .await;
    assert!(matches!(not_spam, Err(ApiError::BadRequest(_))));
    let mut unknown = shadow_input("spot", "spam-spot", "spam");
    unknown.kind = Some("mute".into());
    let unknown = ban_content_author(
        State(solo),
        Extension(UserId("admin".into())),
        Json(unknown),
    )
    .await;
    assert!(matches!(unknown, Err(ApiError::BadRequest(_))));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn operator_shadowbans_from_a_report_but_never_an_admin_or_themselves() {
    let db = setup_test_db().await;
    seed(&db).await;
    seed_spot(&db, "admin-spot", "admin2", "kawa").await;
    seed_spot(&db, "own-spot", "admin", "kawa").await;
    seed_reviewing_report(&db, "spam-report", "reply", "spam-reply").await;
    seed_reviewing_report(&db, "admin-report", "spot", "admin-spot").await;
    seed_reviewing_report(&db, "own-report", "spot", "own-spot").await;
    let state = solo_state(db);

    for report in ["admin-report", "own-report"] {
        assert!(matches!(
            shadowban_report(&state, "admin", report, "spam").await,
            Err(ApiError::Conflict(_))
        ));
    }
    for spot in ["admin-spot", "own-spot"] {
        assert!(matches!(
            shadowban_post(&state, "admin", "spot", spot).await,
            Err(ApiError::Conflict(_))
        ));
    }
    let admin_actions: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM account_moderation_actions WHERE target_user_id IN ('admin', 'admin2')",
    )
    .fetch_one(&state.db)
    .await
    .unwrap();
    assert_eq!(admin_actions, 0);

    let result = shadowban_report(&state, "admin", "spam-report", "spam")
        .await
        .unwrap();
    assert_eq!(result["activation"]["restrictionKind"], "shadow");
    assert_eq!(result["activation"]["reason"], "spam");
    let status: String = sqlx::query_scalar("SELECT status FROM reports WHERE id = 'spam-report'")
        .fetch_one(&state.db)
        .await
        .unwrap();
    assert_eq!(status, "reviewing");
    assert!(matches!(
        shadowban_post(&state, "admin", "spot", "spam-spot").await,
        Err(ApiError::Conflict(_))
    ));

    let restricted = json_of(
        list_restricted_account_items(State(state.clone()), Extension(UserId("admin".into())))
            .await
            .unwrap(),
    )
    .await;
    assert_eq!(restricted[0]["userId"], SPAMMER);
    assert_eq!(restricted[0]["kind"], "shadow");

    lift(&state).await;
    let account = get_restriction_state(&state.db, SPAMMER).await.unwrap();
    assert_eq!(account.status, "unrestricted");
    let kinds: Vec<&str> = account
        .actions
        .iter()
        .map(|action| action.restriction_kind.as_str())
        .collect();
    assert_eq!(kinds, ["shadow", "shadow", "shadow"]);

    let bad_kind = sqlx::query(
        "INSERT INTO account_moderation_actions
            (id, action_type, target_user_id, report_id, actor_user_id, reason, note,
             restriction_kind)
         VALUES ('bad', 'propose_restriction', 'viewer', 'spam-report', 'admin',
                 'harassment', 'note', 'shadow')",
    )
    .execute(&state.db)
    .await;
    assert!(bad_kind.is_err(), "a shadowban must have the spam reason");
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn direct_shadowban_keeps_the_author_anonymous_and_lists_its_kind() {
    let db = setup_test_db().await;
    seed(&db).await;
    let state = solo_state(db);
    let result = shadowban_post(&state, "admin", "spot", "spam-spot")
        .await
        .unwrap();
    assert_eq!(result["kind"], "shadow");
    assert_eq!(result["reason"], "spam");
    assert!(!result.to_string().contains(SPAMMER));
    let restricted = json_of(
        list_restricted_account_items(State(state.clone()), Extension(UserId("admin".into())))
            .await
            .unwrap(),
    )
    .await;
    assert_eq!(restricted[0]["kind"], "shadow");
    assert_eq!(restricted[0]["targetType"], "spot");
    assert!(matches!(
        list_restricted_account_items(State(state.clone()), Extension(UserId(SPAMMER.into())))
            .await,
        Err(ApiError::Forbidden(_))
    ));
}
