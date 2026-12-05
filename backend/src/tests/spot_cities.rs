use super::*;
use crate::routes::spot_cities::*;
use axum::body::to_bytes;

const WROCLAW: (f64, f64) = (51.1079, 17.0385);
const KRAKOW: (f64, f64) = (50.0647, 19.9450);
const VIEWER: &str = "viewer";

#[derive(Clone, Copy, Default)]
struct Filters {
    following_only: bool,
    hide_official: bool,
    meetup_only: bool,
    topic: Option<&'static str>,
}

fn cities_query(filters: Filters) -> SpotCitiesQuery {
    SpotCitiesQuery {
        following_only: Some(filters.following_only),
        hide_official: Some(filters.hide_official),
        meetup_only: Some(filters.meetup_only),
        topic: filters.topic.map(str::to_owned),
    }
}

fn list_query(center: (f64, f64), filters: Filters) -> Query<SpotQuery> {
    Query(SpotQuery {
        lat: Some(center.0),
        lng: Some(center.1),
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
        radius_km: Some(60.0),
        limit: Some(100),
    })
}

// The list around a city: ids newest first, as the teaser picks.
async fn list_ids(
    state: &AppState,
    viewer: Option<&str>,
    center: (f64, f64),
    filters: Filters,
) -> Vec<String> {
    let spots = match viewer {
        Some(viewer) => {
            list_spots(
                State(state.clone()),
                Extension(UserId(viewer.to_owned())),
                list_query(center, filters),
            )
            .await
            .unwrap()
            .0
        }
        None => {
            list_public_spots(State(state.clone()), list_query(center, filters))
                .await
                .unwrap()
                .0
        }
    };
    let mut spots: Vec<(DateTime<Utc>, String)> = spots
        .into_iter()
        .map(|spot| (spot.created_at, spot.id))
        .collect();
    spots.sort_by(|a, b| b.cmp(a));
    spots.into_iter().map(|(_, id)| id).collect()
}

async fn public_cities(state: &AppState, filters: Filters) -> SpotCities {
    let response = list_public_spot_cities(State(state.clone()), Query(cities_query(filters)))
        .await
        .unwrap();
    let body = to_bytes(response.into_body(), 1 << 20).await.unwrap();
    serde_json::from_slice(&body).unwrap()
}

fn city<'a>(cities: &'a SpotCities, name: &str) -> Option<&'a SpotCity> {
    cities.cities.iter().find(|city| city.name == name)
}

// Count and teaser of a city against the list around it.
fn assert_matches_list(cities: &SpotCities, name: &str, list: &[String], label: &str) {
    match city(cities, name) {
        None => assert!(list.is_empty(), "{label} {name}: {list:?}"),
        Some(found) => {
            assert_eq!(found.count as usize, list.len(), "{label} {name}");
            assert_eq!(
                found.newest.as_ref().map(|teaser| teaser.id.as_str()),
                list.first().map(String::as_str),
                "{label} {name}"
            );
        }
    }
}

struct Seed<'a> {
    id: &'a str,
    author: &'a str,
    at: (f64, f64),
    visibility: &'a str,
    anonymous: bool,
    meetup_in_days: Option<i64>,
    minutes_ago: i64,
}

async fn spot(db: &PgPool, seed: Seed<'_>) {
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, meetup_starts_at,
             author_id, author_name, created_at, expires_at, visibility, is_anonymous)
         VALUES ($1, $2, $3, E'\\n  First line of the post\\nSecond line', '', $4,
                 CASE WHEN $5::int IS NULL THEN NULL
                      ELSE date_trunc('day', NOW() AT TIME ZONE 'Europe/Warsaw')
                           AT TIME ZONE 'Europe/Warsaw' + make_interval(days => $5::int, hours => 12) END,
                 $6, 'Author name', NOW() - make_interval(mins => $7::int),
                 NOW() + interval '30 days', $8, $9)",
    )
    .bind(seed.id)
    .bind(seed.at.0)
    .bind(seed.at.1)
    .bind(seed.meetup_in_days.is_some())
    .bind(seed.meetup_in_days.map(|days| days as i32))
    .bind(seed.author)
    .bind(seed.minutes_ago as i32)
    .bind(seed.visibility)
    .bind(seed.anonymous)
    .execute(db)
    .await
    .unwrap();
}

fn near(center: (f64, f64)) -> (f64, f64) {
    (center.0 + 0.01, center.1 + 0.01)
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
    let cases: [(&str, &str, &str, bool, Option<i64>); 15] = [
        ("plain", "author", "public", false, None),
        ("meetup", "author", "public", false, Some(0)),
        ("blocked-post", "blocked", "public", false, None),
        ("blocked-anonymous", "blocked", "public", true, None),
        ("blocker-post", "blocker", "public", false, None),
        ("restricted-post", "restricted", "public", false, None),
        ("shadowed-post", "shadowed", "public", false, None),
        ("friend-followers", "friend", "followers", false, None),
        ("friend-public", "friend", "public", false, Some(3)),
        ("stranger-followers", "stranger", "followers", false, None),
        ("hidden-post", "author", "public", false, None),
        ("team-post", "team", "public", false, None),
        ("team-anonymous", "team", "public", true, None),
        ("own-followers", VIEWER, "followers", false, None),
        ("later-event", "author", "public", false, Some(9)),
    ];
    // Each case once per city, newest last, so the newest one differs by
    // viewer and filter.
    for (index, (id, author, visibility, anonymous, meetup)) in cases.into_iter().enumerate() {
        for (prefix, center) in [("wro", WROCLAW), ("kra", KRAKOW)] {
            spot(
                db,
                Seed {
                    id: &format!("{prefix}-{id}"),
                    author,
                    at: near(center),
                    visibility,
                    anonymous,
                    meetup_in_days: meetup,
                    minutes_ago: 100 - index as i64,
                },
            )
            .await;
        }
    }
    sqlx::raw_sql(
        "INSERT INTO blocks VALUES ('viewer', 'blocked', NOW());
         INSERT INTO blocks VALUES ('blocker', 'viewer', NOW());
         INSERT INTO follows VALUES ('viewer', 'friend', NOW());
         INSERT INTO follows VALUES ('viewer', 'author', NOW());
         INSERT INTO spot_topics VALUES ('wro-meetup', 'kawa'), ('kra-friend-public', 'kawa'),
            ('wro-blocked-post', 'kawa');
         UPDATE spots SET moderation_hidden_at = NOW(), moderation_hidden_by_action_id = 'action'
          WHERE id LIKE '%hidden-post';
         UPDATE spots SET expires_at = NOW() - interval '1 hour' WHERE id = 'kra-plain';
         CREATE OR REPLACE VIEW bespotted_restricted_accounts AS SELECT 'restricted'::text AS user_id;
         CREATE OR REPLACE VIEW bespotted_shadowed_accounts AS SELECT 'shadowed'::text AS user_id;",
    )
    .execute(db)
    .await
    .unwrap();
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn city_counts_and_teasers_match_the_list_for_every_viewer_and_filter() {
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
            let cities = load_spot_cities(&state, viewer, cities_query(filters))
                .await
                .unwrap();
            for (name, center) in [("Wrocław", WROCLAW), ("Kraków", KRAKOW)] {
                let list = list_ids(&state, Some(viewer), center, filters).await;
                assert_matches_list(&cities, name, &list, viewer);
            }
            assert!(cities.cities.iter().all(|city| city.count > 0));
            checked.push(cities);
        }
        let public = public_cities(&state, filters).await;
        for (name, center) in [("Wrocław", WROCLAW), ("Kraków", KRAKOW)] {
            let list = list_ids(&state, None, center, filters).await;
            assert_matches_list(&public, name, &list, "public");
        }
    }
    unsafe { env::remove_var(OFFICIAL_PUBLISHER_USER_IDS_ENV) };

    // The cases really differ, so the comparison above proves something.
    let viewer_all = &checked[0];
    let wroclaw = city(viewer_all, "Wrocław").unwrap();
    assert_eq!(wroclaw.count, 9);
    assert_eq!(wroclaw.newest.as_ref().unwrap().id, "wro-later-event");
    assert_eq!(city(viewer_all, "Kraków").unwrap().count, 8);
    let following = &checked[6];
    assert_eq!(city(following, "Wrocław").unwrap().count, 5);
    let topic_viewer = &checked[18];
    assert_eq!(city(topic_viewer, "Wrocław").unwrap().count, 1);
    assert_eq!(city(topic_viewer, "Kraków").unwrap().count, 1);
    let shadowed_all = &checked[2];
    assert_eq!(city(shadowed_all, "Wrocław").unwrap().count, 10);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn city_events_count_today_and_this_week_by_their_start() {
    let db = setup_test_db().await;
    seed_visibility_cases(&db).await;
    let state = test_state(db);
    let cities = load_spot_cities(&state, VIEWER, SpotCitiesQuery::default())
        .await
        .unwrap();
    let wroclaw = city(&cities, "Wrocław").unwrap();
    assert_eq!((wroclaw.events_today, wroclaw.events_week), (1, 2));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn city_teasers_never_carry_an_author() {
    let db = setup_test_db().await;
    seed_user_profile(&db, "blocked", "Blocked").await;
    seed_user_profile(&db, VIEWER, "Viewer").await;
    spot(
        &db,
        Seed {
            id: "anonymous",
            author: "blocked",
            at: near(WROCLAW),
            visibility: "public",
            anonymous: true,
            meetup_in_days: None,
            minutes_ago: 1,
        },
    )
    .await;
    sqlx::raw_sql("INSERT INTO blocks VALUES ('viewer', 'blocked', NOW());")
        .execute(&db)
        .await
        .unwrap();
    let state = test_state(db);
    let cities = load_spot_cities(&state, VIEWER, SpotCitiesQuery::default())
        .await
        .unwrap();
    let teaser = city(&cities, "Wrocław").unwrap().newest.clone().unwrap();
    assert_eq!(teaser.id, "anonymous");
    assert!(teaser.is_anonymous);
    assert_eq!(teaser.excerpt, "First line of the post");
    let json = serde_json::to_string(&cities).unwrap();
    for leak in ["\"blocked\"", "Blocked", "Author name", "Second line"] {
        assert!(!json.contains(leak), "{leak} in {json}");
    }
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn every_post_in_poland_counts_toward_a_city_and_far_ones_do_not() {
    let db = setup_test_db().await;
    seed_user_profile(&db, "author", "Author").await;
    for (id, at) in [
        // About 134 km from Olsztyn, the nearest listed city.
        ("goldap", (54.3079, 22.3032)),
        ("zakopane", (49.2992, 19.9496)),
        ("katowice", (50.2649, 19.0238)),
        ("ocean", (0.0, 0.0)),
    ] {
        spot(
            &db,
            Seed {
                id,
                author: "author",
                at,
                visibility: "public",
                anonymous: false,
                meetup_in_days: None,
                minutes_ago: 1,
            },
        )
        .await;
    }
    let state = test_state(db);
    let cities = load_spot_cities(&state, VIEWER, SpotCitiesQuery::default())
        .await
        .unwrap();
    let total: i64 = cities.cities.iter().map(|city| city.count).sum();
    assert_eq!(total, 3);
    assert_eq!(cities.reach_km, CITY_REACH_KM);
    assert_eq!(city(&cities, "Katowice").unwrap().count, 1);
    assert_eq!(city(&cities, "Kraków").unwrap().count, 1);
    assert_eq!(city(&cities, "Olsztyn").unwrap().count, 1);
    let katowice = city(&cities, "Katowice").unwrap();
    assert!((katowice.latitude - 50.2649).abs() < 1e-9);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn public_cities_cache_briefly_and_signed_in_cities_stay_private() {
    let db = setup_test_db().await;
    let state = test_state(db);
    let public = list_public_spot_cities(State(state.clone()), Query(SpotCitiesQuery::default()))
        .await
        .unwrap();
    assert_eq!(
        public.headers()[header::CACHE_CONTROL],
        "public, max-age=10"
    );
    let private = list_spot_cities(
        State(state.clone()),
        Extension(UserId(VIEWER.into())),
        Query(SpotCitiesQuery::default()),
    )
    .await
    .unwrap();
    assert_eq!(
        private.headers()[header::CACHE_CONTROL],
        "private, no-store"
    );
}

#[test]
fn teaser_is_the_first_line_cut_short() {
    assert_eq!(teaser_excerpt("\n  Hello there \nmore"), "Hello there");
    assert_eq!(teaser_excerpt(""), "");
    assert_eq!(teaser_excerpt(&"ż".repeat(300)).chars().count(), 120);
}
