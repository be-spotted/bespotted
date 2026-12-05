use super::*;

const VIEWER: &str = "event-order-viewer";
const AT: (f64, f64) = (51.1, 17.0);

fn events_page(after: Option<&Spot>) -> SpotQuery {
    SpotQuery {
        lat: Some(AT.0),
        lng: Some(AT.1),
        id: None,
        following_only: None,
        hide_official: None,
        saved_only: None,
        topic: None,
        meetup_only: Some(true),
        cursor_before: after.map(|spot| spot.created_at.to_rfc3339()),
        cursor_distance: after
            .map(|spot| (spot.latitude - AT.0).powi(2) + (spot.longitude - AT.1).powi(2)),
        cursor_id: after.map(|spot| spot.id.clone()),
        sort: None,
        min_distance_km: None,
        radius_km: None,
        limit: Some(2),
    }
}

async fn page(state: &AppState, after: Option<&Spot>) -> Vec<Spot> {
    list_spots(
        State(state.clone()),
        Extension(UserId(VIEWER.into())),
        Query(events_page(after)),
    )
    .await
    .unwrap()
    .0
}

fn ids(spots: &[Spot]) -> Vec<&str> {
    spots.iter().map(|spot| spot.id.as_str()).collect()
}

// `starts_in` and `expires_in` are minutes from now; the first spot is the
// nearest, so a distance order would put it first.
async fn seed(db: &PgPool, id: &str, km_away: f64, starts_in: Option<i64>, expires_in: i64) {
    sqlx::query(
        "INSERT INTO spots (id, latitude, longitude, caption, topics, is_meetup, meetup_at,
                            meetup_starts_at, author_id, author_name, created_at, expires_at)
         VALUES ($1, $2, $3, 'Event', '', TRUE, $4,
                 NOW() + make_interval(mins => $5), 'author', 'A',
                 NOW() - INTERVAL '1 day', NOW() + make_interval(mins => $6))",
    )
    .bind(id)
    .bind(AT.0 + km_away / 111.0)
    .bind(AT.1)
    .bind(starts_in.is_none().then_some("w sobotę"))
    .bind(starts_in.map(|minutes| minutes as i32))
    .bind(expires_in as i32)
    .execute(db)
    .await
    .unwrap();
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn events_feed_pages_soonest_first_then_running_ones() {
    let db = setup_test_db().await;
    let state = test_state(db);
    seed(
        &state.db,
        "in-a-week",
        0.1,
        Some(7 * 24 * 60),
        7 * 24 * 60 + 360,
    )
    .await;
    seed(&state.db, "market", 0.2, Some(-3 * 24 * 60), 40 * 24 * 60).await;
    seed(&state.db, "no-time", 0.3, None, 24 * 60).await;
    seed(&state.db, "tonight", 5.0, Some(120), 480).await;
    seed(&state.db, "running", 9.0, Some(-60), 300).await;
    seed(&state.db, "tomorrow", 20.0, Some(24 * 60), 24 * 60 + 360).await;
    sqlx::query(
        "INSERT INTO spots (id, latitude, longitude, caption, topics, is_meetup, author_id,
                            author_name, created_at)
         VALUES ('post', $1, $2, 'Post', '', FALSE, 'author', 'A', NOW())",
    )
    .bind(AT.0)
    .bind(AT.1)
    .execute(&state.db)
    .await
    .unwrap();

    let first = page(&state, None).await;
    assert_eq!(ids(&first), ["tonight", "tomorrow"]);
    let second = page(&state, first.last()).await;
    assert_eq!(ids(&second), ["in-a-week", "running"]);
    let third = page(&state, second.last()).await;
    assert_eq!(ids(&third), ["market", "no-time"]);
    let fourth = page(&state, third.last()).await;
    assert!(fourth.is_empty(), "{:?}", ids(&fourth));
}
