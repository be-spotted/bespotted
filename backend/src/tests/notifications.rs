use super::*;

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn notifications_hide_blocked_actors_even_for_visible_spots() {
    let db = setup_test_db().await;
    let state = test_state(db);
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup,
             image_url, media_kind, media_url, media_mime,
             author_id, author_name, created_at)
         VALUES ('notification-spot', 52.0, 21.0, 'Test', '', FALSE,
                 '/uploads/media/notification-thumbnail.jpg', 'video',
                 '/uploads/media/notification.mp4', 'video/mp4',
                 'creator', 'Creator', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO notifications
            (id, user_id, actor_id, spot_id, kind, created_at)
         VALUES ('visible-notification', 'viewer', 'visible-actor',
                 'notification-spot', 'followed_spot', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO notifications
            (id, user_id, actor_id, spot_id, kind, created_at)
         VALUES ('blocked-notification', 'viewer', 'blocked-actor',
                 'notification-spot', 'reply', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO blocks (blocker_id, blocked_id, created_at)
         VALUES ('blocked-actor', 'viewer', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();

    let notifications = list_notifications(
        State(state),
        Extension(UserId("viewer".to_string())),
        Query(NotificationQuery {
            limit: None,
            unread_only: None,
            include_operator: None,
            include_moderation: None,
            include_account: None,
            include_mentions: None,
            include_replies: None,
            include_likes: None,
            include_event_reminders: None,
        }),
    )
    .await
    .expect("Notifications should load");

    assert_eq!(notifications.0.len(), 1);
    assert_eq!(notifications.0[0].id, "visible-notification");
    assert!(
        notifications.0[0]
            .spot
            .as_ref()
            .and_then(|spot| spot.media_url.as_deref())
            .is_some_and(
                |url| url.starts_with("/uploads/media/notification.mp4?expires=")
                    && url.contains("&signature=")
            )
    );
    assert_eq!(
        notifications.0[0]
            .spot
            .as_ref()
            .and_then(|spot| spot.media_kind.as_deref()),
        Some("video")
    );
}

// tests/mod.rs is at the file size limit, so this module hangs off notifications.
#[path = "notification_dismiss.rs"]
mod notification_dismiss;

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn mark_read_with_spot_id_only_marks_that_spot() {
    let db = setup_test_db().await;
    let state = test_state(db);
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, image_url, author_id, author_name, created_at)
         VALUES ('tapped-spot', 52.0, 21.0, 'A', '', FALSE, '', 'actor', 'Actor', NOW()),
                ('other-spot', 52.0, 21.0, 'B', '', FALSE, '', 'actor', 'Actor', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO notifications
            (id, user_id, actor_id, spot_id, kind, created_at)
         VALUES ('tapped', 'viewer', 'actor', 'tapped-spot', 'followed_spot', NOW()),
                ('other', 'viewer', 'actor', 'other-spot', 'followed_spot', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();

    mark_notifications_read(
        State(state.clone()),
        Extension(UserId("viewer".to_string())),
        Query(MarkReadQuery {
            include_moderation: Some(true),
            include_account: None,
            spot_id: Some("tapped-spot".to_string()),
            id: None,
        }),
    )
    .await
    .unwrap();

    let unread: Vec<String> = sqlx::query_scalar(
        "SELECT id FROM notifications WHERE user_id = 'viewer' AND read_at IS NULL ORDER BY id",
    )
    .fetch_all(&state.db)
    .await
    .unwrap();
    assert_eq!(unread, vec!["other".to_string()]);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn mark_read_with_id_only_marks_that_notification() {
    let db = setup_test_db().await;
    let state = test_state(db);
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, image_url, author_id, author_name, created_at)
         VALUES ('post', 52.0, 21.0, 'A', '', FALSE, '', 'actor', 'Actor', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO notifications
            (id, user_id, actor_id, spot_id, kind, created_at)
         VALUES ('alert', 'viewer', '', NULL, 'operator_report', NOW()),
                ('other-alert', 'viewer', '', NULL, 'operator_feedback', NOW()),
                ('post-note', 'viewer', 'actor', 'post', 'followed_spot', NOW()),
                ('their-alert', 'someone-else', '', NULL, 'operator_report', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();

    for id in ["alert", "their-alert"] {
        mark_notifications_read(
            State(state.clone()),
            Extension(UserId("viewer".to_string())),
            Query(MarkReadQuery {
                include_moderation: Some(true),
                include_account: None,
                spot_id: None,
                id: Some(id.to_string()),
            }),
        )
        .await
        .unwrap();
    }

    let unread: Vec<String> = sqlx::query_scalar(
        "SELECT user_id || ':' || id FROM notifications WHERE read_at IS NULL ORDER BY 1",
    )
    .fetch_all(&state.db)
    .await
    .unwrap();
    assert_eq!(
        unread,
        vec![
            "someone-else:their-alert".to_string(),
            "viewer:other-alert".to_string(),
            "viewer:post-note".to_string(),
        ]
    );
}
