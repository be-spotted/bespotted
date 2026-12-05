use super::*;

#[test]
fn feed_cursor_is_bound_as_a_timestamp_and_rejects_invalid_values() {
    let parsed = parse_spot_cursor_before(Some("2026-07-15T13:19:21.195338Z"))
        .expect("RFC 3339 cursor should parse")
        .expect("cursor should be present");
    assert_eq!(parsed.to_rfc3339(), "2026-07-15T13:19:21.195338+00:00");
    assert!(matches!(
        parse_spot_cursor_before(Some("not-a-timestamp")),
        Err(ApiError::BadRequest(_))
    ));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn feed_counts_only_matching_spot_rows_and_keeps_rising_order() {
    let db = setup_test_db().await;
    let state = test_state(db);

    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, author_id,
             author_name, created_at)
         VALUES
            ('quiet', 52.0, 21.0, 'Quiet', '', FALSE, 'author-a', 'A', NOW()),
            ('rising', 52.1, 21.1, 'Rising', '', FALSE, 'author-b', 'B', NOW())",
    )
    .execute(&state.db)
    .await
    .expect("Could not seed feed spots");
    sqlx::query(
        "INSERT INTO likes (spot_id, user_id, created_at) VALUES
            ('quiet', 'viewer', NOW()),
            ('quiet', 'other', NOW())",
    )
    .execute(&state.db)
    .await
    .expect("Could not seed feed likes");
    sqlx::query(
        "INSERT INTO spot_saves (spot_id, user_id, created_at) VALUES
            ('rising', 'viewer', NOW())",
    )
    .execute(&state.db)
    .await
    .expect("Could not seed feed saves");
    sqlx::query(
        "INSERT INTO replies
            (id, spot_id, parent_reply_id, author_id, author_name, body, created_at)
         VALUES
            ('reply-1', 'rising', NULL, 'one', 'One', 'First', NOW()),
            ('reply-2', 'rising', NULL, 'two', 'Two', 'Second', NOW()),
            ('reply-3', 'rising', NULL, 'three', 'Three', 'Third', NOW())",
    )
    .execute(&state.db)
    .await
    .expect("Could not seed feed replies");

    let feed = list_spots(
        State(state),
        Extension(UserId("viewer".into())),
        Query(SpotQuery {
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
            sort: Some("rising".into()),
            min_distance_km: None,
            radius_km: None,
            limit: Some(10),
        }),
    )
    .await
    .expect("Rising feed should load")
    .0;

    assert_eq!(feed.len(), 2);
    assert_eq!(feed[0].id, "rising");
    assert_eq!(feed[0].replies_count, 3);
    assert_eq!(feed[0].saves_count, 1);
    assert!(feed[0].saved);
    assert_eq!(feed[1].id, "quiet");
    assert_eq!(feed[1].likes_count, 2);
    assert!(feed[1].liked);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn feed_cursor_returns_the_next_page_without_a_database_type_error() {
    let db = setup_test_db().await;
    let state = test_state(db);
    let cursor = Utc::now() - ChronoDuration::minutes(5);

    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, author_id,
             author_name, created_at)
         VALUES
            ('newer', 52.0, 21.0, 'Newer', '', FALSE, 'author-a', 'A', $1),
            ('older', 52.0, 21.0, 'Older', '', FALSE, 'author-b', 'B', $2)",
    )
    .bind(cursor + ChronoDuration::minutes(1))
    .bind(cursor - ChronoDuration::minutes(1))
    .execute(&state.db)
    .await
    .expect("Could not seed paginated feed spots");

    let feed = list_spots(
        State(state),
        Extension(UserId("viewer".into())),
        Query(SpotQuery {
            lat: None,
            lng: None,
            id: None,
            following_only: None,
            hide_official: None,
            saved_only: None,
            topic: None,
            meetup_only: None,
            cursor_before: Some(cursor.to_rfc3339()),
            cursor_distance: None,
            cursor_id: None,
            sort: None,
            min_distance_km: None,
            radius_km: None,
            limit: Some(10),
        }),
    )
    .await
    .expect("Timestamp cursor should load the next feed page")
    .0;

    assert_eq!(feed.len(), 1);
    assert_eq!(feed[0].id, "older");
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn distance_sorted_feed_uses_a_stable_distance_cursor() {
    let db = setup_test_db().await;
    let state = test_state(db);

    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, author_id,
             author_name, created_at)
         VALUES
            ('closest', 52.00, 21.00, 'Closest', '', FALSE, 'author-a', 'A', '2026-07-15T12:00:00Z'),
            ('middle', 52.05, 21.00, 'Middle', '', FALSE, 'author-b', 'B', '2026-07-15T12:00:00Z'),
            ('furthest', 52.10, 21.00, 'Furthest', '', FALSE, 'author-c', 'C', '2026-07-15T12:00:00Z')",
    )
    .execute(&state.db)
    .await
    .expect("Could not seed distance-sorted feed spots");

    let feed = list_spots(
        State(state),
        Extension(UserId("viewer".into())),
        Query(SpotQuery {
            lat: Some(52.0),
            lng: Some(21.0),
            id: None,
            following_only: None,
            hide_official: None,
            saved_only: None,
            topic: None,
            meetup_only: None,
            cursor_before: Some("2026-07-15T12:00:00Z".into()),
            cursor_distance: Some(0.0),
            cursor_id: Some("closest".into()),
            sort: None,
            min_distance_km: None,
            radius_km: None,
            limit: Some(1),
        }),
    )
    .await
    .expect("Distance offset should load the next feed page")
    .0;

    assert_eq!(feed.len(), 1);
    assert_eq!(feed[0].id, "middle");
}

#[tokio::test]
async fn feed_rejects_coordinates_that_are_not_on_earth() {
    let db = PgPoolOptions::new()
        .connect_lazy("postgres://bespotted:test@127.0.0.1:1/test")
        .unwrap();
    let state = test_state(db);
    for (lat, lng) in [(f64::NAN, 21.0), (52.0, f64::INFINITY), (91.0, 21.0)] {
        let result = list_spots(
            State(state.clone()),
            Extension(UserId("viewer".into())),
            Query(SpotQuery {
                lat: Some(lat),
                lng: Some(lng),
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
            }),
        )
        .await;
        assert!(
            matches!(result, Err(ApiError::BadRequest(_))),
            "{lat},{lng}"
        );
    }
}
