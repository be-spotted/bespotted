use super::*;
use axum::body::to_bytes;

const TARGET: &str = "banned-user";
const OTHER: &str = "bystander";

fn solo_state(db: PgPool) -> AppState {
    let mut state = test_state(db);
    state.admin_user_ids = Arc::new(HashSet::from(["admin".to_string()]));
    state.account_restrictions_enabled = true;
    state.account_restrictions_solo_operator = true;
    state
}

async fn json_of(response: Response) -> Value {
    let bytes = to_bytes(response.into_body(), 256 * 1024).await.unwrap();
    serde_json::from_slice(&bytes).unwrap()
}

async fn seed(db: &PgPool) {
    for user in [TARGET, OTHER] {
        register_authenticated_account(db, user).await.unwrap();
        seed_user_profile(db, user, user).await;
    }
    sqlx::query(
        "INSERT INTO reports
            (id, reporter_user_id, target_type, target_id, reason, status,
             reviewer_user_id, created_at, updated_at)
         VALUES ('user-report', $1, 'user', $2, 'Spam', 'reviewing', 'admin', NOW(), NOW())",
    )
    .bind(OTHER)
    .bind(TARGET)
    .execute(db)
    .await
    .unwrap();
}

fn ban_input(rule: Option<&str>, legal_basis: Option<&str>) -> ProposeAccountRestrictionInput {
    ProposeAccountRestrictionInput {
        reason: "Wysyłałeś groźby w trzech komentarzach.".into(),
        note: "three reports reviewed".into(),
        kind: None,
        rule: rule.map(Into::into),
        legal_basis: legal_basis.map(Into::into),
    }
}

async fn ban(
    state: &AppState,
    input: ProposeAccountRestrictionInput,
) -> Result<Response, ApiError> {
    ban_report_author(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Path("user-report".into()),
        Json(input),
    )
    .await
}

async fn own_statement(state: &AppState, user: &str) -> Value {
    let response =
        get_own_account_restriction(State(state.clone()), Extension(UserId(user.into())))
            .await
            .unwrap();
    assert_eq!(response.headers()[header::CACHE_CONTROL], "no-store");
    json_of(response).await["restriction"].clone()
}

async fn notices(state: &AppState, user: &str, include_account: bool) -> Vec<NotificationItem> {
    list_notifications(
        State(state.clone()),
        Extension(UserId(user.into())),
        Query(NotificationQuery {
            limit: Some(40),
            unread_only: None,
            include_operator: None,
            include_moderation: Some(true),
            include_account: Some(include_account),
            include_mentions: None,
            include_replies: None,
            include_likes: None,
            include_event_reminders: None,
        }),
    )
    .await
    .unwrap()
    .0
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_ban_needs_a_rule_from_every_path_and_in_the_database() {
    let db = setup_test_db().await;
    seed(&db).await;
    let state = solo_state(db);

    let without_rule = ban(&state, ban_input(None, None)).await;
    assert!(matches!(without_rule, Err(ApiError::BadRequest(_))));
    let illegal_without_basis = ban(&state, ban_input(Some("illegal_content"), None)).await;
    assert!(matches!(
        illegal_without_basis,
        Err(ApiError::BadRequest(_))
    ));
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, author_id, author_name, created_at)
         VALUES ('post', 51.1, 17.0, 'post', '', FALSE, $1, 'Author', NOW())",
    )
    .bind(TARGET)
    .execute(&state.db)
    .await
    .unwrap();
    let direct = ban_content_author(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Json(DirectBanInput {
            target_type: "spot".into(),
            target_id: "post".into(),
            reason: "spam links".into(),
            note: "seen in the feed".into(),
            kind: None,
            rule: None,
            legal_basis: None,
        }),
    )
    .await;
    assert!(matches!(direct, Err(ApiError::BadRequest(_))));

    let raw = sqlx::query(
        "INSERT INTO account_moderation_actions
            (id, action_type, target_user_id, report_id, actor_user_id, reason, note, created_at)
         VALUES ('raw', 'propose_restriction', $1, 'user-report', 'admin', 'r', 'n', NOW())",
    )
    .bind(TARGET)
    .execute(&state.db)
    .await;
    assert!(
        raw.is_err(),
        "the database must refuse a ban without a rule"
    );
    assert!(own_statement(&state, TARGET).await.is_null());
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn the_statement_reaches_the_banned_account_and_nobody_else() {
    let db = setup_test_db().await;
    seed(&db).await;
    let state = solo_state(db);
    let body = json_of(
        ban(
            &state,
            ban_input(Some("illegal_content"), Some("art. 190 kk")),
        )
        .await
        .unwrap(),
    )
    .await;
    let activation_id = body["activation"]["id"].as_str().unwrap().to_owned();
    assert_eq!(body["activation"]["rule"], "illegal_content");

    let statement = own_statement(&state, TARGET).await;
    assert_eq!(statement["reference"], activation_id.as_str());
    assert_eq!(statement["kind"], "ban");
    assert_eq!(statement["rule"], "illegal_content");
    assert_eq!(statement["legalBasis"], "art. 190 kk");
    assert_eq!(
        statement["facts"],
        "Wysyłałeś groźby w trzech komentarzach."
    );
    assert_eq!(statement["automatedDetection"], false);
    assert!(statement.get("note").is_none());
    assert!(own_statement(&state, OTHER).await.is_null());

    let mine = notices(&state, TARGET, true).await;
    let notice = mine
        .iter()
        .find(|item| item.kind == ACCOUNT_RESTRICTED_KIND)
        .expect("the banned account is told");
    let info = notice.moderation.as_ref().unwrap();
    assert_eq!(info.target_type.as_deref(), Some("account"));
    assert_eq!(info.reference.as_deref(), Some(activation_id.as_str()));
    assert_eq!(info.rule.as_deref(), Some("illegal_content"));
    assert_eq!(info.legal_basis.as_deref(), Some("art. 190 kk"));
    assert_eq!(info.automated_detection, Some(false));
    assert_eq!(
        info.facts.as_deref(),
        Some("Wysyłałeś groźby w trzech komentarzach.")
    );
    assert!(
        notices(&state, TARGET, false)
            .await
            .iter()
            .all(|item| !ACCOUNT_NOTICE_KINDS.contains(&item.kind.as_str())),
        "a released client that does not ask gets no account notice"
    );
    assert!(
        notices(&state, OTHER, true)
            .await
            .iter()
            .all(|item| !ACCOUNT_NOTICE_KINDS.contains(&item.kind.as_str()))
    );

    mark_notifications_read(
        State(state.clone()),
        Extension(UserId(TARGET.into())),
        Query(MarkReadQuery {
            include_moderation: Some(true),
            include_account: Some(true),
            spot_id: None,
            id: Some(notice.id.clone()),
        }),
    )
    .await
    .expect("a banned account can mark its account notice read");

    let write = require_account_unrestricted(&state.db, TARGET)
        .await
        .unwrap_err();
    assert!(matches!(write, ApiError::AccountRestricted(_)));
    let error = json_of(write.into_response()).await;
    assert_eq!(error["code"], "forbidden");
    assert_eq!(error["accountRestricted"], true);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn lifting_a_ban_tells_the_account_and_clears_the_statement() {
    let db = setup_test_db().await;
    seed(&db).await;
    let state = solo_state(db);
    ban(&state, ban_input(Some("threats_harassment"), None))
        .await
        .unwrap();
    restore_account_restriction(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Path(TARGET.into()),
        Json(RestoreAccountRestrictionInput {
            reason: "appeal accepted".into(),
            note: "appeal reviewed".into(),
        }),
    )
    .await
    .unwrap();
    assert!(own_statement(&state, TARGET).await.is_null());
    let kinds: Vec<String> = notices(&state, TARGET, true)
        .await
        .into_iter()
        .map(|item| item.kind)
        .collect();
    assert!(kinds.contains(&ACCOUNT_RESTRICTED_KIND.to_string()));
    assert!(kinds.contains(&ACCOUNT_RESTORED_KIND.to_string()));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_shadowban_stays_silent_and_only_for_spam() {
    let db = setup_test_db().await;
    seed(&db).await;
    let state = solo_state(db);
    let not_spam = ban(
        &state,
        ProposeAccountRestrictionInput {
            kind: Some("shadow".into()),
            reason: "spam".into(),
            ..ban_input(Some("threats_harassment"), None)
        },
    )
    .await;
    assert!(matches!(not_spam, Err(ApiError::BadRequest(_))));

    let body = json_of(
        ban(
            &state,
            ProposeAccountRestrictionInput {
                kind: Some("shadow".into()),
                reason: "spam".into(),
                ..ban_input(None, None)
            },
        )
        .await
        .unwrap(),
    )
    .await;
    assert_eq!(body["activation"]["restrictionKind"], "shadow");
    assert_eq!(body["activation"]["rule"], "spam");
    assert!(own_statement(&state, TARGET).await.is_null());
    assert!(
        notices(&state, TARGET, true)
            .await
            .iter()
            .all(|item| !ACCOUNT_NOTICE_KINDS.contains(&item.kind.as_str()))
    );
    require_account_unrestricted(&state.db, TARGET)
        .await
        .expect("a shadowed account keeps writing");

    let raw = sqlx::query(
        "INSERT INTO account_moderation_actions
            (id, action_type, target_user_id, report_id, actor_user_id, reason, note,
             restriction_kind, rule, created_at)
         VALUES ('raw-shadow', 'propose_restriction', $1, 'user-report', 'admin', 'spam', 'n',
                 'shadow', 'threats_harassment', NOW())",
    )
    .bind(OTHER)
    .execute(&state.db)
    .await;
    assert!(raw.is_err(), "a shadowban cannot carry another rule");
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn deleting_a_banned_account_removes_its_notices_and_keeps_the_audit() {
    let db = setup_test_db().await;
    seed(&db).await;
    let state = solo_state(db);
    ban(&state, ban_input(Some("spam"), None)).await.unwrap();
    let _ = delete_current_user_data(State(state.clone()), Extension(UserId(TARGET.into())))
        .await
        .expect("a banned account can delete its data");

    let notices: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM notifications WHERE user_id = $1")
        .bind(TARGET)
        .fetch_one(&state.db)
        .await
        .unwrap();
    assert_eq!(notices, 0);
    let audit: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM account_moderation_actions
         WHERE target_user_id = $1 AND rule = 'spam'",
    )
    .bind(TARGET)
    .fetch_one(&state.db)
    .await
    .unwrap();
    assert_eq!(audit, 2, "the append-only audit stays, like content hides");
}
