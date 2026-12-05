use super::*;
use crate::routes::mentions::*;
use crate::tests::moderation_model_alert::judged_state;

const AUTHOR: &str = "mention-author";

#[path = "anonymous_mentions.rs"]
mod anonymous_mentions;

#[test]
fn mention_handles_follow_the_profile_handle_grammar() {
    assert_eq!(
        mention_handles("Hej @Ala_1 i @bob, (@cezary) @ala_1 @ab @1abc ala@example.com"),
        vec!["ala_1", "bob", "cezary"]
    );
    assert_eq!(
        mention_handles("@abcdefghijklmnopqrstu za długi"),
        Vec::<String>::new()
    );
    assert_eq!(
        mention_handles("@abcdefghijklmnopqrst"),
        vec!["abcdefghijklmnopqrst"]
    );
    assert_eq!(
        mention_handles("@alaś @ala@bob @@ala"),
        Vec::<String>::new()
    );
    assert_eq!(mention_handles("koniec @ala."), vec!["ala"]);
}

#[test]
fn anonymous_mention_push_names_nobody() {
    let (title, body) = mention_push_text(true, None);
    assert_eq!(title, "Bespotted");
    assert!(body.contains("anonymous"));
    let (title, _) = mention_push_text(false, Some("Ala"));
    assert_eq!(title, "Ala");
}

async fn mention_state() -> AppState {
    let db = setup_test_db().await;
    seed_people(&db, &[(AUTHOR, "author")]).await;
    seed_current_legal_acceptance(&db, AUTHOR).await;
    test_state(db)
}

async fn seed_people(db: &PgPool, people: &[(&str, &str)]) {
    for (id, handle) in people {
        seed_user_profile(db, id, &format!("Name {handle}")).await;
        sqlx::query("UPDATE user_profiles SET handle = $2 WHERE user_id = $1")
            .bind(id)
            .bind(handle)
            .execute(db)
            .await
            .unwrap();
    }
}

async fn post_as(
    state: &AppState,
    author: &str,
    caption: &str,
    extra: &[(&str, &str)],
) -> Result<Spot, ApiError> {
    let mut fields = vec![
        ("latitude", "51.1079"),
        ("longitude", "17.0385"),
        ("caption", caption),
        ("topics", ""),
        ("author_name", "Name author"),
    ];
    fields.extend_from_slice(extra);
    let multipart = super::spot_multipart(state, &fields).await;
    create_spot(
        State(state.clone()),
        Extension(UserId(author.to_owned())),
        multipart,
    )
    .await
    .map(|(_, Json(spot))| spot)
}

async fn post(state: &AppState, caption: &str) -> Spot {
    post_as(state, AUTHOR, caption, &[]).await.unwrap()
}

async fn mentioned(db: &PgPool, spot_id: &str) -> Vec<String> {
    sqlx::query_scalar(
        "SELECT user_id FROM notifications WHERE spot_id = $1 AND kind = 'mention' ORDER BY user_id",
    )
    .bind(spot_id)
    .fetch_all(db)
    .await
    .unwrap()
}

fn ids(spot: &Spot) -> Vec<&str> {
    spot.mentions.iter().map(|m| m.user_id.as_str()).collect()
}

async fn inbox(state: &AppState, user: &str, include_mentions: bool) -> Vec<NotificationItem> {
    list_notifications(
        State(state.clone()),
        Extension(UserId(user.into())),
        Query(NotificationQuery {
            limit: None,
            unread_only: None,
            include_operator: None,
            include_moderation: None,
            include_account: None,
            include_mentions: Some(include_mentions),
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
async fn a_caption_mention_is_stored_returned_and_notified_once() {
    let state = mention_state().await;
    seed_people(&state.db, &[("ala-id", "ala")]).await;

    let spot = post(&state, "Kawa z @Ala i @nieznany, pozdro @ala").await;
    assert_eq!(
        spot.mentions.0,
        vec![ContentMention {
            handle: "ala".into(),
            user_id: "ala-id".into()
        }]
    );
    assert_eq!(mentioned(&state.db, &spot.id).await, vec!["ala-id"]);

    let read = get_spot(
        State(state.clone()),
        Extension(UserId("reader".into())),
        Path(spot.id.clone()),
    )
    .await
    .unwrap()
    .0;
    assert_eq!(ids(&read), vec!["ala-id"]);

    let items = inbox(&state, "ala-id", true).await;
    assert_eq!(items.len(), 1);
    assert_eq!(items[0].kind, "mention");
    assert_eq!(items[0].actor_id, AUTHOR);
    assert_eq!(items[0].actor_name, "Name author");
    assert!(
        inbox(&state, "ala-id", false).await.is_empty(),
        "older clients must not see a kind they would mislabel"
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_profile_without_a_chosen_handle_is_mentioned_by_its_generated_handle() {
    let state = mention_state().await;
    seed_user_profile(&state.db, "no-handle", "Bez Nazwy").await;

    let spot = post(&state, "Dzięki @bez_nazwy za notatki").await;

    assert_eq!(ids(&spot), vec!["no-handle"]);
    assert_eq!(mentioned(&state.db, &spot.id).await, vec!["no-handle"]);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn only_five_mentions_count_and_self_mentions_do_not_notify() {
    let state = mention_state().await;
    let people: Vec<(String, String)> = (1..=7)
        .map(|n| (format!("p{n}-id"), format!("person{n}")))
        .collect();
    let refs: Vec<(&str, &str)> = people
        .iter()
        .map(|(id, handle)| (id.as_str(), handle.as_str()))
        .collect();
    seed_people(&state.db, &refs).await;

    let spot = post(
        &state,
        "@person1 @person2 @person3 @person4 @person5 @person6 @person7",
    )
    .await;
    assert_eq!(
        ids(&spot),
        vec!["p1-id", "p2-id", "p3-id", "p4-id", "p5-id"]
    );
    assert_eq!(mentioned(&state.db, &spot.id).await.len(), 5);

    let own = post(&state, "Ja, czyli @author, i @person6").await;
    assert_eq!(ids(&own), vec![AUTHOR, "p6-id"]);
    assert_eq!(mentioned(&state.db, &own.id).await, vec!["p6-id"]);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn blocks_either_way_and_restricted_accounts_are_plain_text() {
    let state = mention_state().await;
    seed_people(
        &state.db,
        &[
            ("blocked-id", "blocked"),
            ("blocker-id", "blocker"),
            ("gone-id", "gone"),
            ("ok-id", "okay"),
        ],
    )
    .await;
    sqlx::query(
        "INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES
            ($1, 'blocked-id', NOW()), ('blocker-id', $1, NOW())",
    )
    .bind(AUTHOR)
    .execute(&state.db)
    .await
    .unwrap();
    sqlx::query("INSERT INTO account_deletion_requests (user_id) VALUES ('gone-id')")
        .execute(&state.db)
        .await
        .unwrap();

    let spot = post(&state, "@blocked @blocker @gone @okay").await;
    assert_eq!(ids(&spot), vec!["ok-id"]);
    assert_eq!(mentioned(&state.db, &spot.id).await, vec!["ok-id"]);
    let stored: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM content_mentions WHERE spot_id = $1")
            .bind(&spot.id)
            .fetch_one(&state.db)
            .await
            .unwrap();
    assert_eq!(stored, 1);

    sqlx::query(
        "INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES ('viewer', 'ok-id', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();
    let seen = get_spot(
        State(state.clone()),
        Extension(UserId("viewer".into())),
        Path(spot.id.clone()),
    )
    .await
    .unwrap()
    .0;
    assert!(
        seen.mentions.is_empty(),
        "a viewer who blocked them sees plain text"
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn an_edit_notifies_only_newly_added_mentions() {
    let state = mention_state().await;
    seed_people(&state.db, &[("ala-id", "ala"), ("bob-id", "bob")]).await;
    let spot = post(&state, "Kawa z @ala").await;
    sqlx::query("DELETE FROM notifications WHERE spot_id = $1")
        .bind(&spot.id)
        .execute(&state.db)
        .await
        .unwrap();

    let edited = update_spot(
        State(state.clone()),
        Extension(UserId(AUTHOR.into())),
        Path(spot.id.clone()),
        Json(SpotUpdate {
            caption: "Kawa z @ala i @bob".into(),
            topics: String::new(),
            is_meetup: false,
            meetup_at: None,
            meetup_starts_at: None,
            ttl_hours: None,
            visibility: "public".into(),
        }),
    )
    .await
    .unwrap()
    .0;
    assert_eq!(ids(&edited), vec!["ala-id", "bob-id"]);
    assert_eq!(mentioned(&state.db, &spot.id).await, vec!["bob-id"]);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_held_post_notifies_only_once_it_is_published() {
    let db = setup_test_db().await;
    seed_people(&db, &[(AUTHOR, "author"), ("ala-id", "ala")]).await;
    seed_current_legal_acceptance(&db, AUTHOR).await;
    let (state, _fakes) = judged_state(db.clone(), "child_safety").await;

    let held = post_as(&state, AUTHOR, "Napisz do @ala", &[]).await;
    assert!(matches!(held, Err(ApiError::ModerationHeld(_))), "{held:?}");
    let (stored, notified): (i64, i64) = sqlx::query_as(
        "SELECT (SELECT COUNT(*) FROM content_mentions), (SELECT COUNT(*) FROM notifications WHERE kind = 'mention')",
    )
    .fetch_one(&db)
    .await
    .unwrap();
    assert_eq!((stored, notified), (0, 0));

    let mut published = None;
    for _ in 0..3 {
        sqlx::query("UPDATE moderation_cases SET status = 'approved', reviewed_at = NOW()")
            .execute(&db)
            .await
            .unwrap();
        match post_as(&state, AUTHOR, "Napisz do @ala", &[]).await {
            Ok(spot) => {
                published = Some(spot);
                break;
            }
            Err(ApiError::ModerationHeld(_)) => continue,
            Err(error) => panic!("{error:?}"),
        }
    }
    let spot = published.expect("an approved post publishes");
    assert_eq!(mentioned(&db, &spot.id).await, vec!["ala-id"]);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_followers_only_post_notifies_only_people_who_can_see_it() {
    let state = mention_state().await;
    seed_people(&state.db, &[("fan-id", "fan"), ("stranger-id", "stranger")]).await;
    sqlx::query(
        "INSERT INTO follows (follower_id, following_id, created_at) VALUES ('fan-id', $1, NOW())",
    )
    .bind(AUTHOR)
    .execute(&state.db)
    .await
    .unwrap();

    let spot = post_as(
        &state,
        AUTHOR,
        "@fan @stranger",
        &[("visibility", "followers")],
    )
    .await
    .unwrap();
    assert_eq!(ids(&spot), vec!["fan-id", "stranger-id"]);
    assert_eq!(mentioned(&state.db, &spot.id).await, vec!["fan-id"]);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_reply_mention_is_stored_listed_and_notified() {
    let state = mention_state().await;
    seed_people(&state.db, &[("ala-id", "ala"), ("replier", "replier")]).await;
    seed_current_legal_acceptance(&state.db, "replier").await;
    let spot = post(&state, "Kto na kawę?").await;

    let reply = create_reply(
        State(state.clone()),
        Extension(UserId("replier".into())),
        Path(spot.id.clone()),
        Json(NewReply {
            body: "Ja i @ala".into(),
            author_name: "Name replier".into(),
            parent_reply_id: None,
        }),
    )
    .await
    .unwrap()
    .1
    .0;
    assert_eq!(reply.mentions.0.len(), 1);

    let listed = list_replies(
        State(state.clone()),
        Extension(UserId("reader".into())),
        Path(spot.id.clone()),
        Query(ReplyQuery {
            limit: None,
            cursor_after: None,
            cursor_id: None,
        }),
    )
    .await
    .unwrap()
    .0;
    assert_eq!(listed[0].mentions.0[0].user_id, "ala-id");

    let items = inbox(&state, "ala-id", true).await;
    assert_eq!(items.len(), 1);
    assert_eq!(items[0].actor_id, "replier");
    assert_eq!(items[0].actor_name, "Name replier");
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_shadowbanned_writer_notifies_nobody() {
    let state = mention_state().await;
    seed_people(&state.db, &[("ala-id", "ala"), ("replier", "replier")]).await;
    seed_current_legal_acceptance(&state.db, "replier").await;
    let spot = post(&state, "Kto na kawę?").await;
    // Stands in for an active shadowban: only the rule in the insert is under test.
    sqlx::raw_sql(
        "CREATE OR REPLACE VIEW bespotted_shadowed_accounts AS SELECT 'replier'::text AS user_id",
    )
    .execute(&state.db)
    .await
    .unwrap();

    let _reply = create_reply(
        State(state.clone()),
        Extension(UserId("replier".into())),
        Path(spot.id.clone()),
        Json(NewReply {
            body: "Kup teraz @ala".into(),
            author_name: "Name replier".into(),
            parent_reply_id: None,
        }),
    )
    .await
    .unwrap();

    assert!(mentioned(&state.db, &spot.id).await.is_empty());
}
