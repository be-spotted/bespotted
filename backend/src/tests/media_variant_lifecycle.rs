use super::media_variants::{photo, stored_size};
use super::*;

async fn write_upload(key: &str, bytes: &[u8]) {
    let path = std::path::Path::new("uploads").join(key);
    tokio::fs::create_dir_all(path.parent().unwrap())
        .await
        .unwrap();
    tokio::fs::write(path, bytes).await.unwrap();
}

async fn exists(key: &str) -> bool {
    tokio::fs::try_exists(format!("uploads/{key}"))
        .await
        .unwrap()
}

fn public_query() -> Query<SpotQuery> {
    Query(SpotQuery {
        lat: None,
        lng: None,
        id: None,
        following_only: None,
        hide_official: None,
        saved_only: None,
        meetup_only: None,
        topic: None,
        sort: None,
        radius_km: None,
        min_distance_km: None,
        cursor_before: None,
        cursor_id: None,
        cursor_distance: None,
        limit: Some(20),
    })
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn copies_are_signed_only_where_the_original_is() {
    let db = setup_test_db().await;
    let state = test_state(db);
    register_authenticated_account(&state.db, "author")
        .await
        .unwrap();
    seed_user_profile(&state.db, "author", "Author").await;
    sqlx::query("UPDATE user_profiles SET avatar_url = '/uploads/avatars/sized-author.jpg'")
        .execute(&state.db)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, author_id, author_name,
             created_at, expires_at, visibility, image_url, image_width, image_height)
         VALUES
            ('shown', 52, 21, 'Shown', '', FALSE, 'author', 'Author',
             NOW(), NOW() + INTERVAL '1 day', 'public', '/uploads/sized-shown.jpg', 1600, 1200),
            ('followers', 52, 21, 'Followers', '', FALSE, 'author', 'Author',
             NOW(), NOW() + INTERVAL '1 day', 'followers', '/uploads/sized-followers.jpg',
             NULL, NULL),
            ('hidden', 52, 21, 'Hidden', '', FALSE, 'author', 'Author',
             NOW(), NOW() + INTERVAL '1 day', 'public', '/uploads/sized-hidden.jpg', NULL, NULL),
            ('expired', 52, 21, 'Expired', '', FALSE, 'author', 'Author',
             NOW() - INTERVAL '2 days', NOW() - INTERVAL '1 minute', 'public',
             '/uploads/sized-expired.jpg', NULL, NULL)",
    )
    .execute(&state.db)
    .await
    .unwrap();
    sqlx::query(
        "UPDATE spots SET moderation_hidden_at = NOW(), moderation_hidden_by_action_id = 'a1'
         WHERE id = 'hidden'",
    )
    .execute(&state.db)
    .await
    .unwrap();

    let list = list_public_spots(State(state.clone()), public_query())
        .await
        .unwrap()
        .0;
    assert_eq!(list.len(), 1);
    let shown = &list[0];
    assert_eq!(shown.image.image_width, Some(1600));
    assert_eq!(shown.image.image_height, Some(1200));
    assert!(
        shown
            .image
            .image_medium_url
            .as_deref()
            .unwrap()
            .starts_with("/uploads/sized-shown.medium.jpg?expires=")
    );
    assert!(
        shown
            .image
            .author_avatar_small_url
            .as_deref()
            .unwrap()
            .starts_with("/uploads/avatars/sized-author.small.jpg?expires=")
    );

    let profile = get_public_user_profile(State(state.clone()), Path("author".into()))
        .await
        .unwrap()
        .0;
    assert!(
        profile
            .images
            .avatar_thumb_url
            .as_deref()
            .unwrap()
            .starts_with("/uploads/avatars/sized-author.thumb.jpg?expires=")
    );

    let everything = serde_json::to_string(&(list, profile)).unwrap();
    for withheld in ["sized-followers", "sized-hidden", "sized-expired"] {
        assert!(!everything.contains(withheld), "{withheld} was signed");
    }
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn the_sweep_keeps_copies_of_live_pictures_and_removes_the_rest() {
    let db = setup_test_db().await;
    let root = std::env::temp_dir().join(format!("bespotted-sized-{}", Uuid::new_v4()));
    tokio::fs::create_dir_all(&root).await.unwrap();
    for relative in [
        "live.jpg",
        "live.small.jpg",
        "live.thumb.jpg",
        "live.medium.jpg",
        "gone.small.jpg",
        "gone.medium.jpg",
    ] {
        tokio::fs::write(root.join(relative), b"x").await.unwrap();
    }
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, image_url,
             author_id, author_name, created_at, expires_at)
         VALUES ('live', 52, 21, 'Live', '', FALSE, '/uploads/live.jpg', 'owner', 'Owner',
                 NOW(), NOW() + INTERVAL '1 day')",
    )
    .execute(&db)
    .await
    .unwrap();

    let stats = sweep_media_lifecycle(&db, &root, StdDuration::ZERO)
        .await
        .unwrap();
    assert_eq!(stats.orphan_files_removed, 2);
    for kept in [
        "live.jpg",
        "live.small.jpg",
        "live.thumb.jpg",
        "live.medium.jpg",
    ] {
        assert!(root.join(kept).exists(), "{kept} was removed");
    }
    assert!(!root.join("gone.small.jpg").exists());
    tokio::fs::remove_dir_all(root).await.unwrap();
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn the_backfill_adds_missing_copies_once_and_never_touches_originals() {
    let db = setup_test_db().await;
    let id = Uuid::new_v4().simple().to_string();
    let shown = format!("backfill-{id}.jpg");
    let hidden = format!("backfill-hidden-{id}.jpg");
    let avatar = format!("avatars/backfill-{id}.jpg");
    let legacy = format!("backfill-legacy-{id}.png");
    for key in [&shown, &hidden, &avatar] {
        write_upload(key, &photo(1200, 900)).await;
    }
    write_upload(&legacy, b"png").await;
    let original = tokio::fs::read(format!("uploads/{shown}")).await.unwrap();
    seed_user_profile(&db, "owner", "Owner").await;
    sqlx::query("UPDATE user_profiles SET avatar_url = $1")
        .bind(format!("/uploads/{avatar}"))
        .execute(&db)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, image_url,
             author_id, author_name, created_at, expires_at,
             moderation_hidden_at, moderation_hidden_by_action_id)
         VALUES
            ('shown', 52, 21, 'Shown', '', FALSE, $1, 'owner', 'Owner',
             NOW(), NOW() + INTERVAL '1 day', NULL, NULL),
            ('hidden', 52, 21, 'Hidden', '', FALSE, $2, 'owner', 'Owner',
             NOW(), NOW() + INTERVAL '1 day', NOW(), 'a1'),
            ('legacy', 52, 21, 'Legacy', '', FALSE, $3, 'owner', 'Owner',
             NOW(), NOW() + INTERVAL '1 day', NULL, NULL)",
    )
    .bind(format!("/uploads/{shown}"))
    .bind(format!("/uploads/{hidden}"))
    .bind(format!("/uploads/{legacy}"))
    .execute(&db)
    .await
    .unwrap();
    let options = BackfillOptions {
        pictures_per_second: 20.0,
        limit: None,
        dry_run: false,
    };

    let first = run_image_size_backfill(&db, &options).await.unwrap();
    assert_eq!(first.pictures, 2);
    assert_eq!(first.copies_stored, 8);
    assert_eq!(first.dimensions_recorded, 1);
    assert_eq!(first.failed, 0);
    assert_eq!(
        stored_size(&image_variant_path(&shown, ImageVariant::Medium).unwrap()),
        (1080, 810)
    );
    assert!(exists(&image_variant_path(&avatar, ImageVariant::Small).unwrap()).await);
    for copy in image_variant_keys(&hidden) {
        assert!(!exists(&copy).await, "a hidden picture was copied");
    }
    let size: (Option<i32>, Option<i32>) =
        sqlx::query_as("SELECT image_width, image_height FROM spots WHERE id = 'shown'")
            .fetch_one(&db)
            .await
            .unwrap();
    assert_eq!(size, (Some(1200), Some(900)));

    let second = run_image_size_backfill(&db, &options).await.unwrap();
    assert_eq!(second.pictures, 0);
    assert_eq!(second.copies_stored, 0);
    assert_eq!(
        tokio::fs::read(format!("uploads/{shown}")).await.unwrap(),
        original
    );

    for key in [&shown, &hidden, &avatar, &legacy] {
        remove_uploaded_file(Some(&format!("/uploads/{key}"))).await;
    }
    assert!(!exists(&image_variant_path(&shown, ImageVariant::Thumb).unwrap()).await);
}
