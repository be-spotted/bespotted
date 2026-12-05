use super::super::owner_alert_support::*;
use super::*;

use tower::ServiceExt;

async fn insert_spot(db: &PgPool, id: &str) {
    sqlx::query(
        "INSERT INTO spots (id, latitude, longitude, caption, topics, is_meetup,
                            author_id, author_name, created_at)
         VALUES ($1, 52.0, 21.0, 'Test', '', FALSE, 'creator', 'Creator', NOW())",
    )
    .bind(id)
    .execute(db)
    .await
    .unwrap();
}

async fn insert_notification(db: &PgPool, id: &str, user: &str, minutes_ago: i32) {
    insert_spot(db, &format!("spot-{id}")).await;
    sqlx::query(
        "INSERT INTO notifications (id, user_id, actor_id, spot_id, kind, created_at, read_at)
         VALUES ($1, $2, 'creator', 'spot-' || $1, 'followed_spot',
                 NOW() - make_interval(mins => $3), NOW())",
    )
    .bind(id)
    .bind(user)
    .bind(minutes_ago)
    .execute(db)
    .await
    .unwrap();
}

async fn ids_for(state: &AppState, user: &str) -> Vec<String> {
    list_for(state, user, false)
        .await
        .into_iter()
        .map(|item| item.id)
        .collect()
}

async fn dismiss_as(state: &AppState, user: &str, id: &str) -> Result<StatusCode, ApiError> {
    dismiss_notification(
        State(state.clone()),
        Extension(UserId(user.into())),
        Path(id.into()),
    )
    .await
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn dismissing_removes_only_the_viewers_own_notification() {
    let state = test_state(setup_test_db().await);
    insert_notification(&state.db, "mine-new", "viewer", 1).await;
    insert_notification(&state.db, "mine-old", "viewer", 60).await;
    insert_notification(&state.db, "theirs", "other", 1).await;
    assert_eq!(ids_for(&state, "viewer").await, ["mine-new", "mine-old"]);

    assert_eq!(
        dismiss_as(&state, "viewer", "mine-old").await.unwrap(),
        StatusCode::NO_CONTENT
    );
    // The older, already read row changes neither the newest time nor the
    // unread count, so this also proves the cached list was not served.
    assert_eq!(ids_for(&state, "viewer").await, ["mine-new"]);

    assert!(matches!(
        dismiss_as(&state, "viewer", "theirs").await,
        Err(ApiError::NotFound(_))
    ));
    assert!(matches!(
        dismiss_as(&state, "viewer", "mine-old").await,
        Err(ApiError::NotFound(_))
    ));
    assert_eq!(ids_for(&state, "other").await, ["theirs"]);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn clearing_removes_every_own_notification_and_nobody_elses() {
    let state = test_state(setup_test_db().await);
    insert_notification(&state.db, "mine-1", "viewer", 1).await;
    insert_notification(&state.db, "mine-2", "viewer", 2).await;
    insert_notification(&state.db, "theirs", "other", 1).await;

    let status = clear_notifications(State(state.clone()), Extension(UserId("viewer".into())))
        .await
        .unwrap();

    assert_eq!(status, StatusCode::NO_CONTENT);
    assert!(ids_for(&state, "viewer").await.is_empty());
    assert_eq!(ids_for(&state, "other").await, ["theirs"]);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn clearing_hides_a_moderation_notice_but_keeps_its_record() {
    let state = test_state(setup_test_db().await);
    sqlx::query(
        "INSERT INTO notifications
             (id, user_id, actor_id, spot_id, kind, created_at, target_type, target_id)
         VALUES ('notice', 'viewer', 'system', NULL, $1, NOW(), 'case', 'case-1')",
    )
    .bind(MODERATION_APPROVED_KIND)
    .execute(&state.db)
    .await
    .unwrap();
    let listed = |state: AppState| async move {
        list_notifications(
            State(state),
            Extension(UserId("viewer".into())),
            Query(NotificationQuery {
                limit: None,
                unread_only: None,
                include_operator: None,
                include_moderation: Some(true),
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
        .into_iter()
        .map(|item| item.id)
        .collect::<Vec<_>>()
    };
    assert_eq!(listed(state.clone()).await, ["notice"]);

    clear_notifications(State(state.clone()), Extension(UserId("viewer".into())))
        .await
        .unwrap();

    assert!(listed(state.clone()).await.is_empty());
    let kept: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM notifications WHERE id = 'notice' AND dismissed_at IS NOT NULL",
    )
    .fetch_one(&state.db)
    .await
    .unwrap();
    assert_eq!(kept, 1);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn an_operator_alert_disappears_once_its_queue_is_empty() {
    let state = test_state(setup_test_db().await);
    seed_reportable_user(&state.db).await;
    assert_eq!(report_as(&state, "reporter-1").await, StatusCode::CREATED);
    assert_eq!(list_for(&state, "admin", true).await.len(), 1);

    sqlx::query("UPDATE reports SET status = 'dismissed'")
        .execute(&state.db)
        .await
        .unwrap();

    assert!(list_for(&state, "admin", true).await.is_empty());
    assert_eq!(alert_count(&state.db, "admin", "operator_report").await, 1);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_dismissed_operator_alert_stays_away_until_new_work_arrives() {
    let state = test_state(setup_test_db().await);
    seed_reportable_user(&state.db).await;
    assert_eq!(report_as(&state, "reporter-1").await, StatusCode::CREATED);
    let alert = list_for(&state, "admin", true).await.remove(0);
    sqlx::query("UPDATE reports SET created_at = NOW() - make_interval(mins => 21)")
        .execute(&state.db)
        .await
        .unwrap();
    age_alerts(&state.db, 20).await;

    assert_eq!(
        dismiss_as(&state, "admin", &alert.id).await.unwrap(),
        StatusCode::NO_CONTENT
    );
    run_operator_alert_maintenance(&state).await.unwrap();
    assert!(list_for(&state, "admin", true).await.is_empty());
    assert_eq!(alert_count(&state.db, "admin", "operator_report").await, 1);
    assert!(matches!(
        dismiss_as(&state, "admin", &alert.id).await,
        Err(ApiError::NotFound(_))
    ));

    clear_notifications(State(state.clone()), Extension(UserId("admin2".into())))
        .await
        .unwrap();
    run_operator_alert_maintenance(&state).await.unwrap();
    assert!(list_for(&state, "admin2", true).await.is_empty());

    assert_eq!(report_as(&state, "reporter-2").await, StatusCode::CREATED);
    assert_eq!(list_for(&state, "admin", true).await.len(), 1);
}

#[tokio::test]
async fn dismiss_routes_require_a_signed_in_user() {
    let db = PgPoolOptions::new()
        .connect_lazy("postgres://bespotted:test@127.0.0.1:1/test")
        .unwrap();
    let state = test_state(db);
    let app = notification_dismiss_router()
        .layer(middleware::from_fn_with_state(state.clone(), authenticate))
        .with_state(state);

    for uri in ["/api/notifications/some-id", "/api/notifications"] {
        let response = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("DELETE")
                    .uri(uri)
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(response.status(), StatusCode::UNAUTHORIZED, "{uri}");
    }
}
