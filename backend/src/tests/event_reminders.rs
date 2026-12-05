use super::moderation_notice_support::restrict_for_real;
use super::push_fake::*;
use super::*;
use crate::routes::event_reminders::{create_due_event_reminders, event_reminder_push_text};

pub(super) const AUTHOR: &str = "event-author";
pub(super) const SAVER: &str = "saver";
const SAVER_TOKEN: &str = "ExponentPushToken[saver]";

pub(super) async fn reminder_state(server: &FakePushServer) -> AppState {
    let db = setup_test_db().await;
    for (id, name) in [(AUTHOR, "Autorka Ala"), (SAVER, "Ola"), ("other", "Piotr")] {
        seed_user_profile(&db, id, name).await;
        seed_current_legal_acceptance(&db, id).await;
    }
    let mut state = test_state(db);
    state.push = Arc::new(PushService::new(test_push_config(&server.url)).unwrap());
    state
}

/// An event by AUTHOR starting `starts_in` minutes from now, saved by `saver`
/// `saved_ago` minutes ago.
pub(super) async fn seed_event(db: &PgPool, id: &str, saver: &str, starts_in: i64, saved_ago: i64) {
    sqlx::query(
        "INSERT INTO spots (id, latitude, longitude, caption, topics, is_meetup, meetup_at,
                            meetup_starts_at, author_id, author_name, created_at)
         VALUES ($1, 51.1, 17.0, E'Planszówki w Klubie\nBierzcie kości', '', TRUE, 'dziś',
                 NOW() + make_interval(mins => $2::int), $3, 'Autorka Ala',
                 NOW() - INTERVAL '1 day')",
    )
    .bind(id)
    .bind(starts_in as i32)
    .bind(AUTHOR)
    .execute(db)
    .await
    .unwrap();
    save(db, id, saver, saved_ago).await;
}

pub(super) async fn save(db: &PgPool, id: &str, saver: &str, saved_ago: i64) {
    sqlx::query(
        "INSERT INTO spot_saves (spot_id, user_id, created_at)
         VALUES ($1, $2, NOW() - make_interval(mins => $3::int))",
    )
    .bind(id)
    .bind(saver)
    .bind(saved_ago as i32)
    .execute(db)
    .await
    .unwrap();
}

async fn run(db: &PgPool, sql: &str) {
    sqlx::query(sql).execute(db).await.unwrap();
}

async fn reminders(db: &PgPool, user: &str) -> Vec<String> {
    sqlx::query_scalar(
        "SELECT spot_id FROM notifications
         WHERE user_id = $1 AND kind = 'event_reminder' ORDER BY spot_id",
    )
    .bind(user)
    .fetch_all(db)
    .await
    .unwrap()
}

async fn listed(state: &AppState, user: &str, include: bool) -> Vec<NotificationItem> {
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
            include_likes: None,
            include_event_reminders: Some(include),
        }),
    )
    .await
    .unwrap()
    .0
    .into_iter()
    .filter(|item| item.kind == "event_reminder")
    .collect()
}

async fn register_expo(state: &AppState, user: &str, token: &str) {
    register_push_subscription(
        State(state.clone()),
        Extension(UserId(user.into())),
        Json(PushRegistrationInput {
            platform: "android".into(),
            token: Some(token.into()),
            endpoint: None,
            keys: None,
            locale: Some("pl-PL".into()),
        }),
    )
    .await
    .unwrap();
}

#[test]
fn the_push_text_is_the_first_line() {
    let (title, body) =
        event_reminder_push_text(false, Some("\n Planszówki \nKości"), Some("18:30"));
    assert_eq!(
        (title.as_str(), body.as_str()),
        ("Za godzinę", "Planszówki")
    );
    let (title, body) = event_reminder_push_text(true, Some(""), None);
    assert_eq!(
        (title.as_str(), body.as_str()),
        ("In an hour", "Saved event")
    );
    let (_, body) = event_reminder_push_text(false, None, Some("18:30"));
    assert_eq!(body, "Zapisane wydarzenie, 18:30");
    let long = "a".repeat(150);
    let (_, body) = event_reminder_push_text(false, Some(&long), None);
    assert_eq!(body.chars().count(), 101);
    for text in [title, body] {
        assert!(!text.contains(['!', '\u{2013}', '\u{2014}']));
    }
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_saved_event_is_reminded_once_with_a_push() {
    let server = fake_push_server(StatusCode::OK, ok_ticket(), Value::Null).await;
    let state = reminder_state(&server).await;
    register_expo(&state, SAVER, SAVER_TOKEN).await;
    seed_event(&state.db, "event", SAVER, 60, 180).await;

    assert_eq!(create_due_event_reminders(&state).await.unwrap(), 1);
    assert_eq!(create_due_event_reminders(&state).await.unwrap(), 0);
    assert_eq!(reminders(&state.db, SAVER).await, vec!["event".to_owned()]);

    process_push_outbox(&state).await.unwrap();
    let sent = server.bodies("/send").await;
    assert_eq!(sent.len(), 1);
    let message = &sent[0][0];
    assert_eq!(message["to"], SAVER_TOKEN);
    assert_eq!(message["title"], "Za godzinę");
    assert_eq!(message["body"], "Planszówki w Klubie");
    assert_eq!(message["data"]["spotId"], "event");
    assert_eq!(message["data"]["path"], "/spots/event");
    assert!(!message.to_string().contains("Ala"));

    // A dismissed reminder is not created again.
    run(
        &state.db,
        "DELETE FROM notifications WHERE kind = 'event_reminder'",
    )
    .await;
    assert_eq!(create_due_event_reminders(&state).await.unwrap(), 0);
    process_push_outbox(&state).await.unwrap();
    assert_eq!(server.bodies("/send").await.len(), 1, "no second push");
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn the_list_shows_reminders_only_to_new_clients() {
    let server = fake_push_server(StatusCode::OK, ok_ticket(), Value::Null).await;
    let state = reminder_state(&server).await;
    seed_event(&state.db, "event", SAVER, 60, 180).await;
    create_due_event_reminders(&state).await.unwrap();

    let items = listed(&state, SAVER, true).await;
    assert_eq!(items.len(), 1);
    assert_eq!(items[0].actor_id, "system");
    assert_eq!(items[0].actor_name, "");
    assert!(items[0].actor_avatar.is_none());
    assert_eq!(items[0].spot.as_ref().unwrap().id, "event");
    assert!(
        listed(&state, SAVER, false).await.is_empty(),
        "older clients never see the new kind"
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn only_the_window_counts_and_an_edited_time_is_followed() {
    let server = fake_push_server(StatusCode::OK, ok_ticket(), Value::Null).await;
    let state = reminder_state(&server).await;
    seed_event(&state.db, "too-early", SAVER, 90, 300).await;
    seed_event(&state.db, "too-late", SAVER, 40, 300).await;
    seed_event(&state.db, "edge-early", SAVER, 74, 300).await;
    seed_event(&state.db, "edge-late", SAVER, 46, 300).await;
    // Saved 55 minutes before the start: they just looked at it.
    seed_event(&state.db, "saved-late", SAVER, 50, 5).await;

    create_due_event_reminders(&state).await.unwrap();
    assert_eq!(
        reminders(&state.db, SAVER).await,
        vec!["edge-early".to_owned(), "edge-late".to_owned()]
    );

    // The author moves the event: the reminder follows the new time.
    run(
        &state.db,
        "UPDATE spots SET meetup_starts_at = NOW() + INTERVAL '60 minutes' WHERE id = 'too-early'",
    )
    .await;
    run(
        &state.db,
        "UPDATE spots SET meetup_starts_at = NOW() + INTERVAL '3 hours' WHERE id = 'too-late'",
    )
    .await;
    create_due_event_reminders(&state).await.unwrap();
    assert_eq!(
        reminders(&state.db, SAVER).await,
        vec![
            "edge-early".to_owned(),
            "edge-late".to_owned(),
            "too-early".to_owned()
        ]
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn nothing_is_sent_when_the_event_is_gone_or_out_of_sight() {
    let server = fake_push_server(StatusCode::OK, ok_ticket(), Value::Null).await;
    let state = reminder_state(&server).await;
    for id in [
        "deleted",
        "hidden",
        "expired",
        "unsaved",
        "blocked",
        "blocker",
        "followers",
        "visible",
    ] {
        seed_event(&state.db, id, SAVER, 60, 180).await;
    }
    run(&state.db, "DELETE FROM spots WHERE id = 'deleted'").await;
    run(
        &state.db,
        "UPDATE spots SET moderation_hidden_at = NOW(), moderation_hidden_by_action_id = 'a1'
         WHERE id = 'hidden'",
    )
    .await;
    run(
        &state.db,
        "UPDATE spots SET expires_at = NOW() - INTERVAL '1 minute' WHERE id = 'expired'",
    )
    .await;
    run(
        &state.db,
        "DELETE FROM spot_saves WHERE spot_id = 'unsaved'",
    )
    .await;
    run(
        &state.db,
        "UPDATE spots SET visibility = 'followers' WHERE id = 'followers'",
    )
    .await;
    // Blocks hide the author's other posts too, so each block gets its own author.
    run(
        &state.db,
        "UPDATE spots SET author_id = 'blocked-author' WHERE id = 'blocked'",
    )
    .await;
    run(
        &state.db,
        "UPDATE spots SET author_id = 'blocking-author' WHERE id = 'blocker'",
    )
    .await;
    run(
        &state.db,
        "INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES
            ('saver', 'blocked-author', NOW()), ('blocking-author', 'saver', NOW())",
    )
    .await;
    // Events with only a free-text date, and posts that are not events.
    sqlx::query(
        "INSERT INTO spots (id, latitude, longitude, caption, topics, is_meetup, meetup_at,
                            meetup_starts_at, author_id, author_name, created_at)
         VALUES ('free-text', 51.1, 17.0, 'Jutro', '', TRUE, 'jutro o 18', NULL, $1, 'A', NOW()),
                ('not-event', 51.1, 17.0, 'Post', '', FALSE, NULL,
                 NOW() + INTERVAL '60 minutes', $1, 'A', NOW())",
    )
    .bind(AUTHOR)
    .execute(&state.db)
    .await
    .unwrap();
    save(&state.db, "free-text", SAVER, 180).await;
    save(&state.db, "not-event", SAVER, 180).await;

    create_due_event_reminders(&state).await.unwrap();
    assert_eq!(
        reminders(&state.db, SAVER).await,
        vec!["visible".to_owned()]
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn restricted_people_get_nothing() {
    let server = fake_push_server(StatusCode::OK, ok_ticket(), Value::Null).await;
    let state = reminder_state(&server).await;
    seed_event(&state.db, "saver-restricted", SAVER, 60, 180).await;
    restrict_for_real(&state, SAVER).await;
    create_due_event_reminders(&state).await.unwrap();
    assert!(reminders(&state.db, SAVER).await.is_empty());
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_restricted_author_sends_nothing() {
    let server = fake_push_server(StatusCode::OK, ok_ticket(), Value::Null).await;
    let state = reminder_state(&server).await;
    seed_event(&state.db, "author-restricted", SAVER, 60, 180).await;
    restrict_for_real(&state, AUTHOR).await;
    create_due_event_reminders(&state).await.unwrap();
    assert!(reminders(&state.db, SAVER).await.is_empty());
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn the_push_is_checked_again_at_send_time() {
    let server = fake_push_server(StatusCode::OK, ok_ticket(), Value::Null).await;
    let state = reminder_state(&server).await;
    register_expo(&state, SAVER, SAVER_TOKEN).await;
    seed_event(&state.db, "event", SAVER, 60, 180).await;
    create_due_event_reminders(&state).await.unwrap();
    run(&state.db, "DELETE FROM spot_saves WHERE spot_id = 'event'").await;

    process_push_outbox(&state).await.unwrap();
    assert!(server.bodies("/send").await.is_empty());
    let queued: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM push_outbox")
        .fetch_one(&state.db)
        .await
        .unwrap();
    assert_eq!(queued, 0, "the dropped push leaves the outbox");
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn an_anonymous_event_never_names_its_author() {
    let server = fake_push_server(StatusCode::OK, ok_ticket(), Value::Null).await;
    let state = reminder_state(&server).await;
    register_expo(&state, SAVER, SAVER_TOKEN).await;
    seed_event(&state.db, "anon", SAVER, 60, 180).await;
    run(
        &state.db,
        "UPDATE spots SET is_anonymous = TRUE WHERE id = 'anon'",
    )
    .await;
    // Like the feed, a block does not hide an anonymous post: that would name
    // its author.
    let block = format!(
        "INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES ('saver', '{AUTHOR}', NOW())"
    );
    run(&state.db, &block).await;

    create_due_event_reminders(&state).await.unwrap();
    let actor: String = sqlx::query_scalar(
        "SELECT actor_id FROM notifications WHERE user_id = 'saver' AND kind = 'event_reminder'",
    )
    .fetch_one(&state.db)
    .await
    .unwrap();
    assert_eq!(actor, "system");

    let items = listed(&state, SAVER, true).await;
    assert_eq!(items.len(), 1);
    let item = serde_json::to_string(&items[0]).unwrap();
    assert!(!item.contains(AUTHOR), "{item}");
    assert!(!item.contains("Autorka"), "{item}");

    process_push_outbox(&state).await.unwrap();
    let sent = server.bodies("/send").await;
    assert_eq!(sent.len(), 1);
    let message = sent[0][0].to_string();
    assert!(!message.contains(AUTHOR) && !message.contains("Autorka"));
    // A push service never carries text from an anonymous post.
    assert!(!message.contains("Planszówki") && !message.contains("kości"));
    let body = sent[0][0]["body"].as_str().unwrap();
    assert!(body.starts_with("Zapisane wydarzenie, "), "{body}");
    assert_eq!(body.len(), "Zapisane wydarzenie, 18:30".len(), "{body}");
}

/// Moves the start into meetup_at as ISO text, the way official posts store it.
pub(super) async fn store_start_as_text(db: &PgPool, id: &str, format: &str) {
    sqlx::query(
        "UPDATE spots SET meetup_at = to_char(meetup_starts_at AT TIME ZONE 'UTC', $2),
                          meetup_starts_at = NULL
         WHERE id = $1",
    )
    .bind(id)
    .bind(format)
    .execute(db)
    .await
    .unwrap();
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn an_event_with_only_an_iso_start_text_is_reminded() {
    let server = fake_push_server(StatusCode::OK, ok_ticket(), Value::Null).await;
    let state = reminder_state(&server).await;
    register_expo(&state, SAVER, SAVER_TOKEN).await;
    seed_event(&state.db, "iso", SAVER, 60, 180).await;
    store_start_as_text(&state.db, "iso", r#"YYYY-MM-DD"T"HH24:MI:SS.US"Z""#).await;
    seed_event(&state.db, "iso-offset", SAVER, 60, 180).await;
    store_start_as_text(&state.db, "iso-offset", r#"YYYY-MM-DD"T"HH24:MI"+00:00""#).await;
    // Not a real time, no zone, or free text: never guessed, and the query
    // does not fail on them.
    seed_event(&state.db, "bad-date", SAVER, 60, 180).await;
    run(&state.db, "UPDATE spots SET meetup_at = '2026-13-45T10:00:00Z', meetup_starts_at = NULL WHERE id = 'bad-date'").await;
    seed_event(&state.db, "no-zone", SAVER, 60, 180).await;
    store_start_as_text(&state.db, "no-zone", r#"YYYY-MM-DD"T"HH24:MI"#).await;
    seed_event(&state.db, "free-text", SAVER, 60, 180).await;
    run(
        &state.db,
        "UPDATE spots SET meetup_at = 'dziś o 18', meetup_starts_at = NULL WHERE id = 'free-text'",
    )
    .await;

    create_due_event_reminders(&state).await.unwrap();
    assert_eq!(
        reminders(&state.db, SAVER).await,
        vec!["iso".to_owned(), "iso-offset".to_owned()]
    );
    let marked: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM saved_event_reminders WHERE starts_at > NOW() + INTERVAL '50 minutes'",
    )
    .fetch_one(&state.db)
    .await
    .unwrap();
    assert_eq!(marked, 2, "the stored start is the parsed one");

    process_push_outbox(&state).await.unwrap();
    let sent = server.bodies("/send").await;
    let bodies: Vec<&str> = sent[0]
        .as_array()
        .unwrap()
        .iter()
        .map(|message| message["body"].as_str().unwrap())
        .collect();
    assert_eq!(bodies, vec!["Planszówki w Klubie", "Planszówki w Klubie"]);

    // Outside the window as text too.
    seed_event(&state.db, "iso-late", "other", 180, 300).await;
    store_start_as_text(&state.db, "iso-late", r#"YYYY-MM-DD"T"HH24:MI:SS"Z""#).await;
    create_due_event_reminders(&state).await.unwrap();
    assert!(reminders(&state.db, "other").await.is_empty());
}
