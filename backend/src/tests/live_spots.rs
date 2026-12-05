use super::*;
use futures_util::StreamExt;
use tower::ServiceExt;

#[test]
fn a_batch_names_each_place_once_and_falls_back_to_a_resync() {
    let change = |lat: f64, lng: f64| format!(r#"{{"lat":{lat},"lng":{lng}}}"#);
    assert_eq!(
        batch_event(&[
            change(51.11, 17.06),
            change(51.11, 17.06),
            change(52.23, 21.01)
        ]),
        LiveEvent::Places(vec![[51.11, 17.06], [52.23, 21.01]])
    );
    assert_eq!(batch_event(&["not json".into()]), LiveEvent::Resync);
    let many: Vec<String> = (0..60)
        .map(|index| change(50.0 + f64::from(index) / 100.0, 19.0))
        .collect();
    assert_eq!(batch_event(&many), LiveEvent::Resync);
}

// The test schema is built by hand, so the trigger comes from the real migration.
async fn live_state() -> AppState {
    let db = setup_test_db().await;
    for migration in [
        include_str!("../../migrations/20261111120000_spot_change_notify.sql"),
        include_str!("../../migrations/20261114100000_live_public_changes_only.sql"),
    ] {
        sqlx::raw_sql(migration).execute(&db).await.unwrap();
    }
    test_state(db)
}

async fn insert_spot_at(db: &PgPool, id: &str, latitude: f64, longitude: f64) {
    sqlx::query(
        "INSERT INTO spots (id, latitude, longitude, caption, topics, is_meetup,
                            author_id, author_name, created_at)
         VALUES ($1, $2, $3, 'Live', '', FALSE, 'live-author', 'Live', NOW())",
    )
    .bind(id)
    .bind(latitude)
    .bind(longitude)
    .execute(db)
    .await
    .unwrap();
}

// The channel is shared by every test schema in the database, so other tests
// may add their own places; only the ones asked for count.
async fn wait_for_places(
    events: &mut tokio::sync::broadcast::Receiver<LiveEvent>,
    wanted: &[[f64; 2]],
) -> bool {
    let mut missing = wanted.to_vec();
    let deadline = tokio::time::Instant::now() + StdDuration::from_secs(10);
    while let Ok(Ok(event)) = tokio::time::timeout_at(deadline, events.recv()).await {
        if let LiveEvent::Places(places) = event {
            missing.retain(|place| !places.contains(place));
        }
        if missing.is_empty() {
            return true;
        }
    }
    false
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_new_spot_reaches_listeners_rounded_and_drops_cached_lists() {
    let state = live_state().await;
    let mut events = state.live_spots.subscribe();
    spawn_live_spot_listener(state.clone());
    // Give the listener time to LISTEN before the insert.
    tokio::time::sleep(StdDuration::from_millis(500)).await;
    for key in ["spots:v1:viewer:query", "profile:v1:viewer:x"] {
        state.response_cache.write().await.insert(
            key.into(),
            CachedJsonPayload {
                bytes: b"[]".to_vec(),
                expires_at: Instant::now() + StdDuration::from_secs(60),
            },
        );
    }

    insert_spot_at(&state.db, "live-spot", 10.123_456, -20.456_789).await;

    assert!(wait_for_places(&mut events, &[[10.12, -20.46]]).await);
    let cache = state.response_cache.read().await;
    assert!(!cache.contains_key("spots:v1:viewer:query"));
    assert!(cache.contains_key("profile:v1:viewer:x"));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_moved_spot_reports_the_old_and_the_new_place() {
    let state = live_state().await;
    insert_spot_at(&state.db, "moving", 11.0, 12.0).await;
    let mut events = state.live_spots.subscribe();
    spawn_live_spot_listener(state.clone());
    tokio::time::sleep(StdDuration::from_millis(500)).await;

    sqlx::query("UPDATE spots SET latitude = 11.5 WHERE id = 'moving'")
        .execute(&state.db)
        .await
        .unwrap();

    assert!(wait_for_places(&mut events, &[[11.0, 12.0], [11.5, 12.0]]).await);
}

#[tokio::test]
async fn the_stream_is_public_and_sends_published_places() {
    let db = PgPoolOptions::new()
        .connect_lazy("postgres://bespotted:test@127.0.0.1:1/test")
        .unwrap();
    let state = test_state(db);
    let app = live_spots_router().unwrap().with_state(state.clone());
    let response = app
        .oneshot(
            Request::builder()
                .uri("/api/live/spots")
                .extension(axum::extract::ConnectInfo(std::net::SocketAddr::from((
                    [127, 0, 0, 1],
                    9,
                ))))
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response.headers()[header::CONTENT_TYPE],
        "text/event-stream"
    );

    let mut body = response.into_body().into_data_stream();
    // Well under the 20 s keep-alive: the opening comment flushes the headers
    // through the tunnel at once.
    let opened = tokio::time::timeout(StdDuration::from_secs(1), body.next())
        .await
        .expect("the first chunk comes before the keep-alive")
        .unwrap()
        .unwrap();
    assert_eq!(String::from_utf8(opened.to_vec()).unwrap(), ": open\n\n");

    state
        .live_spots
        .publish(LiveEvent::Places(vec![[51.11, 17.06]]));
    let frame = tokio::time::timeout(StdDuration::from_secs(5), body.next())
        .await
        .unwrap()
        .unwrap()
        .unwrap();
    let text = String::from_utf8(frame.to_vec()).unwrap();
    assert!(text.contains("event: spots"), "{text}");
    assert!(
        text.contains(r#"data: {"places":[[51.11,17.06]]}"#),
        "{text}"
    );

    state.live_spots.close();
    let end = tokio::time::timeout(StdDuration::from_secs(5), body.next())
        .await
        .unwrap();
    assert!(end.is_none(), "the stream ends on shutdown");
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn author_wide_writes_say_nothing_and_a_caption_edit_does() {
    let state = live_state().await;
    insert_spot_at(&state.db, "own-a", 13.0, 14.0).await;
    insert_spot_at(&state.db, "own-b", 15.0, 16.0).await;
    insert_spot_at(&state.db, "own-c", 17.0, 18.0).await;
    let mut events = state.live_spots.subscribe();
    spawn_live_spot_listener(state.clone());
    tokio::time::sleep(StdDuration::from_millis(500)).await;

    // An avatar change rewrites the snapshot on every post of the author.
    sqlx::query("UPDATE spots SET author_avatar = 'new.jpg' WHERE author_id = 'live-author'")
        .execute(&state.db)
        .await
        .unwrap();
    // Account deletion removes them all in one quiet transaction.
    let mut transaction = state.db.begin().await.unwrap();
    sqlx::query("SELECT set_config('bespotted.live_quiet', 'on', TRUE)")
        .execute(&mut *transaction)
        .await
        .unwrap();
    sqlx::query("DELETE FROM spots WHERE id IN ('own-a', 'own-b')")
        .execute(&mut *transaction)
        .await
        .unwrap();
    transaction.commit().await.unwrap();
    sqlx::query("UPDATE spots SET caption = 'Edited' WHERE id = 'own-c'")
        .execute(&state.db)
        .await
        .unwrap();

    let deadline = tokio::time::Instant::now() + StdDuration::from_secs(10);
    let mut seen: Vec<[f64; 2]> = Vec::new();
    while !seen.contains(&[17.0, 18.0]) {
        let Ok(Ok(event)) = tokio::time::timeout_at(deadline, events.recv()).await else {
            panic!("the caption edit was not reported");
        };
        if let LiveEvent::Places(places) = event {
            seen.extend(places);
        }
    }
    // The edit came last, so anything about the quiet writes came before it.
    assert!(!seen.contains(&[13.0, 14.0]), "{seen:?}");
    assert!(!seen.contains(&[15.0, 16.0]), "{seen:?}");
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_followers_only_post_stays_off_the_public_stream() {
    let state = live_state().await;
    let mut events = state.live_spots.subscribe();
    spawn_live_spot_listener(state.clone());
    tokio::time::sleep(StdDuration::from_millis(500)).await;

    // Apart in time, so each write lands in its own batch.
    let pause = || tokio::time::sleep(StdDuration::from_millis(1_000));
    sqlx::query(
        "INSERT INTO spots (id, latitude, longitude, caption, topics, is_meetup,
                            author_id, author_name, created_at, visibility)
         VALUES ('private', 21.0, 22.0, 'Live', '', FALSE, 'live-author', 'Live', NOW(),
                 'followers')",
    )
    .execute(&state.db)
    .await
    .unwrap();
    pause().await;
    insert_spot_at(&state.db, "public", 23.0, 24.0).await;
    pause().await;
    sqlx::query("UPDATE spots SET visibility = 'public' WHERE id = 'private'")
        .execute(&state.db)
        .await
        .unwrap();

    let deadline = tokio::time::Instant::now() + StdDuration::from_secs(10);
    let mut batches: Vec<Vec<[f64; 2]>> = Vec::new();
    while !batches.iter().flatten().any(|place| *place == [21.0, 22.0]) {
        let Ok(Ok(event)) = tokio::time::timeout_at(deadline, events.recv()).await else {
            panic!("the post that became public was not reported");
        };
        if let LiveEvent::Places(places) = event {
            batches.push(places);
        }
    }
    // Reported only once it turned public, after the public post.
    let public_at = batches
        .iter()
        .position(|places| places.contains(&[23.0, 24.0]))
        .expect("the public post was reported first");
    let private_at = batches
        .iter()
        .position(|places| places.contains(&[21.0, 22.0]))
        .unwrap();
    assert!(public_at < private_at, "{batches:?}");
}

#[test]
fn one_address_cannot_take_every_stream() {
    let counts = std::sync::Mutex::new(HashMap::new());
    let one: std::net::IpAddr = [203, 0, 113, 1].into();
    let other: std::net::IpAddr = [203, 0, 113, 2].into();
    for _ in 0..MAX_CONNECTIONS_PER_CLIENT {
        assert!(claim_client(&counts, one));
    }
    assert!(!claim_client(&counts, one));
    assert!(claim_client(&counts, other));

    release_client(&counts, one);
    assert!(claim_client(&counts, one));
    for _ in 0..MAX_CONNECTIONS_PER_CLIENT {
        release_client(&counts, one);
    }
    assert!(
        !counts.lock().unwrap().contains_key(&one),
        "an idle address is forgotten"
    );
}
