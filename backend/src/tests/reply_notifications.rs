use super::*;
use crate::routes::reply_notifications::{REPLY_PUSH_SQL, reply_push_text};

const AUTHOR: &str = "post-author";

async fn reply_state() -> AppState {
    let db = setup_test_db().await;
    for (id, name) in [
        (AUTHOR, "Autor"),
        ("ola", "Ola"),
        ("piotr", "Piotr"),
        ("kasia", "Kasia"),
    ] {
        seed_user_profile(&db, id, name).await;
        seed_current_legal_acceptance(&db, id).await;
    }
    sqlx::query("UPDATE user_profiles SET handle = 'kasia' WHERE user_id = 'kasia'")
        .execute(&db)
        .await
        .unwrap();
    test_state(db)
}

async fn seed_post(db: &PgPool, id: &str, anonymous: bool) {
    sqlx::query(
        "INSERT INTO spots (id, latitude, longitude, caption, topics, is_meetup,
                            author_id, author_name, created_at, is_anonymous)
         VALUES ($1, 51.1, 17.0, 'Kto na planszówki?', '', FALSE, $2, 'Autor', NOW(), $3)",
    )
    .bind(id)
    .bind(AUTHOR)
    .bind(anonymous)
    .execute(db)
    .await
    .unwrap();
}

async fn reply(
    state: &AppState,
    writer: &str,
    spot_id: &str,
    body: &str,
    parent: Option<&str>,
) -> String {
    create_reply(
        State(state.clone()),
        Extension(UserId(writer.into())),
        Path(spot_id.to_owned()),
        Json(NewReply {
            body: body.into(),
            author_name: writer.into(),
            parent_reply_id: parent.map(str::to_owned),
        }),
    )
    .await
    .unwrap()
    .1
    .0
    .id
}

async fn replies_for(state: &AppState, user: &str, include_replies: bool) -> Vec<NotificationItem> {
    list_notifications(
        State(state.clone()),
        Extension(UserId(user.into())),
        Query(NotificationQuery {
            limit: None,
            unread_only: None,
            include_operator: None,
            include_moderation: None,
            include_account: None,
            include_mentions: Some(true),
            include_replies: Some(include_replies),
            include_likes: None,
            include_event_reminders: None,
        }),
    )
    .await
    .unwrap()
    .0
    .into_iter()
    .filter(|item| item.kind == "reply")
    .collect()
}

async fn reply_rows(db: &PgPool, user: &str) -> Vec<(String, String)> {
    sqlx::query_as("SELECT id, actor_id FROM notifications WHERE user_id = $1 AND kind = 'reply'")
        .bind(user)
        .fetch_all(db)
        .await
        .unwrap()
}

async fn subscribe(db: &PgPool, user: &str) {
    sqlx::query(
        "INSERT INTO push_subscriptions (id, user_id, platform, token, p256dh, auth, locale)
         VALUES ($1, $2, 'web', $3, 'key', 'auth', 'pl')",
    )
    .bind(format!("sub-{user}"))
    .bind(user)
    .bind(format!("https://push.example/{user}"))
    .execute(db)
    .await
    .unwrap();
}

async fn queued_pushes(db: &PgPool, user: &str) -> i64 {
    sqlx::query_scalar("SELECT COUNT(*) FROM push_outbox WHERE subscription_id = $1")
        .bind(format!("sub-{user}"))
        .fetch_one(db)
        .await
        .unwrap()
}

#[test]
fn the_push_names_the_writer() {
    assert_eq!(
        reply_push_text(false, Some("Ola")),
        ("Ola".into(), "Nowa odpowiedź")
    );
    assert_eq!(
        reply_push_text(true, None),
        ("Bespotted".into(), "New reply")
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_reply_tells_the_author_once_and_again_after_reading() {
    let state = reply_state().await;
    seed_post(&state.db, "post", false).await;
    subscribe(&state.db, AUTHOR).await;

    reply(&state, "ola", "post", "Ja!", None).await;
    let items = replies_for(&state, AUTHOR, true).await;
    assert_eq!(items.len(), 1);
    assert_eq!(items[0].actor_id, "ola");
    assert_eq!(queued_pushes(&state.db, AUTHOR).await, 1);

    // Unread: the item names the newest writer, without a second push.
    reply(&state, "piotr", "post", "Też ja", None).await;
    let rows = reply_rows(&state.db, AUTHOR).await;
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0].1, "piotr");
    assert_eq!(queued_pushes(&state.db, AUTHOR).await, 1);

    // Read: the next reply is a new notification with its own push.
    let first_id = rows[0].0.clone();
    sqlx::query("UPDATE notifications SET read_at = NOW() WHERE user_id = $1")
        .bind(AUTHOR)
        .execute(&state.db)
        .await
        .unwrap();
    reply(&state, "ola", "post", "Będę o 18", None).await;
    let rows = reply_rows(&state.db, AUTHOR).await;
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0].1, "ola");
    assert_ne!(rows[0].0, first_id);
    let queued: Vec<String> =
        sqlx::query_scalar("SELECT notification_id FROM push_outbox WHERE subscription_id = $1")
            .bind(format!("sub-{AUTHOR}"))
            .fetch_all(&state.db)
            .await
            .unwrap();
    assert_eq!(queued, vec![rows[0].0.clone()]);

    assert!(
        replies_for(&state, AUTHOR, false).await.is_empty(),
        "old clients do not get replies"
    );
    assert!(
        reply_rows(&state.db, "ola").await.is_empty(),
        "the writer is not told"
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn an_answer_to_a_comment_tells_its_author_and_a_mention_is_not_doubled() {
    let state = reply_state().await;
    seed_post(&state.db, "post", false).await;

    let comment = reply(&state, "ola", "post", "Ja!", None).await;
    reply(&state, "piotr", "post", "Super @kasia", Some(&comment)).await;

    assert_eq!(reply_rows(&state.db, "ola").await.len(), 1);
    assert_eq!(reply_rows(&state.db, AUTHOR).await.len(), 1);
    assert!(
        reply_rows(&state.db, "kasia").await.is_empty(),
        "the mention tells Kasia already"
    );
    let mentions: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM notifications WHERE user_id = 'kasia' AND kind = 'mention'",
    )
    .fetch_one(&state.db)
    .await
    .unwrap();
    assert_eq!(mentions, 1);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_block_with_a_named_author_keeps_a_commenter_out() {
    let state = reply_state().await;
    seed_post(&state.db, "post", false).await;
    // Piotr commented, then blocked the post's author: the post is gone for him.
    sqlx::query(
        "INSERT INTO replies (id, spot_id, parent_reply_id, author_id, author_name, body, created_at)
         VALUES ('old', 'post', NULL, 'piotr', 'Piotr', 'Stary', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();
    sqlx::query("INSERT INTO blocks VALUES ('piotr', $1, NOW())")
        .bind(AUTHOR)
        .execute(&state.db)
        .await
        .unwrap();
    reply(&state, "kasia", "post", "Ja!", Some("old")).await;
    assert_eq!(
        reply_rows(&state.db, AUTHOR).await.len(),
        1,
        "Kasia may tell the author"
    );
    assert!(
        reply_rows(&state.db, "piotr").await.is_empty(),
        "Piotr blocked the post's author only"
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn the_author_of_an_anonymous_post_hears_about_replies() {
    let state = reply_state().await;
    seed_post(&state.db, "hidden", true).await;

    reply(&state, "ola", "hidden", "Ja!", None).await;
    let items = replies_for(&state, AUTHOR, true).await;
    assert_eq!(items.len(), 1);
    assert_eq!(items[0].actor_name, "Ola");
    assert!(items[0].spot.as_ref().is_some_and(|spot| spot.mine));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_reply_push_is_eligible_with_the_writers_name() {
    let state = reply_state().await;
    seed_post(&state.db, "post", false).await;
    subscribe(&state.db, AUTHOR).await;
    reply(&state, "ola", "post", "Ja!", None).await;
    let (notification_id,): (String,) =
        sqlx::query_as("SELECT id FROM notifications WHERE kind = 'reply'")
            .fetch_one(&state.db)
            .await
            .unwrap();

    let eligible: Vec<(String, Option<String>)> = sqlx::query_as(&format!(
        "SELECT kind, actor_name FROM ({REPLY_PUSH_SQL}) eligible"
    ))
    .bind(vec![notification_id.clone()])
    .bind(vec![format!("sub-{AUTHOR}")])
    .bind(10_i64)
    .fetch_all(&state.db)
    .await
    .unwrap();
    assert_eq!(eligible, vec![("reply".to_owned(), Some("Ola".to_owned()))]);

    sqlx::query("INSERT INTO blocks VALUES ($1, 'ola', NOW())")
        .bind(AUTHOR)
        .execute(&state.db)
        .await
        .unwrap();
    let blocked: Vec<(String, Option<String>)> = sqlx::query_as(&format!(
        "SELECT kind, actor_name FROM ({REPLY_PUSH_SQL}) eligible"
    ))
    .bind(vec![notification_id])
    .bind(vec![format!("sub-{AUTHOR}")])
    .bind(10_i64)
    .fetch_all(&state.db)
    .await
    .unwrap();
    assert!(blocked.is_empty());
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_mentioned_author_gets_the_reply_and_no_second_item() {
    let state = reply_state().await;
    sqlx::query("UPDATE user_profiles SET handle = 'autor' WHERE user_id = $1")
        .bind(AUTHOR)
        .execute(&state.db)
        .await
        .unwrap();
    seed_post(&state.db, "post", false).await;

    reply(&state, "ola", "post", "Dzięki @autor", None).await;
    reply(&state, "ola", "post", "Jeszcze raz @autor", None).await;
    assert_eq!(reply_rows(&state.db, AUTHOR).await.len(), 1);
    let mentions: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM notifications WHERE user_id = $1 AND kind = 'mention'",
    )
    .bind(AUTHOR)
    .fetch_one(&state.db)
    .await
    .unwrap();
    assert_eq!(mentions, 0);
}

// The list must never fill a missing writer photo or name from the post's
// author: under an anonymous post that would show who wrote it.
#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_reply_item_never_borrows_the_anonymous_authors_photo() {
    let state = reply_state().await;
    sqlx::query("UPDATE user_profiles SET avatar_url = 'author.png' WHERE user_id = $1")
        .bind(AUTHOR)
        .execute(&state.db)
        .await
        .unwrap();
    sqlx::query("UPDATE user_profiles SET avatar_url = NULL WHERE user_id = 'piotr'")
        .execute(&state.db)
        .await
        .unwrap();
    seed_post(&state.db, "hidden", true).await;
    let comment = reply(&state, "ola", "hidden", "Ja!", None).await;
    reply(&state, "piotr", "hidden", "Też", Some(&comment)).await;

    let items = replies_for(&state, "ola", true).await;
    assert_eq!(items.len(), 1);
    assert_eq!(items[0].actor_name, "Piotr");
    assert_eq!(items[0].actor_avatar, None);
    let payload = serde_json::to_string(&items[0]).unwrap();
    assert!(
        !payload.contains("author.png") && !payload.contains(AUTHOR),
        "{payload}"
    );
}
