use super::*;

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn toggle_save_updates_bookmark_state() {
    let db = setup_test_db().await;
    let state = test_state(db);
    seed_current_legal_acceptance(&state.db, "viewer").await;

    sqlx::query(
        "INSERT INTO spots (id, latitude, longitude, caption, topics, is_meetup, meetup_at, image_url, author_id, author_name, author_avatar, created_at)
         VALUES ('spot-1', 52.0, 21.0, 'Kto idzie na spacer?', '', FALSE, NULL, NULL, 'creator', 'Creator', NULL, '2026-07-01T00:00:00Z')",
    )
    .execute(&state.db)
    .await
    .expect("Could not seed spot");

    let saved = toggle_save(
        State(state),
        Extension(UserId("viewer".to_string())),
        Path("spot-1".to_string()),
    )
    .await
    .expect("Spot save should toggle on")
    .0;

    assert_eq!(saved["saved"].as_bool(), Some(true));
    assert_eq!(saved["savesCount"].as_i64(), Some(1));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn toggle_like_is_idempotent_for_single_spot() {
    let db = setup_test_db().await;
    let state = test_state(db);
    seed_current_legal_acceptance(&state.db, "viewer").await;

    sqlx::query(
        "INSERT INTO spots (id, latitude, longitude, caption, topics, is_meetup, meetup_at, image_url, author_id, author_name, author_avatar, created_at)
         VALUES ('spot-1', 52.0, 21.0, 'Kawa na ulicy', '', FALSE, NULL, NULL, 'creator', 'Creator', NULL, '2026-07-01T00:00:00Z')",
    )
    .execute(&state.db)
    .await
    .expect("Could not seed spot");

    let liked_on = toggle_like(
        State(state.clone()),
        Extension(UserId("viewer".to_string())),
        Path("spot-1".to_string()),
    )
    .await
    .expect("Spot like should toggle on")
    .0;

    assert_eq!(liked_on["liked"].as_bool(), Some(true));
    assert_eq!(liked_on["likesCount"].as_i64(), Some(1));

    let liked_off = toggle_like(
        State(state.clone()),
        Extension(UserId("viewer".to_string())),
        Path("spot-1".to_string()),
    )
    .await
    .expect("Spot like should toggle off")
    .0;

    assert_eq!(liked_off["liked"].as_bool(), Some(false));
    assert_eq!(liked_off["likesCount"].as_i64(), Some(0));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn toggle_like_rejects_missing_spot() {
    let db = setup_test_db().await;
    let state = test_state(db);
    seed_current_legal_acceptance(&state.db, "viewer").await;

    let result = toggle_like(
        State(state),
        Extension(UserId("viewer".to_string())),
        Path("no-such-spot".to_string()),
    )
    .await;

    assert!(matches!(result, Err(ApiError::NotFound(_))));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn toggle_like_rejects_own_spot() {
    let db = setup_test_db().await;
    let state = test_state(db);
    seed_current_legal_acceptance(&state.db, "creator").await;

    sqlx::query(
        "INSERT INTO spots (id, latitude, longitude, caption, topics, is_meetup, meetup_at, image_url, author_id, author_name, author_avatar, created_at)
         VALUES ('own-spot', 52.0, 21.0, 'Mój wpis', '', FALSE, NULL, NULL, 'creator', 'Creator', NULL, '2026-07-01T00:00:00Z')",
    )
    .execute(&state.db)
    .await
    .expect("Could not seed own spot");

    let result = toggle_like(
        State(state),
        Extension(UserId("creator".to_string())),
        Path("own-spot".to_string()),
    )
    .await;

    assert!(matches!(result, Err(ApiError::Forbidden(_))));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn blocked_users_cannot_interact_with_spot() {
    let db = setup_test_db().await;
    let state = test_state(db);
    seed_current_legal_acceptance(&state.db, "viewer").await;

    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, meetup_at,
             image_url, author_id, author_name, author_avatar, created_at)
         VALUES
            ('blocked-spot', 52.0, 21.0, 'Ukryty przez blokade', '', FALSE, NULL,
             NULL, 'creator', 'Creator', NULL, '2026-07-01T00:00:00Z')",
    )
    .execute(&state.db)
    .await
    .expect("Could not seed blocked spot");
    sqlx::query(
        "INSERT INTO blocks (blocker_id, blocked_id, created_at)
         VALUES ('creator', 'viewer', '2026-07-01T01:00:00Z')",
    )
    .execute(&state.db)
    .await
    .expect("Could not seed block");

    let like_result = toggle_like(
        State(state.clone()),
        Extension(UserId("viewer".to_string())),
        Path("blocked-spot".to_string()),
    )
    .await;
    let save_result = toggle_save(
        State(state.clone()),
        Extension(UserId("viewer".to_string())),
        Path("blocked-spot".to_string()),
    )
    .await;
    let replies_result = list_replies(
        State(state),
        Extension(UserId("viewer".to_string())),
        Path("blocked-spot".to_string()),
        Query(ReplyQuery {
            limit: None,
            cursor_after: None,
            cursor_id: None,
        }),
    )
    .await;

    assert!(matches!(like_result, Err(ApiError::NotFound(_))));
    assert!(matches!(save_result, Err(ApiError::NotFound(_))));
    assert!(matches!(replies_result, Err(ApiError::NotFound(_))));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn list_spots_following_and_topic_filters() {
    let db = setup_test_db().await;
    let state = test_state(db);

    sqlx::query(
        "INSERT INTO spots (id, latitude, longitude, caption, topics, is_meetup, meetup_at, image_url, author_id, author_name, author_avatar, created_at)
         VALUES
         ('spot-followed', 52.0, 21.0, 'Kawa z osiedla', 'kawa,spotkanie', FALSE, NULL, NULL, 'alice', 'Alice', NULL, '2026-07-01T00:00:00Z'),
         ('spot-other', 52.1, 21.1, 'Książki', 'wymiana', FALSE, NULL, NULL, 'bob', 'Bob', NULL, '2026-07-01T01:00:00Z')",
    )
    .execute(&state.db)
    .await
    .expect("Could not seed spots");
    sqlx::query(
        "UPDATE spots SET
            image_url = '/uploads/media/spot-followed-thumbnail.jpg',
            media_kind = 'video',
            media_url = '/uploads/media/spot-followed.mp4',
            media_mime = 'video/mp4'
         WHERE id = 'spot-followed'",
    )
    .execute(&state.db)
    .await
    .expect("Could not seed video media contract");

    sqlx::query(
        "INSERT INTO spot_topics (spot_id, topic) VALUES
         ('spot-followed', 'kawa'),
         ('spot-followed', 'spotkanie'),
         ('spot-other', 'wymiana')",
    )
    .execute(&state.db)
    .await
    .expect("Could not seed spot topics");

    sqlx::query("INSERT INTO follows (follower_id, following_id, created_at) VALUES ('viewer', 'alice', '2026-07-01T00:00:00Z')")
        .execute(&state.db)
        .await
        .expect("Could not seed follow");

    let following = list_spots(
        State(state.clone()),
        Extension(UserId("viewer".to_string())),
        Query(SpotQuery {
            lat: None,
            lng: None,
            id: None,
            following_only: Some(true),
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
    .await
    .expect("List spots should filter following");

    assert_eq!(following.0.len(), 1);
    assert_eq!(following.0[0].id, "spot-followed");
    assert_eq!(following.0[0].media_kind.as_deref(), Some("video"));
    assert_eq!(following.0[0].media_mime.as_deref(), Some("video/mp4"));
    assert!(following.0[0].media_url.as_deref().is_some_and(|url| {
        url.starts_with("/uploads/media/spot-followed.mp4?expires=") && url.contains("&signature=")
    }));
    assert!(following.0[0].image_url.as_deref().is_some_and(|url| {
        url.starts_with("/uploads/media/spot-followed-thumbnail.jpg?expires=")
            && url.contains("&signature=")
    }));

    let topic_only = list_spots(
        State(state.clone()),
        Extension(UserId("viewer".to_string())),
        Query(SpotQuery {
            lat: None,
            lng: None,
            id: None,
            following_only: None,
            hide_official: None,
            saved_only: None,
            topic: Some(" #KAWA ".to_string()),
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
    .await
    .expect("List spots should filter by topic");

    assert_eq!(topic_only.0.len(), 1);
    assert_eq!(topic_only.0[0].id, "spot-followed");
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn followers_media_url_is_only_issued_to_authorized_viewer_and_expires_with_spot() {
    let db = setup_test_db().await;
    let state = test_state(db);
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup,
             image_url, media_kind, media_url, media_mime,
             author_id, author_name, created_at, expires_at, visibility)
         VALUES ('private-media', 52, 21, 'Followers', '', FALSE,
             '/uploads/private.jpg', 'video', '/uploads/private.mp4', 'video/mp4',
             'author', 'Author', NOW(), NOW() + INTERVAL '1 minute', 'followers')",
    )
    .execute(&state.db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO follows (follower_id, following_id, created_at)
         VALUES ('follower', 'author', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();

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
            limit: None,
        })
    };
    let allowed = list_spots(
        State(state.clone()),
        Extension(UserId("follower".into())),
        query(),
    )
    .await
    .unwrap()
    .0;
    assert_eq!(allowed.len(), 1);
    let signed = allowed[0].media_url.as_deref().unwrap();
    let expires: i64 = signed
        .split("expires=")
        .nth(1)
        .unwrap()
        .split('&')
        .next()
        .unwrap()
        .parse()
        .unwrap();
    assert!(expires <= allowed[0].expires_at.timestamp());

    let denied = list_spots(State(state), Extension(UserId("outsider".into())), query())
        .await
        .unwrap()
        .0;
    assert!(denied.is_empty());
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn spot_persistence_rolls_back_topics_notifications_and_cleans_media_on_late_failure() {
    let db = setup_test_db().await;
    register_authenticated_account(&db, "creator")
        .await
        .unwrap();
    register_authenticated_account(&db, "follower")
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO follows (follower_id, following_id, created_at)
         VALUES ('follower', 'creator', NOW())",
    )
    .execute(&db)
    .await
    .unwrap();
    sqlx::raw_sql(
        "CREATE FUNCTION fail_test_notification() RETURNS trigger LANGUAGE plpgsql AS $$
         BEGIN RAISE EXCEPTION 'injected notification failure'; END $$;
         CREATE TRIGGER fail_test_notification
         BEFORE INSERT ON notifications FOR EACH ROW EXECUTE FUNCTION fail_test_notification();",
    )
    .execute(&db)
    .await
    .unwrap();

    let suffix = Uuid::new_v4().simple().to_string();
    let image_path = format!("uploads/media/{suffix}-thumb.jpg");
    let media_path = format!("uploads/media/{suffix}.jpg");
    tokio::fs::create_dir_all("uploads/media").await.unwrap();
    tokio::fs::write(&image_path, b"thumbnail").await.unwrap();
    tokio::fs::write(&media_path, b"media").await.unwrap();
    let spot = Spot {
        id: format!("fault-{suffix}"),
        latitude: 52.0,
        longitude: 21.0,
        caption: "Atomic persistence".into(),
        topics: "local,safety".into(),
        is_meetup: false,
        meetup_at: None,
        meetup_starts_at: None,
        image_url: Some(format!("/{image_path}")),
        media_kind: Some("image".into()),
        media_url: Some(format!("/{media_path}")),
        media_mime: Some("image/jpeg".into()),
        is_anonymous: false,
        author_id: "creator".into(),
        author_handle: "creator".into(),
        author_name: "Creator".into(),
        author_avatar: None,
        created_at: Utc::now(),
        expires_at: Utc::now() + ChronoDuration::days(1),
        visibility: "public".into(),
        mine: true,
        likes_count: 0,
        saves_count: 0,
        replies_count: 0,
        liked: false,
        saved: false,
        author_shadowed: false,
        mentions: Default::default(),
        image: Default::default(),
        extra_pictures: Default::default(),
        pictures: Vec::new(),
    };
    let state = test_state(db);
    assert!(
        persist_new_spot_once(&state, &spot, "spots-fixture", Utc::now())
            .await
            .is_err()
    );

    let counts: (i64, i64, i64) = sqlx::query_as(
        "SELECT
            (SELECT COUNT(*) FROM spots WHERE id = $1),
            (SELECT COUNT(*) FROM spot_topics WHERE spot_id = $1),
            (SELECT COUNT(*) FROM notifications WHERE spot_id = $1)",
    )
    .bind(&spot.id)
    .fetch_one(&state.db)
    .await
    .unwrap();
    assert_eq!(counts, (0, 0, 0));
    assert!(!tokio::fs::try_exists(image_path).await.unwrap());
    assert!(!tokio::fs::try_exists(media_path).await.unwrap());
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn own_save_and_like_show_in_the_next_cached_read() {
    let db = setup_test_db().await;
    let state = test_state(db);

    sqlx::query(
        "INSERT INTO spots (id, latitude, longitude, caption, topics, is_meetup, meetup_at, image_url, author_id, author_name, author_avatar, created_at)
         VALUES ('spot-1', 52.0, 21.0, 'Kawa na ulicy', '', FALSE, NULL, NULL, 'creator', 'Creator', NULL, NOW())",
    )
    .execute(&state.db)
    .await
    .expect("Could not seed spot");

    let viewer = || Extension(UserId("viewer".to_string()));
    seed_current_legal_acceptance(&state.db, "viewer").await;
    let before = get_spot(State(state.clone()), viewer(), Path("spot-1".into()))
        .await
        .expect("Spot read should work")
        .0;
    assert!(!before.saved && !before.liked);

    let saved = toggle_save(State(state.clone()), viewer(), Path("spot-1".into()))
        .await
        .expect("Spot save should toggle on")
        .0;
    let liked = toggle_like(State(state.clone()), viewer(), Path("spot-1".into()))
        .await
        .expect("Spot like should toggle on")
        .0;
    assert_eq!(saved["saved"].as_bool(), Some(true));
    assert_eq!(liked["liked"].as_bool(), Some(true));

    let after = get_spot(State(state.clone()), viewer(), Path("spot-1".into()))
        .await
        .expect("Spot read should work")
        .0;
    assert!(after.saved && after.liked);
    assert_eq!((after.saves_count, after.likes_count), (1, 1));
}
