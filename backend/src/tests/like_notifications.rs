use super::*;
use crate::routes::like_notifications::{LIKE_PUSH_SQL, like_push_text};

const AUTHOR: &str = "post-author";

async fn like_state() -> AppState {
    let db = setup_test_db().await;
    for (id, name) in [(AUTHOR, "Autor"), ("ola", "Ola"), ("piotr", "Piotr")] {
        seed_user_profile(&db, id, name).await;
        seed_current_legal_acceptance(&db, id).await;
    }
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

async fn like_spot(state: &AppState, user: &str, spot_id: &str) {
    let _ = toggle_like(
        State(state.clone()),
        Extension(UserId(user.into())),
        Path(spot_id.to_owned()),
    )
    .await
    .unwrap();
}

async fn likes_for(state: &AppState, user: &str, include_likes: bool) -> Vec<NotificationItem> {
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
            include_replies: Some(true),
            include_likes: Some(include_likes),
            include_event_reminders: None,
        }),
    )
    .await
    .unwrap()
    .0
    .into_iter()
    .filter(|item| item.kind == "like")
    .collect()
}

async fn like_rows(db: &PgPool, user: &str) -> Vec<(String, String)> {
    sqlx::query_as("SELECT id, actor_id FROM notifications WHERE user_id = $1 AND kind = 'like'")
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

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn like_notifies_author_once_until_read_and_hides_from_old_clients() {
    let state = like_state().await;
    seed_post(&state.db, "post", false).await;
    subscribe(&state.db, AUTHOR).await;

    like_spot(&state, "ola", "post").await;
    let rows = like_rows(&state.db, AUTHOR).await;
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0].1, "ola");
    let first_id = rows[0].0.clone();

    // A second thanks refreshes the unread row without replacing it or queuing another push.
    like_spot(&state, "piotr", "post").await;
    let rows = like_rows(&state.db, AUTHOR).await;
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0].0, first_id);
    assert_eq!(rows[0].1, "piotr");
    let items = likes_for(&state, AUTHOR, true).await;
    assert_eq!(items.len(), 1);
    assert_eq!(items[0].actor_name, "Piotr");
    assert_eq!(items[0].spot.as_ref().map(|spot| spot.likes_count), Some(2));
    assert!(
        likes_for(&state, AUTHOR, false).await.is_empty(),
        "old clients do not see like notifications"
    );

    // Once read, a new thanks creates a new notification and queues push again.
    sqlx::query("UPDATE notifications SET read_at = NOW() WHERE user_id = $1")
        .bind(AUTHOR)
        .execute(&state.db)
        .await
        .unwrap();
    like_spot(&state, "ola", "post").await;
    like_spot(&state, "ola", "post").await;
    let rows = like_rows(&state.db, AUTHOR).await;
    assert_eq!(rows.len(), 1);
    assert_ne!(rows[0].0, first_id);
    let queued: Vec<String> =
        sqlx::query_scalar("SELECT notification_id FROM push_outbox WHERE subscription_id = $1")
            .bind(format!("sub-{AUTHOR}"))
            .fetch_all(&state.db)
            .await
            .unwrap();
    assert_eq!(queued, vec![rows[0].0.clone()]);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn unliking_before_read_removes_the_unread_notification() {
    let state = like_state().await;
    seed_post(&state.db, "post", false).await;
    subscribe(&state.db, AUTHOR).await;

    like_spot(&state, "ola", "post").await;
    assert_eq!(like_rows(&state.db, AUTHOR).await.len(), 1);

    like_spot(&state, "ola", "post").await;
    assert!(like_rows(&state.db, AUTHOR).await.is_empty());
    let queued: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM push_outbox")
        .fetch_one(&state.db)
        .await
        .unwrap();
    assert_eq!(queued, 0);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn anonymous_post_author_still_hears_who_thanked() {
    let state = like_state().await;
    seed_post(&state.db, "anon", true).await;

    like_spot(&state, "ola", "anon").await;
    let items = likes_for(&state, AUTHOR, true).await;
    assert_eq!(items.len(), 1);
    assert_eq!(items[0].actor_name, "Ola");
    assert!(items[0].spot.as_ref().is_some_and(|spot| spot.mine));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn shadowbanned_liker_does_not_notify_or_push() {
    let state = like_state().await;
    seed_post(&state.db, "post", false).await;
    subscribe(&state.db, AUTHOR).await;
    // Stands in for an active shadowban: only the rule in the insert is under test.
    sqlx::raw_sql(
        "CREATE OR REPLACE VIEW bespotted_shadowed_accounts AS SELECT 'ola'::text AS user_id",
    )
    .execute(&state.db)
    .await
    .unwrap();

    like_spot(&state, "ola", "post").await;
    assert!(like_rows(&state.db, AUTHOR).await.is_empty());
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn like_push_is_eligible_with_likers_name() {
    let state = like_state().await;
    seed_post(&state.db, "post", false).await;
    subscribe(&state.db, AUTHOR).await;
    like_spot(&state, "ola", "post").await;
    let (notification_id,): (String,) =
        sqlx::query_as("SELECT id FROM notifications WHERE kind = 'like'")
            .fetch_one(&state.db)
            .await
            .unwrap();

    let eligible: Vec<(String, Option<String>)> = sqlx::query_as(&format!(
        "SELECT kind, actor_name FROM ({LIKE_PUSH_SQL}) eligible"
    ))
    .bind(vec![notification_id])
    .bind(vec![format!("sub-{AUTHOR}")])
    .bind(10_i64)
    .fetch_all(&state.db)
    .await
    .unwrap();
    assert_eq!(eligible, vec![("like".into(), Some("Ola".into()))]);
    assert_eq!(
        like_push_text(false, Some("Ola")),
        ("Ola".into(), "Dziękuje za Twój wpis")
    );
    assert_eq!(
        like_push_text(true, None),
        ("Bespotted".into(), "Thanked your post")
    );
}
