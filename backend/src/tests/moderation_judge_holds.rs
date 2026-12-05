use super::duplicate_submit::{multipart, spot_state};
use super::*;
use crate::ip_rate_limit::public_api_router;
use crate::routes::scheduled_spot_publisher::publish_due_scheduled_spots;
use crate::routes::scheduled_spots::list_scheduled_spots;
use crate::tests::moderation_fake::*;
use crate::tests::moderation_judge::{configure_judge, judge_reply};
use tower::ServiceExt;

pub(super) const HELD: &str = "Ktoś z akademika zostawił rower przy bramie od strony parku";
pub(super) const SIGNED: &str = "Darmowe ciasto w kuchni na trzecim piętrze, częstujcie się";

pub(super) async fn closed_port_url() -> String {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    drop(listener);
    format!("http://{address}/v1/chat/completions")
}

/// The guard passes everything and the judge's PC is off.
pub(super) async fn judge_away_state() -> (AppState, FakeProvider) {
    let mut state = spot_state(&["author", "viewer"]).await;
    let (bielik, _) = static_provider(StatusCode::OK, bielik_allowed(), StdDuration::ZERO).await;
    state.polish_guard_api_url = Some(bielik.url.clone());
    state.admin_user_ids = Arc::new(HashSet::from(["operator".to_string()]));
    configure_judge(&mut state, &closed_port_url().await, 1_000);
    (state, bielik)
}

pub(super) async fn judge_returns(state: &mut AppState, category: &str) -> FakeProvider {
    let (judge, _) =
        static_provider(StatusCode::OK, judge_reply(category), StdDuration::ZERO).await;
    configure_judge(state, &judge.url, 1_000);
    judge
}

pub(super) async fn send(
    state: &AppState,
    caption: &str,
    anonymous: bool,
) -> Result<Spot, ApiError> {
    let anonymous = if anonymous { "true" } else { "false" };
    let fields = [
        ("latitude", "51.1079"),
        ("longitude", "17.0385"),
        ("caption", caption),
        ("author_name", "author"),
        ("is_anonymous", anonymous),
    ];
    create_spot(
        State(state.clone()),
        Extension(UserId("author".into())),
        multipart(state, &fields, None).await,
    )
    .await
    .map(|(_, Json(spot))| spot)
}

pub(super) async fn held_ids(db: &PgPool) -> Vec<(String, String)> {
    sqlx::query_as("SELECT id, hold_state FROM scheduled_spots ORDER BY held_since, id")
        .fetch_all(db)
        .await
        .unwrap()
}

pub(super) async fn count(db: &PgPool, sql: &str) -> i64 {
    sqlx::query_scalar(sql).fetch_one(db).await.unwrap()
}

async fn body(app: &Router, uri: &str) -> String {
    let response = app
        .clone()
        .oneshot(
            Request::builder()
                .uri(uri)
                .extension(axum::extract::ConnectInfo(std::net::SocketAddr::from((
                    [127, 0, 0, 1],
                    9,
                ))))
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    let bytes = axum::body::to_bytes(response.into_body(), usize::MAX)
        .await
        .unwrap();
    String::from_utf8_lossy(&bytes).into_owned()
}

/// Every read a guest or another signed-in person has of posts, places and
/// counts, as the routes answer them.
async fn public_reads(state: &AppState, viewer: &str, held_id: &str) -> Vec<String> {
    clear_all_response_caches(state).await;
    let guest = public_api_router().unwrap().with_state(state.clone());
    let signed = spot_reads_router()
        .route("/api/hubs", get(list_hubs))
        .route("/api/spots/{id}", get(get_spot))
        .route("/api/users/{id}", get(get_user_profile))
        .route("/api/users/search", get(search_user_profiles))
        .layer(Extension(UserId(viewer.to_owned())))
        .with_state(state.clone());
    let mut bodies = Vec::new();
    for uri in [
        "/api/public/spots?lat=51.1&lng=17.0".to_owned(),
        "/api/public/spots/points?west=16&south=50&east=18&north=52".to_owned(),
        "/api/public/spots/cities".to_owned(),
        "/api/public/hubs".to_owned(),
        "/api/public/users/author".to_owned(),
        "/api/public/users/author/spots".to_owned(),
        format!("/api/public/spots/{held_id}"),
        format!("/share/spots/{held_id}"),
    ] {
        bodies.push(body(&guest, &uri).await);
    }
    for uri in [
        "/api/spots?lat=51.1&lng=17.0".to_owned(),
        "/api/spots/points?west=16&south=50&east=18&north=52".to_owned(),
        "/api/spots/cities".to_owned(),
        "/api/hubs".to_owned(),
        "/api/users/author".to_owned(),
        "/api/users/search?q=author".to_owned(),
        format!("/api/spots/{held_id}"),
    ] {
        bodies.push(body(&signed, &uri).await);
    }
    bodies
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn an_anonymous_post_waits_unseen_and_publishes_once_the_judge_clears_it() {
    let (mut state, _bielik) = judge_away_state().await;
    let before = public_reads(&state, "viewer", "none").await;

    let sent_at = Utc::now();
    let refused = send(&state, HELD, true).await.unwrap_err();
    assert!(matches!(refused, ApiError::ModerationAwaitingCheck));
    let response = refused.into_response();
    assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
    let payload: Value = serde_json::from_slice(
        &axum::body::to_bytes(response.into_body(), usize::MAX)
            .await
            .unwrap(),
    )
    .unwrap();
    assert_eq!(payload["code"], "moderation_blocked");
    assert_eq!(payload["reason"], "awaiting_check");
    assert_eq!(payload["error"], AWAITING_CHECK_MESSAGE);

    let held = held_ids(&state.db).await;
    assert_eq!(held.len(), 1);
    assert_eq!(held[0].1, "awaiting_judge");
    let held_id = held[0].0.clone();
    assert_eq!(count(&state.db, "SELECT COUNT(*) FROM spots").await, 0);
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM moderation_judge_backlog").await,
        0,
        "the held post is judged as a whole, not as a published text"
    );

    for viewer in ["viewer", "author"] {
        for read in public_reads(&state, viewer, &held_id).await {
            assert!(!read.contains(HELD) && !read.contains(&held_id), "{read}");
        }
    }
    let counts_now = public_reads(&state, "viewer", "none").await;
    for (index, (was, now)) in before.iter().zip(&counts_now).enumerate() {
        assert_eq!(was, now, "read {index} changed while the post waits");
    }

    let Json(mine) = list_scheduled_spots(State(state.clone()), Extension(UserId("author".into())))
        .await
        .unwrap();
    assert_eq!(mine.len(), 1);
    assert!(mine[0].awaiting_check);

    let again = send(&state, HELD, true).await.unwrap_err();
    assert!(matches!(again, ApiError::ModerationAwaitingCheck));
    assert_eq!(
        held_ids(&state.db).await.len(),
        1,
        "a resend is the same post"
    );

    assert_eq!(
        run_held_spot_round(&state, HELD_ALERT_AFTER_SECONDS)
            .await
            .unwrap(),
        0
    );
    assert_eq!(
        publish_due_scheduled_spots(&state).await.unwrap().published,
        0
    );

    tokio::time::sleep(StdDuration::from_secs(6)).await;
    let _judge = judge_returns(&mut state, "none").await;
    assert_eq!(
        run_held_spot_round(&state, HELD_ALERT_AFTER_SECONDS)
            .await
            .unwrap(),
        1
    );
    assert_eq!(
        publish_due_scheduled_spots(&state).await.unwrap().published,
        1
    );
    let (created_at, held_since): (DateTime<Utc>, DateTime<Utc>) =
        sqlx::query_as("SELECT created_at, $2::timestamptz FROM spots WHERE id = $1")
            .bind(&held_id)
            .bind(sent_at)
            .fetch_one(&state.db)
            .await
            .unwrap();
    assert!(
        created_at <= held_since + ChronoDuration::seconds(5),
        "the post keeps the time it was sent"
    );
    let published = public_reads(&state, "viewer", &held_id).await;
    assert!(published[0].contains(HELD), "{}", published[0]);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_signed_post_publishes_as_before_while_the_judge_is_away() {
    let (state, _bielik) = judge_away_state().await;
    let spot = send(&state, SIGNED, false).await.unwrap();
    assert!(!spot.is_anonymous);
    assert_eq!(count(&state.db, "SELECT COUNT(*) FROM spots").await, 1);
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM scheduled_spots").await,
        0
    );
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM moderation_judge_backlog").await,
        1
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn the_switch_off_publishes_anonymous_posts_as_before() {
    let (mut state, _bielik) = judge_away_state().await;
    let judge = state.moderation_judge.take().unwrap();
    state.moderation_judge = Some(judge.with_anonymous_hold(false));
    send(&state, HELD, true).await.unwrap();
    assert_eq!(count(&state.db, "SELECT COUNT(*) FROM spots").await, 1);
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM scheduled_spots").await,
        0
    );
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM moderation_judge_backlog").await,
        1
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_holding_verdict_keeps_posts_unpublished_for_a_person_in_order() {
    let (mut state, _bielik) = judge_away_state().await;
    send(&state, HELD, true).await.unwrap_err();
    send(
        &state,
        "Drugi anonimowy wpis o kimś z roku, który ciągle się spóźnia",
        true,
    )
    .await
    .unwrap_err();
    let held = held_ids(&state.db).await;

    let _judge = judge_returns(&mut state, "privacy").await;
    assert_eq!(
        run_held_spot_round(&state, HELD_ALERT_AFTER_SECONDS)
            .await
            .unwrap(),
        2
    );
    assert_eq!(
        publish_due_scheduled_spots(&state).await.unwrap().published,
        0
    );
    let cases: Vec<(String, String, Option<String>)> = sqlx::query_as(
        "SELECT source, status, target_id FROM moderation_cases ORDER BY created_at, id",
    )
    .fetch_all(&state.db)
    .await
    .unwrap();
    assert_eq!(
        cases,
        held.iter()
            .map(|(id, _)| ("held_for_review".into(), "pending".into(), Some(id.clone())))
            .collect::<Vec<_>>(),
        "oldest post judged first"
    );
    assert!(
        held_ids(&state.db)
            .await
            .iter()
            .all(|(_, hold)| hold == "awaiting_person")
    );
    assert_eq!(count(&state.db, "SELECT COUNT(*) FROM spots").await, 0);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn self_harm_publishes_with_an_alert_case_on_the_post() {
    let (mut state, _bielik) = judge_away_state().await;
    send(&state, HELD, true).await.unwrap_err();
    let held_id = held_ids(&state.db).await[0].0.clone();
    let _judge = judge_returns(&mut state, "self_harm").await;
    run_held_spot_round(&state, HELD_ALERT_AFTER_SECONDS)
        .await
        .unwrap();
    assert_eq!(
        publish_due_scheduled_spots(&state).await.unwrap().published,
        1
    );
    let case: (String, Option<String>) =
        sqlx::query_as("SELECT source, target_id FROM moderation_cases")
            .fetch_one(&state.db)
            .await
            .unwrap();
    assert_eq!(case, ("self_harm_alert".into(), Some(held_id)));
}
