use super::*;
use crate::tests::moderation_fake::{bielik_allowed, hits, static_provider};

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn update_current_user_profile_rejects_too_long_bio() {
    let db = setup_test_db().await;
    seed_current_legal_acceptance(&db, "user-long-bio").await;
    let result = update_current_user_profile(
        State(test_state(db)),
        Extension(UserId("user-long-bio".to_string())),
        Json(UpdateProfile {
            handle: None,
            display_name: Some("Name".to_string()),
            status: None,
            bio: Some("b".repeat(241)),
        }),
    )
    .await;

    assert!(matches!(result, Err(ApiError::BadRequest(_))));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn update_current_user_profile_rejects_too_long_display_name() {
    let db = setup_test_db().await;
    seed_current_legal_acceptance(&db, "user-long-name").await;

    let result = update_current_user_profile(
        State(test_state(db)),
        Extension(UserId("user-long-name".to_string())),
        Json(UpdateProfile {
            handle: None,
            display_name: Some("a".repeat(65)),
            status: None,
            bio: Some("OK".to_string()),
        }),
    )
    .await;

    assert!(matches!(result, Err(ApiError::BadRequest(_))));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn update_current_user_profile_updates_fields() {
    let db = setup_test_db().await;
    let state = test_state(db);

    seed_user_profile(&state.db, "editor", "Old name").await;
    seed_current_legal_acceptance(&state.db, "editor").await;
    let response = update_current_user_profile(
        State(state.clone()),
        Extension(UserId("editor".to_string())),
        Json(UpdateProfile {
            handle: Some("nowa_nazwa".to_string()),
            display_name: Some("Nowa nazwa".to_string()),
            status: Some("Dostępny na spacer".to_string()),
            bio: Some("Nowe bio".to_string()),
        }),
    )
    .await
    .expect("Profile update should succeed");

    assert_eq!(response.0.display_name, "Nowa nazwa");
    assert_eq!(response.0.handle, "nowa_nazwa");
    assert_eq!(response.0.status, "Dostępny na spacer");
    assert_eq!(response.0.bio, "Nowe bio");
    assert!(response.0.mine);

    let (display_name, status, bio): (String, String, String) =
        sqlx::query_as("SELECT display_name, status, bio FROM user_profiles WHERE user_id = $1")
            .bind("editor")
            .fetch_one(&state.db)
            .await
            .expect("Could not read updated profile");

    assert_eq!(display_name, "Nowa nazwa");
    assert_eq!(status, "Dostępny na spacer");
    assert_eq!(bio, "Nowe bio");
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn profile_handles_are_unique_but_display_names_may_match() {
    let db = setup_test_db().await;
    let state = test_state(db);
    seed_user_profile(&state.db, "first", "Ta sama nazwa").await;
    seed_user_profile(&state.db, "second", "Ta sama nazwa").await;
    seed_current_legal_acceptance(&state.db, "first").await;
    seed_current_legal_acceptance(&state.db, "second").await;

    let _ = update_current_user_profile(
        State(state.clone()),
        Extension(UserId("first".to_string())),
        Json(UpdateProfile {
            handle: Some("wspolny_tag".to_string()),
            display_name: Some("Ta sama nazwa".to_string()),
            status: None,
            bio: None,
        }),
    )
    .await
    .expect("First handle should be available");

    let duplicate = update_current_user_profile(
        State(state.clone()),
        Extension(UserId("second".to_string())),
        Json(UpdateProfile {
            handle: Some("WSPOLNY_TAG".to_string()),
            display_name: Some("Ta sama nazwa".to_string()),
            status: None,
            bio: None,
        }),
    )
    .await;

    assert!(
        matches!(duplicate, Err(ApiError::Conflict(message)) if message == "Ten tag jest już zajęty.")
    );
    let used: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM rate_limit_events WHERE user_id = 'second' AND action = $1",
    )
    .bind(PROFILE_HANDLE_CHANGE_ACTION)
    .fetch_one(&state.db)
    .await
    .unwrap();
    assert_eq!(
        used, 0,
        "a taken handle must not use up the handle-change limit"
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn changing_handle_does_not_remoderate_unchanged_profile_text() {
    let db = setup_test_db().await;
    seed_user_profile(&db, "handle-editor", "Jastrząb").await;
    seed_current_legal_acceptance(&db, "handle-editor").await;
    sqlx::query(
        "UPDATE user_profiles
         SET status = 'Nie ma mnie', bio = 'Dołączam właśnie do Bespotted.'
         WHERE user_id = 'handle-editor'",
    )
    .execute(&db)
    .await
    .expect("Could not seed the existing profile text");

    let (provider, provider_hits) = static_provider(
        StatusCode::OK,
        bielik_allowed(),
        StdDuration::from_millis(0),
    )
    .await;
    let mut state = test_state(db);
    state.polish_guard_api_url = Some(provider.url.clone());

    let response = update_current_user_profile(
        State(state),
        Extension(UserId("handle-editor".to_string())),
        Json(UpdateProfile {
            handle: Some("jastrzab_qa".to_string()),
            display_name: Some("Jastrząb".to_string()),
            status: Some("Nie ma mnie".to_string()),
            bio: Some("Dołączam właśnie do Bespotted.".to_string()),
        }),
    )
    .await
    .expect("Changing only the handle should succeed");

    assert_eq!(response.0.handle, "jastrzab_qa");
    assert_eq!(hits(&provider_hits), 1, "only the new handle is moderated");
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn profile_handle_changes_have_a_persistent_weekly_limit() {
    let db = setup_test_db().await;
    seed_user_profile(&db, "limited-handle-editor", "Jastrząb").await;
    seed_current_legal_acceptance(&db, "limited-handle-editor").await;
    let state = test_state(db);

    for handle in ["pierwszy_tag", "drugi_tag", "trzeci_tag"] {
        let _ = update_current_user_profile(
            State(state.clone()),
            Extension(UserId("limited-handle-editor".to_string())),
            Json(UpdateProfile {
                handle: Some(handle.to_string()),
                display_name: Some("Jastrząb".to_string()),
                status: Some(String::new()),
                bio: Some("Bio Jastrząb".to_string()),
            }),
        )
        .await
        .expect("A handle change within the weekly allowance should succeed");
    }

    let limited = update_current_user_profile(
        State(state.clone()),
        Extension(UserId("limited-handle-editor".to_string())),
        Json(UpdateProfile {
            handle: Some("czwarty_tag".to_string()),
            display_name: Some("Jastrząb".to_string()),
            status: Some(String::new()),
            bio: Some("Bio Jastrząb".to_string()),
        }),
    )
    .await;

    assert!(matches!(limited, Err(ApiError::TooManyRequests(_))));
    let saved_handle: Option<String> =
        sqlx::query_scalar("SELECT handle FROM user_profiles WHERE user_id = $1")
            .bind("limited-handle-editor")
            .fetch_one(&state.db)
            .await
            .expect("Could not read the rate-limited profile");
    assert_eq!(saved_handle.as_deref(), Some("trzeci_tag"));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn profile_text_update_uses_its_persistent_rate_limit_bucket() {
    let db = setup_test_db().await;
    seed_user_profile(&db, "limited-profile-editor", "Stara nazwa").await;
    seed_current_legal_acceptance(&db, "limited-profile-editor").await;
    let (provider, provider_hits) =
        static_provider(StatusCode::OK, bielik_allowed(), StdDuration::ZERO).await;
    let mut state = test_state(db);
    state.polish_guard_api_url = Some(provider.url.clone());

    for _ in 0..PROFILE_UPDATE_LIMIT {
        enforce_action_rate_limit(
            &state.db,
            "limited-profile-editor",
            PROFILE_UPDATE_ACTION,
            PROFILE_UPDATE_LIMIT,
            ChronoDuration::hours(1),
        )
        .await
        .expect("Could not seed the profile update rate limit bucket");
    }

    let limited = update_current_user_profile(
        State(state.clone()),
        Extension(UserId("limited-profile-editor".to_string())),
        Json(UpdateProfile {
            handle: None,
            display_name: Some("Nowa nazwa".to_string()),
            status: Some(String::new()),
            bio: Some("Bio Stara nazwa".to_string()),
        }),
    )
    .await;

    assert!(matches!(limited, Err(ApiError::TooManyRequests(_))));
    let saved_name: String =
        sqlx::query_scalar("SELECT display_name FROM user_profiles WHERE user_id = $1")
            .bind("limited-profile-editor")
            .fetch_one(&state.db)
            .await
            .expect("Could not read the rate-limited profile");
    assert_eq!(saved_name, "Stara nazwa");
    assert_eq!(
        hits(&provider_hits),
        0,
        "a rate-limited update must not reach the moderation provider"
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn update_current_user_profile_rejects_too_long_status() {
    let db = setup_test_db().await;
    seed_current_legal_acceptance(&db, "user-long-status").await;
    let result = update_current_user_profile(
        State(test_state(db)),
        Extension(UserId("user-long-status".to_string())),
        Json(UpdateProfile {
            handle: None,
            display_name: Some("Name".to_string()),
            status: Some("s".repeat(81)),
            bio: Some("OK".to_string()),
        }),
    )
    .await;

    assert!(matches!(result, Err(ApiError::BadRequest(_))));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn get_current_user_profile_fallbacks_and_counts() {
    let db = setup_test_db().await;
    sqlx::query(
        "INSERT INTO spots (id, latitude, longitude, caption, topics, is_meetup, meetup_at, image_url, author_id, author_name, author_avatar, created_at)
         VALUES
         ('s1', 1.0, 1.0, 'C1', '', FALSE, NULL, NULL, 'user-abc', 'User', NULL, '2026-07-01T00:00:00Z'),
         ('s2', 2.0, 2.0, 'C2', '', FALSE, NULL, NULL, 'user-abc', 'User', NULL, '2026-07-01T01:00:00Z')",
    )
    .execute(&db)
    .await
    .expect("Could not seed spots");

    let response = get_current_user_profile(
        State(test_state(db)),
        Extension(UserId("user-abc".to_string())),
    )
    .await
    .expect("Profile load should succeed");

    assert_eq!(response.0.id, "user-abc");
    assert_eq!(response.0.display_name, "User");
    assert_eq!(response.0.bio, DEFAULT_USER_BIO);
    assert_eq!(response.0.spots_count, 2);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn get_current_user_profile_returns_cover() {
    let db = setup_test_db().await;
    seed_user_profile(&db, "cover-owner", "Owner").await;
    sqlx::query(
        "UPDATE user_profiles SET cover_url = '/uploads/covers/owner.jpg'
         WHERE user_id = 'cover-owner'",
    )
    .execute(&db)
    .await
    .unwrap();

    let response = get_current_user_profile(
        State(test_state(db)),
        Extension(UserId("cover-owner".to_string())),
    )
    .await
    .expect("Profile load should succeed");

    assert!(
        response
            .0
            .cover_url
            .as_deref()
            .is_some_and(|url| url.starts_with("/uploads/covers/owner.jpg?expires="))
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn expired_spot_is_visible_only_in_its_owners_profile() {
    let db = setup_test_db().await;
    seed_user_profile(&db, "expired-owner", "Owner").await;
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, author_id,
             author_name, created_at, expires_at, visibility)
         VALUES ('expired-profile-spot', 52, 21, 'Expired', '', FALSE,
                 'expired-owner', 'Owner', NOW(), NOW() - INTERVAL '1 hour', 'public')",
    )
    .execute(&db)
    .await
    .unwrap();
    let state = test_state(db);
    let query = || {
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
            sort: None,
            min_distance_km: None,
            radius_km: None,
            limit: Some(20),
        })
    };

    let owner_items = list_user_spots(
        State(state.clone()),
        Extension(UserId("expired-owner".into())),
        Path("expired-owner".into()),
        query(),
    )
    .await
    .unwrap()
    .0;
    assert_eq!(owner_items.len(), 1);

    let viewer_items = list_user_spots(
        State(state),
        Extension(UserId("viewer".into())),
        Path("expired-owner".into()),
        query(),
    )
    .await
    .unwrap()
    .0;
    assert!(viewer_items.is_empty());
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn profile_is_hidden_from_user_blocked_by_its_owner() {
    let db = setup_test_db().await;
    let state = test_state(db);
    seed_user_profile(&state.db, "owner", "Owner").await;
    sqlx::query(
        "INSERT INTO blocks (blocker_id, blocked_id, created_at)
         VALUES ('owner', 'viewer', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();

    let hidden = get_user_profile(
        State(state.clone()),
        Extension(UserId("viewer".to_string())),
        Path("owner".to_string()),
    )
    .await;
    assert!(matches!(hidden, Err(ApiError::NotFound(_))));

    let owner_can_inspect_block = get_user_profile(
        State(state),
        Extension(UserId("owner".to_string())),
        Path("viewer".to_string()),
    )
    .await;
    assert!(owner_can_inspect_block.is_ok());
}
