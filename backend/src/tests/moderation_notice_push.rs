use super::moderation_notice_support::*;
use super::owner_alert_support::*;
use super::push_fake::*;
use super::*;

async fn sent_messages(server: &FakePushServer) -> Vec<Value> {
    server
        .bodies("/send")
        .await
        .into_iter()
        .flat_map(|batch| batch.as_array().cloned().unwrap_or_default())
        .collect()
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn the_push_worker_delivers_generic_moderation_text_in_the_device_language() {
    let server = fake_push_server(StatusCode::OK, ok_ticket(), Value::Null).await;
    let state = push_state(&server, 1).await;
    seed_fixture(&state.db, false).await;
    seed_case(&state.db, "case-1", "author", "reviewing").await;
    register_expo(&state, "author", "ExponentPushToken[author-pl]", "pl-PL").await;
    register_expo(&state, "replier", "ExponentPushToken[replier-en]", "en").await;
    register_expo(
        &state,
        "reporter-rep-spot",
        "ExponentPushToken[third-device]",
        "pl",
    )
    .await;

    hide(&state, "rep-reply").await.unwrap();
    hide(&state, "rep-spot").await.unwrap();
    restore(&state, "spot", "ms1").await.unwrap();
    review_case(&state, "case-1", "approved").await.unwrap();
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM push_outbox").await,
        5,
        "one row per notice and device, the reporter hears the outcome"
    );

    process_push_outbox(&state).await.unwrap();

    let sent = sent_messages(&server).await;
    assert_eq!(sent.len(), 5, "the hourly cap of 1 must not drop notices");
    for (token, body, expected) in [
        (
            "ExponentPushToken[author-pl]",
            "Masz nową wiadomość w Bespotted",
            3,
        ),
        (
            "ExponentPushToken[replier-en]",
            "You have a new message in Bespotted",
            1,
        ),
        (
            "ExponentPushToken[third-device]",
            "Masz nową wiadomość w Bespotted",
            1,
        ),
    ] {
        let for_device: Vec<_> = sent
            .iter()
            .filter(|message| message["to"] == token)
            .collect();
        assert_eq!(for_device.len(), expected, "{token}");
        assert!(for_device.iter().all(|message| message["body"] == body));
    }
    for message in &sent {
        assert_eq!(message["title"], "Bespotted");
        let data = message["data"].as_object().unwrap();
        assert!(
            data.keys()
                .all(|key| key == "path" || key == "notificationId")
        );
        assert_eq!(data["path"], "/notifications");
        assert!(
            !data["notificationId"]
                .as_str()
                .unwrap()
                .contains("moderation"),
            "the id that travels in push data says nothing"
        );
        let text = message.to_string();
        for secret in [
            CAPTION,
            "Tresc odpowiedzi",
            "Zablokowany tekst",
            SECRET_REASON,
            OPERATOR_NOTE,
            "reporter",
            "admin",
            "ms1",
            "mr1",
            "hidden",
            "restored",
            "approved",
            "ukry",
            "przywr",
            "zatwierdz",
            "hid your",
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
async fn the_push_worker_still_reaches_a_restricted_author_but_not_a_deleted_one() {
    let server = fake_push_server(StatusCode::OK, ok_ticket(), Value::Null).await;
    let state = push_state(&server, 10).await;
    seed_fixture(&state.db, false).await;
    register_expo(&state, "author", "ExponentPushToken[author]", "pl").await;
    register_expo(&state, "replier", "ExponentPushToken[replier]", "pl").await;
    hide(&state, "rep-spot").await.unwrap();
    sqlx::raw_sql(
        "CREATE OR REPLACE FUNCTION bespotted_account_is_restricted(candidate_user_id TEXT)
         RETURNS BOOLEAN LANGUAGE sql STABLE AS $$ SELECT candidate_user_id = 'author' $$;",
    )
    .execute(&state.db)
    .await
    .unwrap();

    process_push_outbox(&state).await.unwrap();
    assert_eq!(sent_messages(&server).await.len(), 1);

    seed_case(&state.db, "case-1", "replier", "reviewing").await;
    review_case(&state, "case-1", "approved").await.unwrap();
    sqlx::query("INSERT INTO account_deletion_requests (user_id) VALUES ('replier')")
        .execute(&state.db)
        .await
        .unwrap();
    process_push_outbox(&state).await.unwrap();
    assert_eq!(
        sent_messages(&server).await.len(),
        1,
        "an account being deleted gets no push"
    );
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM push_outbox").await,
        0
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn the_push_worker_drops_read_and_stale_moderation_notices() {
    let server = fake_push_server(StatusCode::OK, ok_ticket(), Value::Null).await;
    let state = push_state(&server, 10).await;
    seed_fixture(&state.db, false).await;
    register_expo(&state, "author", "ExponentPushToken[author]", "pl").await;
    hide(&state, "rep-spot").await.unwrap();
    restore(&state, "spot", "ms1").await.unwrap();
    sqlx::query("UPDATE notifications SET read_at = NOW() WHERE kind = 'moderation_hidden'")
        .execute(&state.db)
        .await
        .unwrap();
    sqlx::query(
        "UPDATE push_outbox SET created_at = NOW() - INTERVAL '2 hours'
         WHERE notification_id IN (SELECT id FROM notifications WHERE kind = 'moderation_restored')",
    )
    .execute(&state.db)
    .await
    .unwrap();

    process_push_outbox(&state).await.unwrap();

    assert!(sent_messages(&server).await.is_empty());
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM push_outbox").await,
        0
    );
}
