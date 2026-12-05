use super::direct_messages::{as_user, chat_state, seed_spot, send};
use super::*;
use crate::routes::inbox::*;

async fn inbox(state: &AppState, user: &str) -> Inbox {
    get_inbox(
        State(state.clone()),
        as_user(user),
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
    .unwrap()
    .0
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn one_poll_answers_the_list_and_the_message_badge() {
    let mut state = chat_state().await;
    seed_spot(&state.db, "ala-spot", "ala", false).await;
    sqlx::query(
        "INSERT INTO notifications (id, user_id, actor_id, spot_id, kind, created_at)
         VALUES ('new-post', 'bob', 'ala', 'ala-spot', 'followed_spot', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();
    send(&state, "ala", "bob", "Cześć").await.unwrap();

    let answer = inbox(&state, "bob").await;
    assert_eq!(answer.notifications.len(), 1);
    assert_eq!(answer.notifications[0].id, "new-post");
    let messages = answer.messages.unwrap();
    assert_eq!((messages.unread, messages.requests), (0, 1));

    // With messages off the list still answers, so the poll never fails whole.
    state.runtime_features = RuntimeFeatureConfig::default();
    let answer = inbox(&state, "bob").await;
    assert_eq!(answer.notifications.len(), 1);
    assert!(answer.messages.is_none());
}
