use super::*;
use crate::routes::spot_nearby::*;

const VIEWER: (f64, f64) = (51.1, 17.03);

#[test]
fn the_tight_box_holds_the_page_and_stays_inside_the_asked_area() {
    let area = |radius_km| NearbyArea {
        lat: VIEWER.0,
        lng: VIEWER.1,
        radius_km,
    };
    let scale = VIEWER.0.to_radians().cos();
    // A page that ends 0.03 degrees away, in the feed's squared measure.
    let (lat_delta, lng_delta) = tight_deltas(&area(55.0), 0.03 * 0.03);
    assert!((0.03..0.0301).contains(&lat_delta));
    // East to west a degree is shorter, so the box is wider that way.
    assert!((0.03 / scale..0.0301 / scale).contains(&lng_delta));
    // Never past the area that was asked for.
    let (lat_delta, lng_delta) = tight_deltas(&area(1.0), 0.03 * 0.03);
    assert!(lat_delta < 0.0091 && lng_delta < 0.0145);
}

async fn seed(db: &PgPool, places: &[(String, f64, f64)]) {
    let ids: Vec<String> = places.iter().map(|place| place.0.clone()).collect();
    let lats: Vec<f64> = places.iter().map(|place| place.1).collect();
    let lngs: Vec<f64> = places.iter().map(|place| place.2).collect();
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, author_id, author_name, created_at)
         SELECT id, lat, lng, 'Post', '', FALSE, 'author', 'Author', NOW()
         FROM UNNEST($1::text[], $2::float8[], $3::float8[]) AS place(id, lat, lng)",
    )
    .bind(ids)
    .bind(lats)
    .bind(lngs)
    .execute(db)
    .await
    .unwrap();
}

// The feed's order, worked out here from the places alone.
fn nearest_first(places: &[(String, f64, f64)]) -> Vec<String> {
    let scale = VIEWER.0.to_radians().cos();
    let mut measured: Vec<(f64, &str)> = places
        .iter()
        .map(|(id, lat, lng)| {
            let distance = (lat - VIEWER.0).powi(2) + ((lng - VIEWER.1) * scale).powi(2);
            (distance, id.as_str())
        })
        .collect();
    measured.sort_by(|a, b| a.0.total_cmp(&b.0).then(a.1.cmp(b.1)));
    measured.into_iter().map(|(_, id)| id.to_owned()).collect()
}

async fn page(state: &AppState, limit: i64, after: Option<&Spot>) -> Vec<Spot> {
    let scale = VIEWER.0.to_radians().cos();
    let query = SpotQuery {
        lat: Some(VIEWER.0),
        lng: Some(VIEWER.1),
        id: None,
        following_only: None,
        hide_official: None,
        saved_only: None,
        topic: None,
        meetup_only: None,
        cursor_before: after.map(|spot| spot.created_at.to_rfc3339()),
        cursor_distance: after.map(|spot| {
            (spot.latitude - VIEWER.0).powi(2) + ((spot.longitude - VIEWER.1) * scale).powi(2)
        }),
        cursor_id: after.map(|spot| spot.id.clone()),
        sort: None,
        min_distance_km: None,
        radius_km: None,
        limit: Some(limit),
    };
    list_spots(
        State(state.clone()),
        Extension(UserId("viewer".into())),
        Query(query),
    )
    .await
    .unwrap()
    .0
}

fn ids(spots: &[Spot]) -> Vec<String> {
    spots.iter().map(|spot| spot.id.clone()).collect()
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn the_first_nearby_page_matches_the_true_distance_order_and_the_next_page_follows() {
    let state = test_state(setup_test_db().await);
    // Scattered up to about 0.2 degrees each way, wider east to west, where
    // raw degrees and true distance disagree the most.
    let mut seed_value: u64 = 7;
    let mut next = || {
        seed_value = seed_value
            .wrapping_mul(6364136223846793005)
            .wrapping_add(1442695040888963407);
        ((seed_value >> 33) as f64 / (1u64 << 31) as f64) - 0.5
    };
    let places: Vec<(String, f64, f64)> = (0..300)
        .map(|index| {
            (
                format!("post-{index:03}"),
                VIEWER.0 + next() * 0.2,
                VIEWER.1 + next() * 0.4,
            )
        })
        .collect();
    seed(&state.db, &places).await;
    let expected = nearest_first(&places);

    let first = page(&state, 20, None).await;
    assert_eq!(ids(&first), expected[..20]);
    let second = page(&state, 20, first.last()).await;
    assert_eq!(ids(&second), expected[20..40]);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn posts_the_index_reads_last_still_come_first_by_true_distance() {
    let state = test_state(setup_test_db().await);
    // Many posts straight north at almost one distance, and closer ones far
    // to the east: by raw degrees the east ones come last, by true distance
    // they come first, and the index's page of nearest posts has none of them.
    let mut places: Vec<(String, f64, f64)> = (0..100)
        .map(|index| {
            (
                format!("north-{index:03}"),
                VIEWER.0 + 0.1 + index as f64 * 1e-6,
                VIEWER.1,
            )
        })
        .collect();
    places.extend((0..5).map(|index| {
        (
            format!("east-{index}"),
            VIEWER.0,
            VIEWER.1 + 0.12 + index as f64 * 1e-3,
        )
    }));
    seed(&state.db, &places).await;
    let expected = nearest_first(&places);
    assert!(expected[0].starts_with("east-"));

    let first = page(&state, 20, None).await;
    assert_eq!(ids(&first), expected[..20]);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn posts_stacked_on_one_point_tie_the_same_way_on_both_pages() {
    let state = test_state(setup_test_db().await);
    // A campus building: many posts on the very same coordinates, more than a
    // page, and a few scattered ones closer and farther.
    let mut places: Vec<(String, f64, f64)> = (0..50)
        .map(|index| (format!("hall-{index:02}"), VIEWER.0 + 0.01, VIEWER.1 + 0.01))
        .collect();
    places.push(("close".into(), VIEWER.0 + 0.001, VIEWER.1));
    places.push(("far".into(), VIEWER.0 + 0.2, VIEWER.1 - 0.3));
    seed(&state.db, &places).await;
    let expected = nearest_first(&places);

    let first = page(&state, 20, None).await;
    assert_eq!(ids(&first), expected[..20]);
    let second = page(&state, 20, first.last()).await;
    assert_eq!(ids(&second), expected[20..40]);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn an_area_with_less_than_a_page_is_answered_whole() {
    let state = test_state(setup_test_db().await);
    let places: Vec<(String, f64, f64)> = (0..7)
        .map(|index| {
            (
                format!("post-{index}"),
                VIEWER.0 + index as f64 * 0.01,
                VIEWER.1,
            )
        })
        .collect();
    seed(&state.db, &places).await;
    assert_eq!(ids(&page(&state, 20, None).await), nearest_first(&places));
}
