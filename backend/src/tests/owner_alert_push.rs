use super::owner_alert_support::*;
use super::push_fake::*;
use super::*;

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn the_push_worker_delivers_operator_alerts_with_generic_text_only() {
    let server = fake_push_server(StatusCode::OK, ok_ticket(), Value::Null).await;
    let state = push_state(&server, 1).await;
    seed_reportable_user(&state.db).await;
    register_expo(&state, "admin", "ExponentPushToken[admin-pl]", "pl-PL").await;
    register_expo(&state, "admin2", "ExponentPushToken[admin2-en]", "en").await;
    register_expo(&state, "user", "ExponentPushToken[user]", "pl").await;

    report_as(&state, "reporter-1").await;
    feedback_as(&state, "author").await;
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM push_outbox").await,
        4,
        "one outbox row per admin device and alert, none for the plain user"
    );

    process_push_outbox(&state).await.unwrap();

    let sent: Vec<Value> = server
        .bodies("/send")
        .await
        .into_iter()
        .flat_map(|batch| batch.as_array().cloned().unwrap_or_default())
        .collect();
    assert_eq!(sent.len(), 4, "the hourly cap of 1 must not drop alerts");
    let find = |token: &str, body: &str| {
        sent.iter()
            .find(|message| message["to"] == token && message["body"] == body)
            .unwrap_or_else(|| panic!("no {body} push for {token}"))
    };
    let polish_report = find("ExponentPushToken[admin-pl]", "Nowe zgłoszenie");
    find("ExponentPushToken[admin-pl]", "Nowy feedback");
    let english_report = find("ExponentPushToken[admin2-en]", "New report");
    find("ExponentPushToken[admin2-en]", "New feedback");
    assert_eq!(polish_report["title"], "Bespotted");
    assert_eq!(polish_report["data"]["path"], "/admin/reports");
    assert_eq!(english_report["data"]["path"], "/admin/reports");
    for message in &sent {
        let data = message["data"].as_object().unwrap();
        assert!(
            data.keys()
                .all(|key| key == "path" || key == "notificationId")
        );
        let text = message.to_string();
        for secret in [
            SECRET_REASON,
            SECRET_MESSAGE,
            "reporter-1",
            "reported-user",
            "author",
        ] {
            assert!(!text.contains(secret), "{secret} leaked into {text}");
        }
    }
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM push_outbox").await,
        0
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn the_push_worker_drops_alerts_for_read_stale_or_former_admin_recipients() {
    let server = fake_push_server(StatusCode::OK, ok_ticket(), Value::Null).await;
    let state = push_state(&server, 10).await;
    register_expo(&state, "admin", "ExponentPushToken[read]", "pl").await;
    register_expo(&state, "admin2", "ExponentPushToken[stale]", "pl").await;
    register_expo(&state, "former-admin", "ExponentPushToken[former]", "pl").await;

    sqlx::query(
        "INSERT INTO notifications (id, user_id, actor_id, spot_id, kind, created_at)
         VALUES ('n-read', 'admin', 'system', NULL, 'operator_feedback', NOW()),
                ('n-stale', 'admin2', 'system', NULL, 'operator_feedback', NOW()),
                ('n-former', 'former-admin', 'system', NULL, 'operator_feedback', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();
    sqlx::query("UPDATE notifications SET read_at = NOW() WHERE id = 'n-read'")
        .execute(&state.db)
        .await
        .unwrap();
    sqlx::query(
        "UPDATE push_outbox SET created_at = NOW() - INTERVAL '2 hours'
         WHERE notification_id = 'n-stale'",
    )
    .execute(&state.db)
    .await
    .unwrap();

    process_push_outbox(&state).await.unwrap();

    assert!(server.bodies("/send").await.is_empty());
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM push_outbox").await,
        0
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn operator_alerts_do_not_use_up_the_followed_post_push_budget() {
    let server = fake_push_server(StatusCode::OK, ok_ticket(), Value::Null).await;
    let state = push_state(&server, 1).await;
    seed_user_profile(&state.db, "author", "Ala").await;
    register_expo(&state, "admin", "ExponentPushToken[admin]", "pl").await;
    sqlx::query(
        "INSERT INTO follows (follower_id, following_id, created_at)
         VALUES ('admin', 'author', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO spots (id, latitude, longitude, caption, topics, is_meetup, is_anonymous,
                            author_id, author_name, created_at)
         VALUES ('spot-1', 52.0, 21.0, 'x', '', FALSE, FALSE, 'author', 'Ala', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();
    feedback_as(&state, "someone").await;
    sqlx::query(
        "INSERT INTO notifications (id, user_id, actor_id, spot_id, kind, created_at)
         VALUES ('followed', 'admin', 'author', 'spot-1', 'followed_spot', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();

    process_push_outbox(&state).await.unwrap();

    let bodies: Vec<String> = server
        .bodies("/send")
        .await
        .into_iter()
        .flat_map(|batch| batch.as_array().cloned().unwrap_or_default())
        .map(|message| message["body"].as_str().unwrap_or_default().to_owned())
        .collect();
    assert_eq!(bodies.len(), 2, "{bodies:?}");
    assert!(bodies.contains(&"Nowy wpis".to_owned()));
    assert!(bodies.contains(&"Nowy feedback".to_owned()));
}
