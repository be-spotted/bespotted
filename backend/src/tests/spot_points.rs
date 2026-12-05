use super::*;
use axum::body::to_bytes;

const CENTER: (f64, f64) = (51.1, 17.05);
const RADIUS_KM: f64 = 3.0;
const VIEWER: &str = "viewer";

#[derive(Clone, Copy, Default)]
struct Filters {
    following_only: bool,
    hide_official: bool,
    meetup_only: bool,
    topic: Option<&'static str>,
}

fn points_query(bounds: [f64; 4], filters: Filters) -> SpotPointsQuery {
    let [west, south, east, north] = bounds;
    SpotPointsQuery {
        west: Some(west),
        south: Some(south),
        east: Some(east),
        north: Some(north),
        following_only: Some(filters.following_only),
        hide_official: Some(filters.hide_official),
        meetup_only: Some(filters.meetup_only),
        topic: filters.topic.map(str::to_owned),
    }
}

// The list's own box for the center and radius, so both routes look at the
// same area.
fn list_box() -> [f64; 4] {
    let (lat, lng) = CENTER;
    let (lat_delta, lng_delta) = geo_deltas(lat, RADIUS_KM);
    [
        lng - lng_delta,
        lat - lat_delta,
        lng + lng_delta,
        lat + lat_delta,
    ]
}

fn list_query(filters: Filters) -> Query<SpotQuery> {
    Query(SpotQuery {
        lat: Some(CENTER.0),
        lng: Some(CENTER.1),
        id: None,
        following_only: Some(filters.following_only),
        hide_official: Some(filters.hide_official),
        saved_only: None,
        topic: filters.topic.map(str::to_owned),
        meetup_only: Some(filters.meetup_only),
        cursor_before: None,
        cursor_distance: None,
        cursor_id: None,
        sort: None,
        min_distance_km: None,
        radius_km: Some(RADIUS_KM),
        limit: Some(100),
    })
}

async fn point_ids(state: &AppState, viewer: &str, filters: Filters) -> Vec<String> {
    let points = load_spot_points(state, viewer, points_query(list_box(), filters))
        .await
        .unwrap();
    assert!(!points.truncated);
    let mut ids: Vec<String> = points.points.into_iter().map(|point| point.id).collect();
    ids.sort();
    ids
}

async fn list_ids(state: &AppState, viewer: Option<&str>, filters: Filters) -> Vec<String> {
    let spots = match viewer {
        Some(viewer) => {
            list_spots(
                State(state.clone()),
                Extension(UserId(viewer.to_owned())),
                list_query(filters),
            )
            .await
            .unwrap()
            .0
        }
        None => {
            list_public_spots(State(state.clone()), list_query(filters))
                .await
                .unwrap()
                .0
        }
    };
    let mut ids: Vec<String> = spots.into_iter().map(|spot| spot.id).collect();
    ids.sort();
    ids
}

async fn public_point_ids(state: &AppState, filters: Filters) -> Vec<String> {
    let response = list_public_spot_points(
        State(state.clone()),
        Query(points_query(list_box(), filters)),
    )
    .await
    .unwrap();
    let body = to_bytes(response.into_body(), 1 << 20).await.unwrap();
    let points: SpotPoints = serde_json::from_slice(&body).unwrap();
    let mut ids: Vec<String> = points.points.into_iter().map(|point| point.id).collect();
    ids.sort();
    ids
}

#[allow(clippy::too_many_arguments)]
async fn spot(
    db: &PgPool,
    id: &str,
    author: &str,
    offset: (f64, f64),
    visibility: &str,
    anonymous: bool,
    meetup: bool,
    expires_in_hours: i64,
) {
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, meetup_at,
             author_id, author_name, created_at, expires_at, visibility, is_anonymous)
         VALUES ($1, $2, $3, 'Caption text', '', $4, $5, $6, 'Author name', NOW(),
                 NOW() + make_interval(hours => $7::int), $8, $9)",
    )
    .bind(id)
    .bind(CENTER.0 + offset.0)
    .bind(CENTER.1 + offset.1)
    .bind(meetup)
    .bind(meetup.then_some("2099-01-01T18:00:00Z"))
    .bind(author)
    .bind(expires_in_hours as i32)
    .bind(visibility)
    .bind(anonymous)
    .execute(db)
    .await
    .unwrap();
}

async fn seed_visibility_cases(db: &PgPool) {
    for (id, name) in [
        (VIEWER, "Viewer"),
        ("author", "Author"),
        ("blocked", "Blocked"),
        ("blocker", "Blocker"),
        ("restricted", "Restricted"),
        ("shadowed", "Shadowed"),
        ("friend", "Friend"),
        ("stranger", "Stranger"),
        ("team", "Team"),
    ] {
        seed_user_profile(db, id, name).await;
    }
    let near = (0.001, 0.001);
    for (id, author, visibility, anonymous, meetup) in [
        ("plain", "author", "public", false, false),
        ("meetup", "author", "public", false, true),
        ("blocked-post", "blocked", "public", false, false),
        ("blocked-anonymous", "blocked", "public", true, false),
        ("blocker-post", "blocker", "public", false, false),
        ("restricted-post", "restricted", "public", false, false),
        ("shadowed-post", "shadowed", "public", false, false),
        ("friend-followers", "friend", "followers", false, false),
        ("friend-public", "friend", "public", false, true),
        ("stranger-followers", "stranger", "followers", false, false),
        ("hidden-post", "author", "public", false, false),
        ("team-post", "team", "public", false, false),
        ("team-anonymous", "team", "public", true, false),
        ("own-followers", VIEWER, "followers", false, false),
    ] {
        spot(db, id, author, near, visibility, anonymous, meetup, 24).await;
    }
    spot(
        db,
        "expired-post",
        "author",
        near,
        "public",
        false,
        false,
        -1,
    )
    .await;
    spot(
        db,
        "far-post",
        "author",
        (0.5, 0.5),
        "public",
        false,
        false,
        24,
    )
    .await;
    sqlx::raw_sql(
        "INSERT INTO blocks VALUES ('viewer', 'blocked', NOW());
         INSERT INTO blocks VALUES ('blocker', 'viewer', NOW());
         INSERT INTO follows VALUES ('viewer', 'friend', NOW());
         INSERT INTO follows VALUES ('viewer', 'author', NOW());
         INSERT INTO spot_topics VALUES ('meetup', 'kawa');
         INSERT INTO spot_topics VALUES ('friend-public', 'kawa');
         INSERT INTO spot_topics VALUES ('blocked-post', 'kawa');
         UPDATE spots SET moderation_hidden_at = NOW(), moderation_hidden_by_action_id = 'action'
          WHERE id = 'hidden-post';
         CREATE OR REPLACE VIEW bespotted_restricted_accounts AS SELECT 'restricted'::text AS user_id;
         CREATE OR REPLACE VIEW bespotted_shadowed_accounts AS SELECT 'shadowed'::text AS user_id;",
    )
    .execute(db)
    .await
    .unwrap();
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn points_show_exactly_the_posts_the_list_shows() {
    let db = setup_test_db().await;
    seed_visibility_cases(&db).await;
    let state = test_state(db);
    // Safety: ignored database tests run with --test-threads=1.
    unsafe { env::set_var(OFFICIAL_PUBLISHER_USER_IDS_ENV, "team") };
    let filter_cases = [
        Filters::default(),
        Filters {
            following_only: true,
            ..Filters::default()
        },
        Filters {
            meetup_only: true,
            ..Filters::default()
        },
        Filters {
            topic: Some("#Kawa"),
            ..Filters::default()
        },
        Filters {
            hide_official: true,
            ..Filters::default()
        },
    ];
    let mut checked = Vec::new();
    for filters in filter_cases {
        for viewer in [VIEWER, "author", "shadowed", "blocked", "friend", "admin"] {
            let points = point_ids(&state, viewer, filters).await;
            assert_eq!(
                points,
                list_ids(&state, Some(viewer), filters).await,
                "{viewer}"
            );
            checked.push((viewer, points));
        }
        let public = public_point_ids(&state, filters).await;
        assert_eq!(public, list_ids(&state, None, filters).await, "public");
    }
    unsafe { env::remove_var(OFFICIAL_PUBLISHER_USER_IDS_ENV) };

    // The cases really differ, so the comparison above proves something.
    let viewer_all = &checked[0].1;
    assert_eq!(
        viewer_all,
        &[
            "blocked-anonymous",
            "friend-followers",
            "friend-public",
            "meetup",
            "own-followers",
            "plain",
            "team-anonymous",
            "team-post",
        ]
    );
    let shadowed_all = &checked[2].1;
    assert!(shadowed_all.contains(&"shadowed-post".to_string()));
    let admin_all = &checked[5].1;
    assert!(admin_all.contains(&"shadowed-post".to_string()));
    assert!(!admin_all.contains(&"restricted-post".to_string()));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn anonymous_points_never_carry_their_author() {
    let db = setup_test_db().await;
    seed_visibility_cases(&db).await;
    sqlx::query(
        "UPDATE user_profiles SET avatar_url = '/uploads/avatar.jpg' WHERE user_id = 'blocked'",
    )
    .execute(&db)
    .await
    .unwrap();
    let state = test_state(db);
    let points = load_spot_points(&state, VIEWER, points_query(list_box(), Filters::default()))
        .await
        .unwrap();
    let anonymous = points
        .points
        .iter()
        .find(|point| point.id == "blocked-anonymous")
        .unwrap();
    assert!(anonymous.is_anonymous);
    assert_eq!(anonymous.initial, None);
    assert_eq!(anonymous.picture, None);
    let json = serde_json::to_string(&points).unwrap();
    for leak in [
        "\"blocked\"",
        "Blocked",
        "Author name",
        "Caption text",
        "avatar.jpg",
    ] {
        assert!(!json.contains(leak), "{leak} in {json}");
    }
    let named = points
        .points
        .iter()
        .find(|point| point.id == "plain")
        .unwrap();
    assert_eq!(named.initial.as_deref(), Some("A"));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn points_reject_bad_boxes_and_large_areas() {
    let db = setup_test_db().await;
    let state = test_state(db);
    let (lat, lng) = CENTER;
    let bad = [
        [f64::NAN, lat, lng, lat + 0.1],
        [lng, lat + 0.1, lng + 0.1, lat],
        [lng + 0.1, lat, lng, lat + 0.1],
        [lng, -91.0, lng + 0.1, lat],
        [-181.0, lat, lng, lat + 0.1],
        [lng, lat, lng, lat],
        // About 111 km tall.
        [lng, lat, lng + 0.1, lat + 1.0],
        // About 140 km wide at this latitude.
        [lng, lat, lng + 2.0, lat + 0.1],
    ];
    for bounds in bad {
        let result =
            load_spot_points(&state, VIEWER, points_query(bounds, Filters::default())).await;
        assert!(matches!(result, Err(ApiError::BadRequest(_))), "{bounds:?}");
    }
    let missing = SpotPointsQuery {
        west: None,
        ..points_query(list_box(), Filters::default())
    };
    assert!(matches!(
        load_spot_points(&state, VIEWER, missing).await,
        Err(ApiError::BadRequest(_))
    ));
    // A city view at the min zoom on a 21:9 screen: 30 km by 72 km.
    let (lat_delta, _) = geo_deltas(lat, 15.0);
    let (_, lng_delta) = geo_deltas(lat, 36.0);
    let city = [
        lng - lng_delta,
        lat - lat_delta,
        lng + lng_delta,
        lat + lat_delta,
    ];
    assert!(
        load_spot_points(&state, VIEWER, points_query(city, Filters::default()))
            .await
            .is_ok()
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn points_cap_keeps_the_nearest_and_says_so() {
    let db = setup_test_db().await;
    seed_user_profile(&db, "author", "Author").await;
    let count = MAX_SPOT_POINTS + 5;
    for index in 0..count {
        let step = index as f64 * 0.00005;
        spot(
            &db,
            &format!("p{index:04}"),
            "author",
            (step, step),
            "public",
            false,
            false,
            24,
        )
        .await;
    }
    let state = test_state(db);
    let points = load_spot_points(&state, VIEWER, points_query(list_box(), Filters::default()))
        .await
        .unwrap();
    assert!(points.truncated);
    assert_eq!(points.points.len(), MAX_SPOT_POINTS);
    let ids: Vec<&str> = points
        .points
        .iter()
        .map(|point| point.id.as_str())
        .collect();
    let expected: Vec<String> = (0..MAX_SPOT_POINTS)
        .map(|index| format!("p{index:04}"))
        .collect();
    assert_eq!(ids, expected);
    clear_response_cache(&state).await;
    let again = load_spot_points(&state, VIEWER, points_query(list_box(), Filters::default()))
        .await
        .unwrap();
    let again_ids: Vec<&str> = again.points.iter().map(|point| point.id.as_str()).collect();
    assert_eq!(again_ids, ids);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn public_points_cache_briefly_and_signed_in_points_stay_private() {
    let db = setup_test_db().await;
    seed_user_profile(&db, "author", "Author").await;
    spot(
        &db,
        "plain",
        "author",
        (0.0, 0.0),
        "public",
        false,
        false,
        24,
    )
    .await;
    let state = test_state(db);
    let public = list_public_spot_points(
        State(state.clone()),
        Query(points_query(list_box(), Filters::default())),
    )
    .await
    .unwrap();
    assert_eq!(
        public.headers()[header::CACHE_CONTROL],
        "public, max-age=10"
    );
    let private = list_spot_points(
        State(state.clone()),
        Extension(UserId(VIEWER.into())),
        Query(points_query(list_box(), Filters::default())),
    )
    .await
    .unwrap();
    assert_eq!(
        private.headers()[header::CACHE_CONTROL],
        "private, no-store"
    );
}
