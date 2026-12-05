use super::*;

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn hubs_count_only_local_candidate_interactions() {
    let db = setup_test_db().await;
    let state = test_state(db);
    sqlx::raw_sql(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup,
             author_id, author_name, created_at)
         VALUES
            ('local', 52.0, 21.0, 'Local', 'park', FALSE, 'author', 'A', NOW()),
            ('remote', 54.0, 18.0, 'Remote', 'park', FALSE, 'author', 'A', NOW());
         INSERT INTO spot_topics (spot_id, topic) VALUES
            ('local', 'park'), ('remote', 'park');
         INSERT INTO likes (spot_id, user_id, created_at) VALUES
            ('local', 'one', NOW()), ('local', 'two', NOW()),
            ('remote', 'three', NOW());",
    )
    .execute(&state.db)
    .await
    .unwrap();

    let hubs = list_hubs(
        State(state),
        Extension(UserId("viewer".into())),
        Query(HubQuery {
            lat: Some(52.0),
            lng: Some(21.0),
            radius_km: Some(20.0),
            limit: Some(10),
        }),
    )
    .await
    .unwrap()
    .0;

    assert_eq!(hubs.len(), 1);
    assert_eq!(hubs[0].posts_count, 1);
    assert_eq!(hubs[0].likes_count, 2);
}

async fn hub_posts(state: &AppState, viewer: &str, lat: f64) -> i64 {
    list_hubs(
        State(state.clone()),
        Extension(UserId(viewer.into())),
        Query(HubQuery {
            lat: Some(lat),
            lng: Some(21.0),
            radius_km: Some(20.0),
            limit: Some(10),
        }),
    )
    .await
    .unwrap()
    .0
    .first()
    .map_or(0, |hub| hub.posts_count)
}

async fn insert_park_spot(state: &AppState, id: &str, visibility: &str) {
    sqlx::query(
        "WITH spot AS (
            INSERT INTO spots
                (id, latitude, longitude, caption, topics, is_meetup,
                 author_id, author_name, created_at, visibility)
            VALUES ($1, 52.0, 21.0, 'Local', 'park', FALSE, 'author', 'A', NOW(), $2)
            RETURNING id
         )
         INSERT INTO spot_topics (spot_id, topic) SELECT id, 'park' FROM spot",
    )
    .bind(id)
    .bind(visibility)
    .execute(&state.db)
    .await
    .unwrap();
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn hubs_are_shared_within_a_cell_and_cleared_by_moderation_not_by_writes() {
    let state = test_state(setup_test_db().await);
    insert_park_spot(&state, "first", "public").await;
    assert_eq!(hub_posts(&state, "one", 52.0).await, 1);

    insert_park_spot(&state, "second", "public").await;
    clear_response_cache(&state).await;
    assert_eq!(hub_posts(&state, "two", 52.001).await, 1);
    assert_eq!(hub_posts(&state, "two", 52.1).await, 2);

    clear_all_response_caches(&state).await;
    assert_eq!(hub_posts(&state, "one", 52.0).await, 2);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn hubs_leave_out_followers_only_spots_even_for_their_author() {
    let state = test_state(setup_test_db().await);
    insert_park_spot(&state, "public-spot", "public").await;
    insert_park_spot(&state, "private-spot", "followers").await;
    assert_eq!(hub_posts(&state, "author", 52.0).await, 1);
}

#[test]
fn hub_subtitle_uses_polish_plural_forms() {
    let cases = [
        (0, "0 wpisów · 0 osób"),
        (1, "1 wpis · 1 osoba"),
        (2, "2 wpisy · 2 osoby"),
        (4, "4 wpisy · 4 osoby"),
        (5, "5 wpisów · 5 osób"),
        (11, "11 wpisów · 11 osób"),
        (12, "12 wpisów · 12 osób"),
        (14, "14 wpisów · 14 osób"),
        (21, "21 wpisów · 21 osób"),
        (22, "22 wpisy · 22 osoby"),
        (24, "24 wpisy · 24 osoby"),
        (25, "25 wpisów · 25 osób"),
        (101, "101 wpisów · 101 osób"),
        (112, "112 wpisów · 112 osób"),
        (132, "132 wpisy · 132 osoby"),
    ];
    for (count, expected) in cases {
        assert_eq!(hub_subtitle(count, count), expected);
    }
    assert_eq!(hub_subtitle(1, 3), "1 wpis · 3 osoby");
    assert_eq!(hub_subtitle(3, 1), "3 wpisy · 1 osoba");
}

// The hub tells how many people post, so an anonymous post must count as its
// own person: counted by author, it would add nothing next to its author's
// signed posts and give the author away.
#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_hub_counts_each_anonymous_post_as_its_own_person() {
    let db = setup_test_db().await;
    let state = test_state(db);
    sqlx::raw_sql(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup,
             author_id, author_name, created_at, is_anonymous)
         VALUES
            ('signed-a', 52.0, 21.0, 'A', 'kawa', FALSE, 'alice', 'Alice', NOW(), FALSE),
            ('signed-b', 52.0, 21.0, 'B', 'kawa', FALSE, 'alice', 'Alice', NOW(), FALSE),
            ('hidden', 52.0, 21.0, 'C', 'kawa', FALSE, 'alice', 'Alice', NOW(), TRUE);
         INSERT INTO spot_topics (spot_id, topic) VALUES
            ('signed-a', 'kawa'), ('signed-b', 'kawa'), ('hidden', 'kawa');",
    )
    .execute(&state.db)
    .await
    .unwrap();

    let hubs = list_hubs(
        State(state),
        Extension(UserId("viewer".into())),
        Query(HubQuery {
            lat: Some(52.0),
            lng: Some(21.0),
            radius_km: Some(20.0),
            limit: Some(10),
        }),
    )
    .await
    .unwrap()
    .0;

    assert_eq!(hubs[0].posts_count, 3);
    assert_eq!(hubs[0].active_people_count, 2);
}
