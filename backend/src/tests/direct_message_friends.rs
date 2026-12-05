use super::direct_messages::{badge, chat_state, conversations, relate, send, with};
use super::*;

async fn befriend(state: &AppState, first: &str, second: &str) {
    relate(&state.db, "follows", first, second).await;
    relate(&state.db, "follows", second, first).await;
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_first_message_between_friends_lands_in_the_inbox_at_once() {
    let state = chat_state().await;
    befriend(&state, "ala", "bob").await;

    let first = send(&state, "ala", "bob", "Cześć").await.unwrap();
    assert_eq!(first.conversation.state, "accepted");
    assert!(conversations(&state, "bob", true).await.is_empty());
    assert_eq!(conversations(&state, "bob", false).await.len(), 1);
    assert_eq!(conversations(&state, "ala", false).await.len(), 1);
    assert_eq!(badge(&state, "bob").await, (1, 0));
    // No waiting: the writer may go on.
    send(&state, "ala", "bob", "Masz chwilę?").await.unwrap();
    assert_eq!(
        with(&state, "ala", "bob").await,
        (Some("accepted".into()), true)
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn following_someone_who_does_not_follow_back_still_sends_a_request() {
    let state = chat_state().await;
    relate(&state.db, "follows", "ala", "bob").await;

    let first = send(&state, "ala", "bob", "Cześć").await.unwrap();
    assert_eq!(first.conversation.state, "pending");
    assert_eq!(conversations(&state, "bob", true).await.len(), 1);
    assert!(conversations(&state, "bob", false).await.is_empty());
    assert!(matches!(
        send(&state, "ala", "bob", "Halo?").await,
        Err(ApiError::Conflict(_))
    ));

    // Becoming friends later does not accept the waiting request by itself.
    relate(&state.db, "follows", "bob", "ala").await;
    assert_eq!(conversations(&state, "bob", true).await.len(), 1);
    assert_eq!(
        with(&state, "ala", "bob").await,
        (Some("pending".into()), false)
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_block_between_friends_still_stops_the_message() {
    let state = chat_state().await;
    befriend(&state, "ala", "bob").await;
    befriend(&state, "ala", "cid").await;
    relate(&state.db, "blocks", "bob", "ala").await;
    relate(&state.db, "blocks", "ala", "cid").await;

    for (from, to) in [
        ("ala", "bob"),
        ("bob", "ala"),
        ("ala", "cid"),
        ("cid", "ala"),
    ] {
        assert!(
            send(&state, from, to, "Cześć").await.is_err(),
            "{from} to {to}"
        );
    }
    let stored: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM direct_conversations")
        .fetch_one(&state.db)
        .await
        .unwrap();
    assert_eq!(stored, 0);
}
