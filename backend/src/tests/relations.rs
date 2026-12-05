use super::*;

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn follow_user_rejects_self_follow() {
    let db = setup_test_db().await;
    seed_current_legal_acceptance(&db, "loop").await;
    let result = follow_user(
        State(test_state(db)),
        Extension(UserId("loop".to_string())),
        Path("loop".to_string()),
    )
    .await;

    assert!(matches!(result, Err(ApiError::BadRequest(_))));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn follow_user_adds_relation_once() {
    let db = setup_test_db().await;
    let state = test_state(db);
    seed_current_legal_acceptance(&state.db, "viewer").await;

    seed_user_profile(&state.db, "viewer", "Viewer").await;
    seed_user_profile(&state.db, "followed", "Followed").await;

    let first = follow_user(
        State(state.clone()),
        Extension(UserId("viewer".to_string())),
        Path("followed".to_string()),
    )
    .await
    .expect("first follow should succeed");
    assert_eq!(first, StatusCode::OK);

    let count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM follows WHERE follower_id = $1 AND following_id = $2",
    )
    .bind("viewer")
    .bind("followed")
    .fetch_one(&state.db)
    .await
    .expect("Could not count follow row");
    assert_eq!(count, 1);

    let second = follow_user(
        State(state.clone()),
        Extension(UserId("viewer".to_string())),
        Path("followed".to_string()),
    )
    .await
    .expect("re-follow should be idempotent");
    assert_eq!(second, StatusCode::OK);

    let count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM follows WHERE follower_id = $1 AND following_id = $2",
    )
    .bind("viewer")
    .bind("followed")
    .fetch_one(&state.db)
    .await
    .expect("Could not count follow row");
    assert_eq!(count, 1);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn unfollow_user_removes_relation() {
    let db = setup_test_db().await;
    let state = test_state(db);
    seed_current_legal_acceptance(&state.db, "viewer").await;

    seed_user_profile(&state.db, "viewer", "Viewer").await;
    seed_user_profile(&state.db, "followed", "Followed").await;

    follow_user(
        State(state.clone()),
        Extension(UserId("viewer".to_string())),
        Path("followed".to_string()),
    )
    .await
    .expect("follow should succeed");

    let deleted = unfollow_user(
        State(state.clone()),
        Extension(UserId("viewer".to_string())),
        Path("followed".to_string()),
    )
    .await
    .expect("unfollow should succeed");
    assert_eq!(deleted, StatusCode::OK);

    let count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM follows WHERE follower_id = $1 AND following_id = $2",
    )
    .bind("viewer")
    .bind("followed")
    .fetch_one(&state.db)
    .await
    .expect("Could not count follow row");
    assert_eq!(count, 0);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn block_user_rejects_self_block() {
    let db = setup_test_db().await;
    let result = block_user(
        State(test_state(db)),
        Extension(UserId("self".to_string())),
        Path("self".to_string()),
    )
    .await;

    assert!(matches!(result, Err(ApiError::BadRequest(_))));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_blocked_user_can_block_back_but_not_a_missing_user() {
    let db = setup_test_db().await;
    let state = test_state(db);
    seed_user_profile(&state.db, "first", "First").await;
    seed_user_profile(&state.db, "second", "Second").await;
    sqlx::query(
        "INSERT INTO blocks (blocker_id, blocked_id, created_at)
         VALUES ('first', 'second', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();

    let status = block_user(
        State(state.clone()),
        Extension(UserId("second".into())),
        Path("first".into()),
    )
    .await
    .expect("a blocked user should be able to block back");
    assert_eq!(status, StatusCode::OK);
    let count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM blocks WHERE blocker_id = 'second' AND blocked_id = 'first'",
    )
    .fetch_one(&state.db)
    .await
    .unwrap();
    assert_eq!(count, 1);

    let missing = block_user(
        State(state),
        Extension(UserId("second".into())),
        Path("nobody".into()),
    )
    .await;
    assert!(matches!(missing, Err(ApiError::NotFound(_))));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn follow_user_rejects_blocked_relationship() {
    let db = setup_test_db().await;
    let state = test_state(db);
    seed_current_legal_acceptance(&state.db, "viewer").await;
    seed_user_profile(&state.db, "viewer", "Viewer").await;
    seed_user_profile(&state.db, "blocked", "Blocked").await;
    sqlx::query(
        "INSERT INTO blocks (blocker_id, blocked_id, created_at)
         VALUES ('blocked', 'viewer', '2026-07-01T00:00:00Z')",
    )
    .execute(&state.db)
    .await
    .expect("Could not seed block");

    let result = follow_user(
        State(state),
        Extension(UserId("viewer".to_string())),
        Path("blocked".to_string()),
    )
    .await;

    assert!(matches!(result, Err(ApiError::NotFound(_))));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn relation_summary_counts_only_spots_visible_to_viewer() {
    let db = setup_test_db().await;
    for (id, name) in [
        ("viewer", "Viewer"),
        ("list-owner", "List owner"),
        ("subject", "Subject"),
    ] {
        seed_user_profile(&db, id, name).await;
    }
    sqlx::query(
        "INSERT INTO follows (follower_id, following_id, created_at)
         VALUES ('list-owner', 'subject', NOW())",
    )
    .execute(&db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, author_id,
             author_name, created_at, expires_at, visibility)
         VALUES
            ('subject-public', 1, 2, 'Public', '', FALSE, 'subject', 'Subject',
             NOW(), NOW() + INTERVAL '1 day', 'public'),
            ('subject-followers', 1, 2, 'Followers', '', FALSE, 'subject', 'Subject',
             NOW(), NOW() + INTERVAL '1 day', 'followers'),
            ('subject-expired', 1, 2, 'Expired', '', FALSE, 'subject', 'Subject',
             NOW(), NOW() - INTERVAL '1 day', 'public')",
    )
    .execute(&db)
    .await
    .unwrap();
    let state = test_state(db);
    let query = || {
        Query(UserListQuery {
            cursor_after: None,
            limit: None,
        })
    };

    let outsider = list_user_following(
        State(state.clone()),
        Extension(UserId("viewer".into())),
        Path("list-owner".into()),
        query(),
    )
    .await
    .unwrap()
    .0;
    assert_eq!(outsider.len(), 1);
    assert_eq!(outsider[0].spots_count, 1);

    sqlx::query(
        "INSERT INTO follows (follower_id, following_id, created_at)
         VALUES ('viewer', 'subject', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();
    let follower = list_user_following(
        State(state),
        Extension(UserId("viewer".into())),
        Path("list-owner".into()),
        query(),
    )
    .await
    .unwrap()
    .0;
    assert_eq!(follower[0].spots_count, 2);
}

async fn put_cache_entry(state: &AppState) {
    state.response_cache.write().await.insert(
        "public-feed".into(),
        CachedJsonPayload {
            bytes: b"[]".to_vec(),
            expires_at: Instant::now() + StdDuration::from_secs(60),
        },
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn relation_removals_without_a_row_keep_the_response_cache() {
    let db = setup_test_db().await;
    let state = test_state(db);
    seed_current_legal_acceptance(&state.db, "quiet-viewer").await;
    seed_user_profile(&state.db, "quiet-viewer", "Viewer").await;
    seed_user_profile(&state.db, "quiet-target", "Target").await;
    put_cache_entry(&state).await;

    unfollow_user(
        State(state.clone()),
        Extension(UserId("quiet-viewer".to_string())),
        Path("quiet-target".to_string()),
    )
    .await
    .expect("unfollow without a relation should succeed");
    unblock_user(
        State(state.clone()),
        Extension(UserId("quiet-viewer".to_string())),
        Path("quiet-target".to_string()),
    )
    .await
    .expect("unblock without a relation should succeed");
    assert_eq!(state.response_cache.read().await.len(), 1);

    for key in [
        "spots:v1:quiet-viewer:feed",
        "spots:v1:quiet-target:feed",
        "spots:v1:someone-else:feed",
    ] {
        state.response_cache.write().await.insert(
            key.into(),
            CachedJsonPayload {
                bytes: b"[]".to_vec(),
                expires_at: Instant::now() + StdDuration::from_secs(60),
            },
        );
    }
    follow_user(
        State(state.clone()),
        Extension(UserId("quiet-viewer".to_string())),
        Path("quiet-target".to_string()),
    )
    .await
    .expect("follow should succeed");
    let cache = state.response_cache.read().await;
    assert!(!cache.contains_key("spots:v1:quiet-viewer:feed"));
    assert!(!cache.contains_key("spots:v1:quiet-target:feed"));
    assert!(cache.contains_key("spots:v1:someone-else:feed"));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn unfollow_loops_hit_a_persistent_limit() {
    let db = setup_test_db().await;
    let state = test_state(db);
    seed_current_legal_acceptance(&state.db, "looping-viewer").await;
    for _ in 0..RELATION_REMOVAL_LIMIT {
        enforce_action_rate_limit(
            &state.db,
            "looping-viewer",
            UNFOLLOW_ACTION,
            RELATION_REMOVAL_LIMIT,
            ChronoDuration::hours(1),
        )
        .await
        .expect("Could not seed the unfollow rate limit bucket");
    }

    let limited = unfollow_user(
        State(state.clone()),
        Extension(UserId("looping-viewer".to_string())),
        Path("anyone".to_string()),
    )
    .await;
    assert!(matches!(limited, Err(ApiError::TooManyRequests(_))));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn relation_lists_never_name_a_person_from_an_anonymous_post() {
    let db = setup_test_db().await;
    seed_user_profile(&db, "viewer", "Viewer").await;
    seed_user_profile(&db, "list-owner", "List owner").await;
    sqlx::query(
        "INSERT INTO follows (follower_id, following_id, created_at)
         VALUES ('list-owner', 'no-profile', NOW())",
    )
    .execute(&db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, author_id,
             author_name, is_anonymous, created_at, expires_at, visibility)
         VALUES ('secret', 1, 2, 'Secret', '', FALSE, 'no-profile', 'Real Name', TRUE,
                 NOW(), NOW() + INTERVAL '1 day', 'public')",
    )
    .execute(&db)
    .await
    .unwrap();
    let state = test_state(db);

    let following = list_user_following(
        State(state),
        Extension(UserId("viewer".into())),
        Path("list-owner".into()),
        Query(UserListQuery {
            cursor_after: None,
            limit: None,
        }),
    )
    .await
    .unwrap()
    .0;
    assert_eq!(following.len(), 1);
    assert_ne!(following[0].display_name, "Real Name");
}
