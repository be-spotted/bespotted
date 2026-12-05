use super::*;
use crate::tests::moderation_fake::*;
use crate::tests::moderation_judge::{configure_judge, judge_reply};
use std::sync::atomic::{AtomicUsize, Ordering};

const POST: &str = "Sprzedam gotowe zaliczenie z analizy, pisz na priv";

async fn closed_port_url() -> String {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    drop(listener);
    format!("http://{address}/v1/chat/completions")
}

/// The guard passes everything and the judge is away, as when the PC is off.
async fn state_without_judge(db: PgPool) -> (AppState, impl Sized) {
    let (bielik, _) = static_provider(StatusCode::OK, bielik_allowed(), StdDuration::ZERO).await;
    let mut state = test_state(db);
    state.polish_guard_api_url = Some(bielik.url.clone());
    state.admin_user_ids = Arc::new(HashSet::from(["operator".to_string()]));
    configure_judge(&mut state, &closed_port_url().await, 1_000);
    (state, bielik)
}

async fn publish(state: &AppState, subject_type: &'static str, subject_id: Option<&str>) {
    let field = (subject_type == "spot").then_some(ModeratedField::Caption);
    check_published_text(
        state,
        ModerationAuditContext {
            actor_user_id: "author",
            subject_type,
            subject_id,
        },
        POST,
        field,
    )
    .await
    .unwrap();
}

async fn store_spot(db: &PgPool, id: &str, caption: &str) {
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup,
             author_id, author_name, is_anonymous, created_at)
         VALUES ($1, 52, 21, $2, '', FALSE, 'author', 'Author', FALSE, NOW())",
    )
    .bind(id)
    .bind(caption)
    .execute(db)
    .await
    .unwrap();
}

async fn backlog(db: &PgPool) -> i64 {
    sqlx::query_scalar("SELECT COUNT(*) FROM moderation_judge_backlog")
        .fetch_one(db)
        .await
        .unwrap()
}

async fn cases(db: &PgPool) -> Vec<(String, Option<String>)> {
    sqlx::query_as("SELECT source, target_id FROM moderation_cases ORDER BY created_at")
        .fetch_all(db)
        .await
        .unwrap()
}

async fn judge_returns(state: &mut AppState, category: &str) -> (FakeProvider, Arc<AtomicUsize>) {
    let (judge, hits) =
        static_provider(StatusCode::OK, judge_reply(category), StdDuration::ZERO).await;
    configure_judge(state, &judge.url, 1_000);
    (judge, hits)
}

#[tokio::test]
async fn only_a_configured_judge_that_did_not_answer_counts_as_missed() {
    let (bielik, _) = static_provider(StatusCode::OK, bielik_allowed(), StdDuration::ZERO).await;
    let mut state = provider_state();
    state.polish_guard_api_url = Some(bielik.url.clone());
    assert!(
        !moderate_text(&state, POST, None)
            .await
            .unwrap()
            .judge_missed
    );

    configure_judge(&mut state, &closed_port_url().await, 1_000);
    assert!(
        moderate_text(&state, POST, None)
            .await
            .unwrap()
            .judge_missed
    );

    let (_judge, _) = judge_returns(&mut state, "none").await;
    assert!(
        !moderate_text(&state, POST, None)
            .await
            .unwrap()
            .judge_missed
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_post_the_judge_missed_gets_a_case_once_the_judge_is_back() {
    let db = setup_test_db().await;
    let (mut state, _bielik) = state_without_judge(db.clone()).await;
    publish(&state, "spot", None).await;
    store_spot(&db, "spot-1", POST).await;
    assert_eq!(backlog(&db).await, 1);

    assert_eq!(drain_judge_backlog(&state, 0).await.unwrap(), 0);
    assert_eq!(backlog(&db).await, 1, "the judge is still away");

    let (_judge, _) = judge_returns(&mut state, "cheating").await;
    assert_eq!(drain_judge_backlog(&state, 0).await.unwrap(), 1);
    assert_eq!(backlog(&db).await, 0);
    assert_eq!(
        cases(&db).await,
        vec![("held_for_review".to_string(), Some("spot-1".to_string()))]
    );
    let alerts: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM notifications WHERE user_id = 'operator' AND kind = $1",
    )
    .bind(OPERATOR_HELD_KIND)
    .fetch_one(&db)
    .await
    .unwrap();
    assert_eq!(alerts, 1);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_reply_the_judge_missed_is_found_by_its_text() {
    let db = setup_test_db().await;
    let (mut state, _bielik) = state_without_judge(db.clone()).await;
    store_spot(&db, "spot-1", "Zwykły wpis").await;
    publish(&state, "reply", Some("spot-1")).await;
    sqlx::query(
        "INSERT INTO replies (id, spot_id, author_id, author_name, body, created_at)
         VALUES ('reply-1', 'spot-1', 'author', 'Author', $1, NOW())",
    )
    .bind(POST)
    .execute(&db)
    .await
    .unwrap();

    let (_judge, _) = judge_returns(&mut state, "self_harm").await;
    assert_eq!(drain_judge_backlog(&state, 0).await.unwrap(), 1);
    assert_eq!(
        cases(&db).await,
        vec![("self_harm_alert".to_string(), Some("reply-1".to_string()))]
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_clean_post_leaves_the_backlog_without_a_case() {
    let db = setup_test_db().await;
    let (mut state, _bielik) = state_without_judge(db.clone()).await;
    publish(&state, "spot", None).await;
    store_spot(&db, "spot-1", POST).await;

    let (_judge, _) = judge_returns(&mut state, "none").await;
    assert_eq!(drain_judge_backlog(&state, 0).await.unwrap(), 1);
    assert_eq!(backlog(&db).await, 0);
    assert!(cases(&db).await.is_empty());
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_text_without_a_visible_post_is_dropped_without_asking_the_judge() {
    let db = setup_test_db().await;
    let (mut state, _bielik) = state_without_judge(db.clone()).await;
    publish(&state, "spot", None).await;
    store_spot(&db, "spot-1", "Autor zmienił treść").await;

    let (_judge, hits) = judge_returns(&mut state, "scam").await;
    assert_eq!(drain_judge_backlog(&state, 0).await.unwrap(), 1);
    assert_eq!(backlog(&db).await, 0);
    assert_eq!(hits.load(Ordering::SeqCst), 0);
    assert!(cases(&db).await.is_empty());
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_fresh_text_whose_post_is_stored_is_judged_at_once() {
    let db = setup_test_db().await;
    let (mut state, _bielik) = state_without_judge(db.clone()).await;
    publish(&state, "spot", None).await;
    store_spot(&db, "spot-1", POST).await;
    let (_judge, hits) = judge_returns(&mut state, "scam").await;

    // Inside the grace: the post is public, so waiting would only keep it so.
    assert_eq!(drain_judge_backlog(&state, 600).await.unwrap(), 1);
    assert_eq!(hits.load(Ordering::SeqCst), 1);
    assert_eq!(backlog(&db).await, 0);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn an_older_post_with_the_same_text_does_not_stand_in_for_the_new_one() {
    let db = setup_test_db().await;
    let (mut state, _bielik) = state_without_judge(db.clone()).await;
    store_spot(&db, "old-post", POST).await;
    sqlx::query("UPDATE spots SET created_at = NOW() - INTERVAL '1 hour' WHERE id = 'old-post'")
        .execute(&db)
        .await
        .unwrap();
    // The same text again; its post is still being stored with its media.
    publish(&state, "spot", None).await;
    let (_judge, hits) = judge_returns(&mut state, "scam").await;

    assert_eq!(drain_judge_backlog(&state, 600).await.unwrap(), 0);
    assert_eq!(hits.load(Ordering::SeqCst), 0);
    assert_eq!(backlog(&db).await, 1, "the row waits for its own post");

    store_spot(&db, "new-post", POST).await;
    assert_eq!(drain_judge_backlog(&state, 600).await.unwrap(), 1);
    let hidden: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM spots WHERE moderation_hidden_at IS NOT NULL")
            .fetch_one(&db)
            .await
            .unwrap();
    assert_eq!(hidden, 2, "both posts with the text are hidden");
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_fresh_or_scheduled_text_waits_in_the_backlog() {
    let db = setup_test_db().await;
    let (mut state, _bielik) = state_without_judge(db.clone()).await;
    publish(&state, "spot", None).await;
    let (_judge, hits) = judge_returns(&mut state, "scam").await;

    assert_eq!(drain_judge_backlog(&state, 600).await.unwrap(), 0);
    assert_eq!(backlog(&db).await, 1, "its post may not be stored yet");

    sqlx::query(
        "INSERT INTO scheduled_spots
            (id, author_id, latitude, longitude, caption, ttl_hours,
             submit_fingerprint, publish_at)
         VALUES ('waiting', 'author', 52, 21, $1, 6, 'print', NOW() + INTERVAL '1 day')",
    )
    .bind(POST)
    .execute(&db)
    .await
    .unwrap();
    assert_eq!(drain_judge_backlog(&state, 0).await.unwrap(), 0);
    assert_eq!(
        backlog(&db).await,
        1,
        "the scheduled post is not public yet"
    );
    assert_eq!(hits.load(Ordering::SeqCst), 0);
}

async fn hidden(db: &PgPool, id: &str) -> bool {
    sqlx::query_scalar("SELECT moderation_hidden_at IS NOT NULL FROM spots WHERE id = $1")
        .bind(id)
        .fetch_one(db)
        .await
        .unwrap()
}

async fn notices(db: &PgPool, kind: &str) -> i64 {
    sqlx::query_scalar("SELECT COUNT(*) FROM notifications WHERE user_id = 'author' AND kind = $1")
        .bind(kind)
        .fetch_one(db)
        .await
        .unwrap()
}

async fn review(state: &AppState, status: &str) {
    let case_id: String = sqlx::query_scalar("SELECT id FROM moderation_cases")
        .fetch_one(&state.db)
        .await
        .unwrap();
    for (status, note) in [("reviewing", None), (status, Some("Decyzja operatora"))] {
        review_moderation_case(
            State(state.clone()),
            Extension(UserId("operator".into())),
            Path(case_id.clone()),
            Json(ReviewModerationCaseInput {
                status: status.into(),
                note: note.map(String::from),
            }),
        )
        .await
        .unwrap();
    }
}

/// Two posts with the queued text are public when the judge comes back.
async fn state_with_judged_posts(category: &str) -> (AppState, impl Sized) {
    let db = setup_test_db().await;
    let (mut state, bielik) = state_without_judge(db.clone()).await;
    seed_user_profile(&db, "author", "author").await;
    publish(&state, "spot", None).await;
    store_spot(&db, "spot-1", POST).await;
    store_spot(&db, "spot-2", POST).await;
    let (judge, _) = judge_returns(&mut state, category).await;
    assert_eq!(drain_judge_backlog(&state, 0).await.unwrap(), 1);
    (state, (bielik, judge))
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_post_the_judge_would_have_held_is_hidden_and_approval_restores_it() {
    let (state, _fakes) = state_with_judged_posts("threat").await;
    let db = &state.db;
    assert!(hidden(db, "spot-1").await && hidden(db, "spot-2").await);
    assert_eq!(notices(db, "moderation_hidden").await, 2);
    let (actor, rule, automated): (String, String, bool) = sqlx::query_as(
        "SELECT action.actor_user_id, action.rule, action.automated_detection
         FROM spots spot
         JOIN moderation_actions action ON action.id = spot.moderation_hidden_by_action_id
         WHERE spot.id = 'spot-1'",
    )
    .fetch_one(db)
    .await
    .unwrap();
    assert_eq!(
        (actor.as_str(), rule.as_str(), automated),
        ("system", "threats_harassment", true)
    );

    review(&state, "approved").await;
    assert!(!hidden(db, "spot-1").await && !hidden(db, "spot-2").await);
    assert_eq!(notices(db, "moderation_restored").await, 2);
    assert_eq!(notices(db, "moderation_approved").await, 0);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_confirmed_case_keeps_the_judged_post_hidden() {
    let (state, _fakes) = state_with_judged_posts("scam").await;
    review(&state, "confirmed").await;
    assert!(hidden(&state.db, "spot-1").await);
    assert_eq!(notices(&state.db, "moderation_restored").await, 0);
    assert_eq!(notices(&state.db, "moderation_approved").await, 0);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_self_harm_post_the_judge_missed_stays_public() {
    let (state, _fakes) = state_with_judged_posts("self_harm_acute").await;
    assert!(!hidden(&state.db, "spot-1").await);
    assert_eq!(
        cases(&state.db).await,
        vec![("self_harm_alert".to_string(), Some("spot-1".to_string()))]
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn hiding_a_judged_post_closes_its_open_reports() {
    let db = setup_test_db().await;
    let (mut state, _bielik) = state_without_judge(db.clone()).await;
    publish(&state, "spot", None).await;
    store_spot(&db, "spot-1", POST).await;
    sqlx::query(
        "INSERT INTO reports
            (id, reporter_user_id, target_type, target_id, reason, status, created_at)
         VALUES ('report-1', 'reporter', 'spot', 'spot-1', 'Spam', 'pending', NOW())",
    )
    .execute(&db)
    .await
    .unwrap();

    let (_judge, _) = judge_returns(&mut state, "drugs").await;
    assert_eq!(drain_judge_backlog(&state, 0).await.unwrap(), 1);
    let status: String = sqlx::query_scalar("SELECT status FROM reports WHERE id = 'report-1'")
        .fetch_one(&db)
        .await
        .unwrap();
    assert_eq!(status, "actioned");
}
