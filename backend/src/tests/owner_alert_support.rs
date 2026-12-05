use super::push_fake::*;
use super::*;

pub(super) const SECRET_REASON: &str = "Podejrzenie wykorzystywania dzieci";
pub(super) const SECRET_MESSAGE: &str = "Sekretna tresc bledu z adresem Main St 5";

pub(super) async fn seed_reportable_user(db: &PgPool) {
    seed_user_profile(db, "reported-user", "Reported").await;
}

pub(super) async fn report_as(state: &AppState, reporter: &str) -> StatusCode {
    create_report(
        State(state.clone()),
        Extension(UserId(reporter.into())),
        Json(NewReport {
            target_type: "user".into(),
            target_id: "reported-user".into(),
            reason: SECRET_REASON.into(),
            details: None,
            illegal: None,
            good_faith: None,
        }),
    )
    .await
    .expect("the report should be accepted")
    .0
}

pub(super) async fn feedback_as(state: &AppState, author: &str) {
    let _created = create_feedback(
        State(state.clone()),
        Extension(UserId(author.into())),
        Json(NewFeedbackInput {
            category: "bug".into(),
            message: SECRET_MESSAGE.into(),
            app_version: Some("1.2.3".into()),
        }),
    )
    .await
    .expect("the feedback should be accepted");
}

pub(super) async fn alert_users(db: &PgPool, kind: &str) -> Vec<String> {
    sqlx::query_scalar("SELECT user_id FROM notifications WHERE kind = $1 ORDER BY user_id")
        .bind(kind)
        .fetch_all(db)
        .await
        .unwrap()
}

pub(super) async fn count(db: &PgPool, sql: &str) -> i64 {
    sqlx::query_scalar(sql).fetch_one(db).await.unwrap()
}

pub(super) async fn list_for(
    state: &AppState,
    user: &str,
    include_operator: bool,
) -> Vec<NotificationItem> {
    list_notifications(
        State(state.clone()),
        Extension(UserId(user.into())),
        Query(NotificationQuery {
            limit: None,
            unread_only: None,
            include_operator: Some(include_operator),
            include_moderation: None,
            include_account: None,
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

pub(super) async fn register_expo(state: &AppState, user: &str, token: &str, locale: &str) {
    register_push_subscription(
        State(state.clone()),
        Extension(UserId(user.into())),
        Json(PushRegistrationInput {
            platform: "android".into(),
            token: Some(token.into()),
            endpoint: None,
            keys: None,
            locale: Some(locale.into()),
        }),
    )
    .await
    .unwrap();
}

pub(super) async fn push_state(server: &FakePushServer, max_per_hour: i64) -> AppState {
    let mut state = test_state(setup_test_db().await);
    let mut config = test_push_config(&server.url);
    config.max_per_user_per_hour = max_per_hour;
    state.push = Arc::new(PushService::new(config).unwrap());
    state
}

pub(super) async fn alert_count(db: &PgPool, user: &str, kind: &str) -> i64 {
    sqlx::query_scalar("SELECT COUNT(*) FROM notifications WHERE user_id = $1 AND kind = $2")
        .bind(user)
        .bind(kind)
        .fetch_one(db)
        .await
        .unwrap()
}

pub(super) async fn age_alerts(db: &PgPool, minutes: i32) {
    sqlx::query(
        "UPDATE notifications SET created_at = NOW() - make_interval(mins => $1)
         WHERE spot_id IS NULL",
    )
    .bind(minutes)
    .execute(db)
    .await
    .unwrap();
}
