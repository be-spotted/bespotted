use super::*;

const VIEWER: &str = "viewer";

async fn follow(db: &PgPool, follower: &str, following: &str, minutes_ago: i64) {
    sqlx::query(
        "INSERT INTO follows (follower_id, following_id, created_at)
         VALUES ($1, $2, NOW() - make_interval(mins => $3::int))",
    )
    .bind(follower)
    .bind(following)
    .bind(minutes_ago as i32)
    .execute(db)
    .await
    .unwrap();
}

async fn post(
    db: &PgPool,
    id: &str,
    author: &str,
    minutes_ago: i64,
    anonymous: bool,
    visibility: &str,
) {
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, author_id,
             author_name, is_anonymous, visibility, created_at)
         VALUES ($1, 52.23, 21.01, 'Wpis', '', FALSE, $2, 'Autor', $3, $4,
                 NOW() - make_interval(mins => $5::int))",
    )
    .bind(id)
    .bind(author)
    .bind(anonymous)
    .bind(visibility)
    .bind(minutes_ago as i32)
    .execute(db)
    .await
    .unwrap();
}

async fn people_state(people: &[&str]) -> AppState {
    let state = test_state(setup_test_db().await);
    seed_user_profile(&state.db, VIEWER, "Viewer").await;
    for person in people {
        seed_user_profile(&state.db, person, &format!("Name {person}")).await;
    }
    state
}

async fn followed_cached(state: &AppState, viewer: &str) -> Vec<(String, bool)> {
    let Json(people) = list_followed_people(
        State(state.clone()),
        Extension(UserId(viewer.into())),
        Query(FollowedPeopleQuery { limit: Some(50) }),
    )
    .await
    .unwrap();
    people
        .into_iter()
        .map(|person| (person.id, person.unseen))
        .collect()
}

async fn followed(state: &AppState, viewer: &str) -> Vec<(String, bool)> {
    clear_response_cache(state).await;
    followed_cached(state, viewer).await
}

fn ids(people: &[(String, bool)]) -> Vec<&str> {
    people.iter().map(|(id, _)| id.as_str()).collect()
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn followed_people_are_ordered_by_their_newest_visible_post() {
    let state = people_state(&["older", "newer", "silent", "followers"]).await;
    for person in ["older", "newer", "silent", "followers"] {
        follow(&state.db, VIEWER, person, 600).await;
    }
    post(&state.db, "older-post", "older", 60, false, "public").await;
    post(&state.db, "newer-old-post", "newer", 120, false, "public").await;
    post(&state.db, "newer-post", "newer", 10, false, "public").await;
    post(
        &state.db,
        "followers-post",
        "followers",
        30,
        false,
        "followers",
    )
    .await;

    let people = followed(&state, VIEWER).await;

    assert_eq!(ids(&people), ["newer", "followers", "older", "silent"]);
    assert_eq!(people[3], ("silent".to_string(), false));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn an_anonymous_post_neither_orders_nor_marks_its_author() {
    let state = people_state(&["masked", "plain"]).await;
    follow(&state.db, VIEWER, "masked", 600).await;
    follow(&state.db, VIEWER, "plain", 600).await;
    sqlx::query(
        "UPDATE follows SET seen_at = NOW() - INTERVAL '30 minutes' WHERE following_id = 'masked'",
    )
    .execute(&state.db)
    .await
    .unwrap();
    post(&state.db, "masked-public", "masked", 120, false, "public").await;
    post(&state.db, "masked-anonymous", "masked", 1, true, "public").await;
    post(&state.db, "plain-post", "plain", 60, false, "public").await;

    let people = followed(&state, VIEWER).await;

    assert_eq!(ids(&people), ["plain", "masked"]);
    assert_eq!(people[1], ("masked".to_string(), false));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn blocked_and_restricted_people_are_left_out() {
    let state = people_state(&["blocker", "blocked", "deleting", "kept"]).await;
    for person in ["blocker", "blocked", "deleting", "kept"] {
        follow(&state.db, VIEWER, person, 600).await;
        post(
            &state.db,
            &format!("{person}-post"),
            person,
            5,
            false,
            "public",
        )
        .await;
    }
    sqlx::query(
        "INSERT INTO blocks (blocker_id, blocked_id, created_at)
         VALUES ('blocker', 'viewer', NOW()), ('viewer', 'blocked', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();
    sqlx::query("INSERT INTO account_deletion_requests (user_id) VALUES ('deleting')")
        .execute(&state.db)
        .await
        .unwrap();

    assert_eq!(ids(&followed(&state, VIEWER).await), ["kept"]);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_restricted_viewer_sees_nobody() {
    let state = people_state(&["kept"]).await;
    follow(&state.db, VIEWER, "kept", 600).await;
    sqlx::query("INSERT INTO account_deletion_requests (user_id) VALUES ('viewer')")
        .execute(&state.db)
        .await
        .unwrap();

    assert!(followed(&state, VIEWER).await.is_empty());
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_shadowed_authors_posts_count_only_for_the_operator() {
    let state = people_state(&["shadowed", "plain"]).await;
    for viewer in [VIEWER, "admin"] {
        follow(&state.db, viewer, "shadowed", 600).await;
        follow(&state.db, viewer, "plain", 600).await;
    }
    post(&state.db, "shadowed-post", "shadowed", 5, false, "public").await;
    post(&state.db, "plain-post", "plain", 60, false, "public").await;
    // Stands in for an active shadowban: only the read rule is under test.
    sqlx::raw_sql(
        "CREATE OR REPLACE VIEW bespotted_shadowed_accounts AS SELECT 'shadowed'::text AS user_id",
    )
    .execute(&state.db)
    .await
    .unwrap();

    let viewer = followed(&state, VIEWER).await;
    assert_eq!(ids(&viewer), ["plain", "shadowed"]);
    assert_eq!(viewer[1], ("shadowed".to_string(), false));
    assert_eq!(ids(&followed(&state, "admin").await), ["shadowed", "plain"]);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn opening_a_profile_marks_its_posts_seen_until_a_newer_one() {
    let state = people_state(&["author", "other"]).await;
    follow(&state.db, VIEWER, "author", 600).await;
    follow(&state.db, VIEWER, "other", 600).await;
    post(&state.db, "old-post", "author", 700, false, "public").await;
    assert_eq!(
        followed(&state, VIEWER).await[0],
        ("author".to_string(), false)
    );

    post(&state.db, "fresh-post", "author", 5, false, "public").await;
    assert_eq!(
        followed(&state, VIEWER).await[0],
        ("author".to_string(), true)
    );

    let _profile = get_user_profile(
        State(state.clone()),
        Extension(UserId(VIEWER.into())),
        Path("author".into()),
    )
    .await
    .unwrap();
    assert_eq!(
        followed_cached(&state, VIEWER).await[0],
        ("author".to_string(), false)
    );

    let opened_by_other: Option<DateTime<Utc>> = sqlx::query_scalar(
        "SELECT seen_at FROM follows WHERE follower_id = 'viewer' AND following_id = 'other'",
    )
    .fetch_one(&state.db)
    .await
    .unwrap();
    assert!(opened_by_other.is_none());

    sqlx::query(
        "UPDATE follows SET seen_at = NOW() - INTERVAL '1 minute' WHERE following_id = 'author'",
    )
    .execute(&state.db)
    .await
    .unwrap();
    post(&state.db, "newest-post", "author", 0, false, "public").await;
    assert_eq!(
        followed(&state, VIEWER).await[0],
        ("author".to_string(), true)
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn the_list_is_limited_to_the_requested_size() {
    let state = people_state(&["a", "b", "c"]).await;
    for person in ["a", "b", "c"] {
        follow(&state.db, VIEWER, person, 600).await;
    }
    let Json(people) = list_followed_people(
        State(state.clone()),
        Extension(UserId(VIEWER.into())),
        Query(FollowedPeopleQuery { limit: Some(2) }),
    )
    .await
    .unwrap();
    assert_eq!(people.len(), 2);
}
