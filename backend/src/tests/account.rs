use super::*;
use std::sync::atomic::{AtomicUsize, Ordering};

async fn clerk_delete_retry_mock(
    State(calls): State<Arc<AtomicUsize>>,
    Path(user_id): Path<String>,
    headers: axum::http::HeaderMap,
) -> StatusCode {
    assert_eq!(user_id, "retry-user");
    assert_eq!(
        headers
            .get(header::AUTHORIZATION)
            .and_then(|value| value.to_str().ok()),
        Some("Bearer sk_live_test-account-deletion-secret")
    );
    if calls.fetch_add(1, Ordering::SeqCst) == 0 {
        StatusCode::SERVICE_UNAVAILABLE
    } else {
        StatusCode::OK
    }
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn accept_legal_rejects_underage_or_unconfirmed() {
    let db = setup_test_db().await;

    let state = test_state(db);
    let unconfirmed = accept_legal(
        State(state.clone()),
        Extension(UserId("u1".to_string())),
        Json(LegalAcceptanceInput {
            legal_version: Some(CURRENT_LEGAL_VERSION.to_string()),
            privacy_version: Some(CURRENT_PRIVACY_VERSION.to_string()),
            age_confirmed: false,
            minimum_age: Some(16),
            locale: Some("pl".to_string()),
            analytics_consent: None,
        }),
    )
    .await;

    assert!(matches!(unconfirmed, Err(ApiError::BadRequest(_))));

    let underage = accept_legal(
        State(state),
        Extension(UserId("u1".to_string())),
        Json(LegalAcceptanceInput {
            legal_version: Some(CURRENT_LEGAL_VERSION.to_string()),
            privacy_version: Some(CURRENT_PRIVACY_VERSION.to_string()),
            age_confirmed: true,
            minimum_age: Some(15),
            locale: None,
            analytics_consent: None,
        }),
    )
    .await;

    assert!(matches!(underage, Err(ApiError::BadRequest(_))));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn accept_legal_stores_acceptance() {
    let db = setup_test_db().await;
    let state = test_state(db);

    let accepted = accept_legal(
        State(state.clone()),
        Extension(UserId("u2".to_string())),
        Json(LegalAcceptanceInput {
            legal_version: Some(CURRENT_LEGAL_VERSION.to_string()),
            privacy_version: Some(CURRENT_PRIVACY_VERSION.to_string()),
            age_confirmed: true,
            minimum_age: Some(CURRENT_MINIMUM_AGE),
            locale: Some("en".to_string()),
            analytics_consent: None,
        }),
    )
    .await
    .expect("Legal acceptance should be saved");

    assert_eq!(accepted.0["minimumAge"].as_i64(), Some(CURRENT_MINIMUM_AGE));
    assert_eq!(
        accepted.0["legalVersion"].as_str(),
        Some(CURRENT_LEGAL_VERSION)
    );
    assert_eq!(
        accepted.0["privacyVersion"].as_str(),
        Some(CURRENT_PRIVACY_VERSION)
    );
    assert_eq!(accepted.0["ageConfirmed"].as_bool(), Some(true));

    let row: (String, String, bool, i32, Option<String>) = sqlx::query_as(
        "SELECT legal_version, privacy_version, age_confirmed, minimum_age, locale
         FROM legal_acceptances WHERE user_id = $1",
    )
    .bind("u2")
    .fetch_one(&state.db)
    .await
    .expect("Could not fetch saved legal acceptance");

    assert_eq!(row.0, CURRENT_LEGAL_VERSION);
    assert_eq!(row.1, CURRENT_PRIVACY_VERSION);
    assert!(row.2);
    assert_eq!(row.3, CURRENT_MINIMUM_AGE as i32);
    assert_eq!(row.4.as_deref(), Some("en"));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn delete_current_user_data_removes_user_scoped_rows() {
    let db = setup_test_db().await;
    let state = test_state(db);
    let upload_id = Uuid::new_v4().simple().to_string();
    let spot_image_url = format!("/uploads/test-{upload_id}.jpg");
    let spot_media_url = format!("/uploads/test-{upload_id}.mp4");
    let avatar_url = format!("/uploads/avatars/test-{upload_id}.png");
    tokio::fs::create_dir_all("uploads/avatars")
        .await
        .expect("Could not create test upload directories");
    tokio::fs::write(spot_image_url.trim_start_matches('/'), b"spot")
        .await
        .expect("Could not seed spot upload");
    tokio::fs::write(spot_media_url.trim_start_matches('/'), b"video")
        .await
        .expect("Could not seed spot video");
    tokio::fs::write(avatar_url.trim_start_matches('/'), b"avatar")
        .await
        .expect("Could not seed avatar upload");

    sqlx::query(
        "INSERT INTO user_profiles (user_id, display_name, bio, avatar_url, updated_at)
                VALUES ('u3', 'User 3', 'Bio 3', $1, '2026-07-01T00:00:00Z')",
    )
    .bind(&avatar_url)
    .execute(&state.db)
    .await
    .expect("Could not seed profile");

    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, meetup_at,
             image_url, media_kind, media_url, media_mime,
             author_id, author_name, author_avatar, created_at, visibility)
         VALUES
            ('spot-u3', 52.0, 21.0, 'Post', '', FALSE, NULL,
             $1, 'video', $2, 'video/mp4',
             'u3', 'User 3', NULL, '2026-07-01T00:00:00Z', 'public')",
    )
    .bind(&spot_image_url)
    .bind(&spot_media_url)
    .execute(&state.db)
    .await
    .expect("Could not seed spot");

    sqlx::query(
        "INSERT INTO replies (id, spot_id, parent_reply_id, author_id, author_name, body, created_at)
         VALUES ('reply-u3', 'spot-u3', NULL, 'u3', 'User 3', 'Ciało', '2026-07-01T00:00:00Z')",
    )
    .execute(&state.db)
    .await
    .expect("Could not seed reply");

    sqlx::query(
        "INSERT INTO likes (spot_id, user_id, created_at)
                VALUES ('spot-u3', 'u3', '2026-07-01T00:00:00Z')",
    )
    .execute(&state.db)
    .await
    .expect("Could not seed like");

    sqlx::query(
        "INSERT INTO spot_saves (spot_id, user_id, created_at)
                VALUES ('spot-u3', 'u3', '2026-07-01T00:00:00Z')",
    )
    .execute(&state.db)
    .await
    .expect("Could not seed save");

    sqlx::query(
        "INSERT INTO follows (follower_id, following_id, created_at)
         VALUES ('u3', 'u4', '2026-07-01T00:00:00Z')",
    )
    .execute(&state.db)
    .await
    .expect("Could not seed follow");

    sqlx::query(
        "INSERT INTO follows (follower_id, following_id, created_at)
         VALUES ('u5', 'u3', '2026-07-01T00:00:00Z')",
    )
    .execute(&state.db)
    .await
    .expect("Could not seed follower relation");

    sqlx::query(
        "INSERT INTO blocks (blocker_id, blocked_id, created_at)
                VALUES ('u3', 'u6', '2026-07-01T00:00:00Z')",
    )
    .execute(&state.db)
    .await
    .expect("Could not seed block");

    sqlx::query(
        "INSERT INTO reports (id, reporter_user_id, target_type, target_id, reason, created_at)
         VALUES ('r1', 'u3', 'user', 'u3', 'spam', '2026-07-01T00:00:00Z')",
    )
    .execute(&state.db)
    .await
    .expect("Could not seed report");
    sqlx::query(
        "INSERT INTO moderation_cases
            (id, actor_user_id, subject_type, content, content_hash, source)
         VALUES ('case-u3', 'u3', 'profile', 'Blocked draft', $1, 'automatic_block')",
    )
    .bind("c".repeat(64))
    .execute(&state.db)
    .await
    .expect("Could not seed moderation case");
    sqlx::query(
        "INSERT INTO feedback_items (id, user_id, category, message)
         VALUES ('feedback-u3', 'u3', 'bug', 'Feedback message')",
    )
    .execute(&state.db)
    .await
    .expect("Could not seed feedback");

    sqlx::query(
        "INSERT INTO notifications (id, user_id, actor_id, spot_id, kind, created_at)
         VALUES ('n1', 'u3', 'u3', 'spot-u3', 'followed_spot', '2026-07-01T00:00:00Z')",
    )
    .execute(&state.db)
    .await
    .expect("Could not seed notification");

    sqlx::query(
        "INSERT INTO legal_acceptances (user_id, accepted_at, legal_version, privacy_version, age_confirmed, minimum_age, locale, updated_at)
         VALUES ('u3', '2026-07-01T00:00:00Z', 'terms-2026-07-15-beta-1', 'privacy-2026-07-15-beta-1', TRUE, 16, 'pl', '2026-07-01T00:00:00Z')",
    )
    .execute(&state.db)
    .await
    .expect("Could not seed legal acceptance");
    enforce_action_rate_limit(
        &state.db,
        "u3",
        REPORT_ACTION,
        10,
        ChronoDuration::minutes(10),
    )
    .await
    .expect("Could not seed rate limit event");

    let deletion =
        delete_current_user_data(State(state.clone()), Extension(UserId("u3".to_string())))
            .await
            .expect("Delete should succeed");
    assert_eq!(
        deletion.0["identityDeletionRequiredOnDevice"].as_bool(),
        Some(true)
    );

    let profile_count: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM user_profiles WHERE user_id = 'u3'")
            .fetch_one(&state.db)
            .await
            .expect("Could not read profile count");
    let spot_count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM spots WHERE author_id = 'u3'")
        .fetch_one(&state.db)
        .await
        .expect("Could not read spot count");
    let reply_count: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM replies WHERE author_id = 'u3'")
            .fetch_one(&state.db)
            .await
            .expect("Could not read reply count");
    let like_count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM likes WHERE user_id = 'u3'")
        .fetch_one(&state.db)
        .await
        .expect("Could not read like count");
    let save_count: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM spot_saves WHERE user_id = 'u3'")
            .fetch_one(&state.db)
            .await
            .expect("Could not read save count");
    let relation_count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM follows WHERE follower_id = 'u3' OR following_id = 'u3'",
    )
    .fetch_one(&state.db)
    .await
    .expect("Could not read follow count");
    let block_count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM blocks WHERE blocker_id = 'u3' OR blocked_id = 'u3'",
    )
    .fetch_one(&state.db)
    .await
    .expect("Could not read block count");
    let report_count: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM reports WHERE reporter_user_id = 'u3'")
            .fetch_one(&state.db)
            .await
            .expect("Could not read report count");
    let notification_count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM notifications WHERE user_id = 'u3' OR actor_id = 'u3'",
    )
    .fetch_one(&state.db)
    .await
    .expect("Could not read notification count");
    let legal_count: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM legal_acceptances WHERE user_id = 'u3'")
            .fetch_one(&state.db)
            .await
            .expect("Could not read legal acceptance count");
    let rate_limit_count: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM rate_limit_events WHERE user_id = 'u3'")
            .fetch_one(&state.db)
            .await
            .expect("Could not read rate limit event count");
    let operator_data_count: i64 = sqlx::query_scalar(
        "SELECT
            (SELECT COUNT(*) FROM moderation_cases WHERE actor_user_id = 'u3') +
            (SELECT COUNT(*) FROM feedback_items WHERE user_id = 'u3')",
    )
    .fetch_one(&state.db)
    .await
    .expect("Could not read operator data count");

    assert_eq!(profile_count, 0);
    assert_eq!(spot_count, 0);
    assert_eq!(reply_count, 0);
    assert_eq!(like_count, 0);
    assert_eq!(save_count, 0);
    assert_eq!(relation_count, 0);
    assert_eq!(block_count, 0);
    assert_eq!(report_count, 0);
    assert_eq!(notification_count, 0);
    assert_eq!(legal_count, 0);
    assert_eq!(rate_limit_count, 0);
    assert_eq!(operator_data_count, 0);
    assert!(
        !tokio::fs::try_exists(spot_image_url.trim_start_matches('/'))
            .await
            .expect("Could not inspect spot upload")
    );
    assert!(
        !tokio::fs::try_exists(spot_media_url.trim_start_matches('/'))
            .await
            .expect("Could not inspect spot video")
    );
    assert!(
        !tokio::fs::try_exists(avatar_url.trim_start_matches('/'))
            .await
            .expect("Could not inspect avatar upload")
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn account_deletion_retries_clerk_without_restoring_deleted_data() {
    let db = setup_test_db().await;
    let calls = Arc::new(AtomicUsize::new(0));
    let app = Router::new()
        .route(
            "/v1/users/{id}",
            axum::routing::delete(clerk_delete_retry_mock),
        )
        .with_state(calls.clone());
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
        .await
        .expect("Could not bind Clerk mock");
    let address = listener.local_addr().expect("Could not read mock address");
    let server = tokio::spawn(async move {
        axum::serve(listener, app).await.expect("Clerk mock failed");
    });

    let mut state = test_state(db);
    state.clerk_api_base_url = format!("http://{address}/v1");
    state.clerk_secret_key = Some(Arc::from("sk_live_test-account-deletion-secret"));
    seed_user_profile(&state.db, "retry-user", "Retry User").await;

    let deletion = delete_current_user_data(
        State(state.clone()),
        Extension(UserId("retry-user".to_string())),
    )
    .await
    .expect("Deletion request should remove app data even if Clerk is unavailable");
    assert_eq!(deletion.0["dataDeleted"].as_bool(), Some(true));
    assert_eq!(deletion.0["identityDeletionPending"].as_bool(), Some(true));
    assert_eq!(
        sqlx::query_scalar::<_, i64>(
            "SELECT COUNT(*) FROM user_profiles WHERE user_id = 'retry-user'",
        )
        .fetch_one(&state.db)
        .await
        .unwrap(),
        0
    );
    assert!(
        require_account_unrestricted(&state.db, "retry-user")
            .await
            .is_err(),
        "a pending deletion must block account writes"
    );

    sqlx::query(
        "UPDATE account_deletion_requests SET next_attempt_at = NOW()
         WHERE user_id = 'retry-user'",
    )
    .execute(&state.db)
    .await
    .unwrap();
    process_pending_deletions(&state)
        .await
        .expect("Retry should complete");
    let identity_deleted: bool = sqlx::query_scalar(
        "SELECT identity_deleted_at IS NOT NULL
         FROM account_deletion_requests WHERE user_id = 'retry-user'",
    )
    .fetch_one(&state.db)
    .await
    .unwrap();
    assert!(identity_deleted);
    assert_eq!(calls.load(Ordering::SeqCst), 2);
    server.abort();
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn register_account_once_inserts_the_row_then_skips_the_database() {
    let state = test_state(setup_test_db().await);
    register_account_once(&state, "once").await.unwrap();
    let rows: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM user_account_states WHERE user_id = 'once'")
            .fetch_one(&state.db)
            .await
            .unwrap();
    assert_eq!(rows, 1);

    sqlx::query("ALTER TABLE user_account_states RENAME TO user_account_states_gone")
        .execute(&state.db)
        .await
        .unwrap();
    register_account_once(&state, "once").await.unwrap();
    assert!(register_account_once(&state, "unseen").await.is_err());
}
