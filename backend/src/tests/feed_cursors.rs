use super::*;

fn spot_query() -> SpotQuery {
    SpotQuery {
        lat: None,
        lng: None,
        id: None,
        following_only: None,
        hide_official: None,
        saved_only: None,
        topic: None,
        meetup_only: None,
        cursor_before: None,
        cursor_distance: None,
        cursor_id: None,
        sort: None,
        min_distance_km: None,
        radius_km: None,
        limit: None,
    }
}

fn ids(spots: &[Spot]) -> Vec<&str> {
    spots.iter().map(|spot| spot.id.as_str()).collect()
}

async fn rising_page(state: &AppState, after: Option<&Spot>) -> Vec<Spot> {
    let (lat, lng) = (52.0, 21.0);
    let mut query = spot_query();
    query.lat = Some(lat);
    query.lng = Some(lng);
    query.sort = Some("rising".into());
    query.limit = Some(2);
    if let Some(last) = after {
        query.cursor_distance =
            Some((last.latitude - lat).powi(2) + (last.longitude - lng).powi(2));
        query.cursor_before = Some(last.created_at.to_rfc3339());
        query.cursor_id = Some(last.id.clone());
    }
    list_spots(
        State(state.clone()),
        Extension(UserId("viewer".into())),
        Query(query),
    )
    .await
    .unwrap()
    .0
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn rising_feed_pages_follow_the_score_order() {
    let db = setup_test_db().await;
    let state = test_state(db);
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, author_id, author_name, created_at)
         VALUES
            ('hot', 52.03, 21.0, 'Hot', '', FALSE, 'a', 'A', NOW()),
            ('warm', 52.02, 21.0, 'Warm', '', FALSE, 'b', 'B', NOW()),
            ('near', 52.001, 21.0, 'Near', '', FALSE, 'c', 'C', NOW()),
            ('cold', 52.04, 21.0, 'Cold', '', FALSE, 'd', 'D', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO replies (id, spot_id, author_id, author_name, body, created_at)
         VALUES
            ('r1', 'hot', 'x', 'X', 'One', NOW()),
            ('r2', 'hot', 'y', 'Y', 'Two', NOW()),
            ('r3', 'warm', 'x', 'X', 'Three', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();
    sqlx::query("INSERT INTO likes (spot_id, user_id, created_at) VALUES ('near', 'x', NOW())")
        .execute(&state.db)
        .await
        .unwrap();

    let first = rising_page(&state, None).await;
    assert_eq!(ids(&first), ["hot", "warm"]);
    let second = rising_page(&state, first.last()).await;
    assert_eq!(ids(&second), ["near", "cold"]);
    let third = rising_page(&state, second.last()).await;
    assert!(third.is_empty(), "{:?}", ids(&third));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn the_author_can_open_their_own_expired_spot() {
    let db = setup_test_db().await;
    let state = test_state(db);
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, author_id, author_name,
             created_at, expires_at)
         VALUES ('expired', 52.0, 21.0, 'Old', '', FALSE, 'author', 'Author',
                 NOW() - INTERVAL '2 days', NOW() - INTERVAL '1 day')",
    )
    .execute(&state.db)
    .await
    .unwrap();

    let own = get_spot(
        State(state.clone()),
        Extension(UserId("author".into())),
        Path("expired".into()),
    )
    .await
    .expect("the author should see their expired spot")
    .0;
    assert_eq!(own.id, "expired");
    let own_replies = list_replies(
        State(state.clone()),
        Extension(UserId("author".into())),
        Path("expired".into()),
        Query(ReplyQuery {
            limit: None,
            cursor_after: None,
            cursor_id: None,
        }),
    )
    .await;
    assert!(
        own_replies.is_ok(),
        "the author can read replies on their expired spot"
    );

    let other = get_spot(
        State(state.clone()),
        Extension(UserId("viewer".into())),
        Path("expired".into()),
    )
    .await;
    assert!(matches!(other, Err(ApiError::NotFound(_))));
    let other_replies = list_replies(
        State(state),
        Extension(UserId("viewer".into())),
        Path("expired".into()),
        Query(ReplyQuery {
            limit: None,
            cursor_after: None,
            cursor_id: None,
        }),
    )
    .await;
    assert!(matches!(other_replies, Err(ApiError::NotFound(_))));
}

async fn seed_same_time_spots(db: &PgPool) -> DateTime<Utc> {
    let created_at = Utc::now() - ChronoDuration::minutes(5);
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, author_id, author_name, created_at)
         VALUES
            ('tie-b', 52.0, 21.0, 'B', '', FALSE, 'author', 'Author', $1),
            ('tie-a', 52.0, 21.0, 'A', '', FALSE, 'author', 'Author', $1)",
    )
    .bind(created_at)
    .execute(db)
    .await
    .unwrap();
    created_at
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn time_cursors_with_an_id_keep_spots_that_share_a_timestamp() {
    let db = setup_test_db().await;
    let state = test_state(db);
    let created_at = seed_same_time_spots(&state.db).await;

    let mut first = spot_query();
    first.limit = Some(1);
    let feed_first = list_spots(
        State(state.clone()),
        Extension(UserId("viewer".into())),
        Query(first),
    )
    .await
    .unwrap()
    .0;
    assert_eq!(ids(&feed_first), ["tie-a"]);

    let mut next = spot_query();
    next.limit = Some(1);
    next.cursor_before = Some(created_at.to_rfc3339());
    next.cursor_id = Some("tie-a".into());
    let feed_next = list_spots(
        State(state.clone()),
        Extension(UserId("viewer".into())),
        Query(next),
    )
    .await
    .unwrap()
    .0;
    assert_eq!(ids(&feed_next), ["tie-b"]);

    let mut profile_first = spot_query();
    profile_first.limit = Some(1);
    let profile_first = list_user_spots(
        State(state.clone()),
        Extension(UserId("viewer".into())),
        Path("author".into()),
        Query(profile_first),
    )
    .await
    .unwrap()
    .0;
    assert_eq!(ids(&profile_first), ["tie-a"]);

    let mut profile_next = spot_query();
    profile_next.limit = Some(1);
    profile_next.cursor_before = Some(created_at.to_rfc3339());
    profile_next.cursor_id = Some("tie-a".into());
    let profile_next = list_user_spots(
        State(state),
        Extension(UserId("viewer".into())),
        Path("author".into()),
        Query(profile_next),
    )
    .await
    .unwrap()
    .0;
    assert_eq!(ids(&profile_next), ["tie-b"]);
}

const NEARBY_LAT: f64 = 51.11;
const NEARBY_LNG: f64 = 17.03;

fn nearby_query(limit: i64, after: Option<(&Spot, f64)>) -> SpotQuery {
    let mut query = spot_query();
    query.lat = Some(NEARBY_LAT);
    query.lng = Some(NEARBY_LNG);
    query.limit = Some(limit);
    if let Some((spot, distance)) = after {
        query.cursor_before = Some(spot.created_at.to_rfc3339());
        query.cursor_distance = Some(distance);
        query.cursor_id = Some(spot.id.clone());
    }
    query
}

async fn nearby_page(state: &AppState, query: SpotQuery) -> Vec<Spot> {
    list_spots(
        State(state.clone()),
        Extension(UserId("viewer".into())),
        Query(query),
    )
    .await
    .expect("Nearby feed page should load")
    .0
}

fn raw_degree_distance(spot: &Spot) -> f64 {
    (spot.latitude - NEARBY_LAT).powi(2) + (spot.longitude - NEARBY_LNG).powi(2)
}

async fn seed_nearby_spots(db: &PgPool) {
    // At 51.11 N, 0.03 degrees east is about 2.1 km and 0.025 degrees north is
    // about 2.8 km, so the east spot is closer even though its raw degree
    // delta is larger.
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, author_id,
             author_name, created_at)
         VALUES
            ('east', 51.11, 17.06, 'East', '', FALSE, 'author-a', 'A', '2026-07-15T12:00:00Z'),
            ('north', 51.135, 17.03, 'North', '', FALSE, 'author-b', 'B', '2026-07-15T12:00:00Z'),
            ('same-a', 51.15, 17.03, 'Same A', '', FALSE, 'author-c', 'C', '2026-07-15T12:00:00Z'),
            ('same-b', 51.15, 17.03, 'Same B', '', FALSE, 'author-d', 'D', '2026-07-15T12:00:00Z'),
            ('same-c', 51.15, 17.03, 'Same C', '', FALSE, 'author-e', 'E', '2026-07-15T11:00:00Z'),
            ('far', 51.11, 17.20, 'Far', '', FALSE, 'author-f', 'F', '2026-07-15T12:00:00Z')",
    )
    .execute(db)
    .await
    .expect("Could not seed nearby spots");
}

const EXPECTED: [&str; 6] = ["east", "north", "same-a", "same-b", "same-c", "far"];

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn nearby_feed_orders_by_true_distance_at_the_viewer_latitude() {
    let db = setup_test_db().await;
    seed_nearby_spots(&db).await;
    let state = test_state(db);

    let feed = nearby_page(&state, nearby_query(10, None)).await;

    assert_eq!(ids(&feed), EXPECTED);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn nearby_pages_neither_skip_nor_repeat_spots_with_any_client_distance() {
    let db = setup_test_db().await;
    seed_nearby_spots(&db).await;
    let state = test_state(db);

    // Old clients send the unscaled degree distance, and floating point may
    // differ between the client and PostgreSQL. The server recomputes it.
    let client_distances: [fn(&Spot) -> f64; 2] = [raw_degree_distance, |_| 0.0];
    for client_distance in client_distances {
        let mut seen = Vec::new();
        let mut after: Option<Spot> = None;
        loop {
            let query = nearby_query(1, after.as_ref().map(|spot| (spot, client_distance(spot))));
            let page = nearby_page(&state, query).await;
            let Some(spot) = page.into_iter().next() else {
                break;
            };
            seen.push(spot.id.clone());
            assert!(
                seen.len() <= EXPECTED.len(),
                "pagination repeated spots: {seen:?}"
            );
            after = Some(spot);
        }
        assert_eq!(seen, EXPECTED);
    }
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_cursor_for_a_vanished_spot_falls_back_to_the_client_distance() {
    let db = setup_test_db().await;
    seed_nearby_spots(&db).await;
    let state = test_state(db);
    let first = nearby_page(&state, nearby_query(2, None)).await;
    let north = first.last().expect("first page should have spots").clone();
    sqlx::query("DELETE FROM spots WHERE id = 'north'")
        .execute(&state.db)
        .await
        .unwrap();
    let scaled = (north.latitude - NEARBY_LAT).powi(2)
        + ((north.longitude - NEARBY_LNG) * NEARBY_LAT.to_radians().cos()).powi(2);

    let next = nearby_page(&state, nearby_query(10, Some((&north, scaled)))).await;
    assert_eq!(ids(&next), ["same-a", "same-b", "same-c", "far"]);

    let stale = nearby_page(
        &state,
        nearby_query(10, Some((&north, raw_degree_distance(&north)))),
    )
    .await;
    assert!(stale.iter().all(|spot| spot.id != "east"));
}
