use super::*;

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn lifecycle_keeps_expired_spots_and_removes_only_orphan_media() {
    let db = setup_test_db().await;
    let root = std::env::temp_dir().join(format!("bespotted-lifecycle-{}", Uuid::new_v4()));
    tokio::fs::create_dir_all(root.join("avatars"))
        .await
        .unwrap();
    tokio::fs::create_dir_all(root.join("covers"))
        .await
        .unwrap();
    for relative in [
        "expired.jpg",
        "orphan.jpg",
        "referenced.jpg",
        "avatars/old.jpg",
        "avatars/current.jpg",
        "covers/current.jpg",
    ] {
        tokio::fs::write(root.join(relative), relative.as_bytes())
            .await
            .unwrap();
    }

    sqlx::query(
        "INSERT INTO user_profiles
            (user_id, display_name, bio, avatar_url, cover_url, updated_at)
         VALUES
            ('owner', 'Owner', '', '/uploads/avatars/current.jpg',
             '/uploads/covers/current.jpg', NOW())",
    )
    .execute(&db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, image_url,
             author_id, author_name, author_avatar, created_at, expires_at)
         VALUES
            ('expired', 52, 21, 'Expired', '', FALSE, '/uploads/expired.jpg',
             'owner', 'Owner', '/uploads/avatars/old.jpg', NOW() - INTERVAL '2 days',
             NOW() - INTERVAL '1 minute'),
            ('active', 52, 21, 'Active', '', FALSE, '/uploads/referenced.jpg',
             'owner', 'Owner', '/uploads/avatars/old.jpg', NOW(),
             NOW() + INTERVAL '1 day')",
    )
    .execute(&db)
    .await
    .unwrap();

    let stats = sweep_media_lifecycle(&db, &root, StdDuration::ZERO)
        .await
        .unwrap();
    assert_eq!(stats.avatar_snapshots_repaired, 2);
    assert_eq!(stats.orphan_files_removed, 2);

    let ids: Vec<String> = sqlx::query_scalar("SELECT id FROM spots ORDER BY id")
        .fetch_all(&db)
        .await
        .unwrap();
    assert_eq!(ids, vec!["active", "expired"]);
    let avatar: Option<String> =
        sqlx::query_scalar("SELECT author_avatar FROM spots WHERE id = 'active'")
            .fetch_one(&db)
            .await
            .unwrap();
    assert_eq!(avatar.as_deref(), Some("/uploads/avatars/current.jpg"));
    assert!(
        tokio::fs::try_exists(root.join("referenced.jpg"))
            .await
            .unwrap()
    );
    assert!(
        tokio::fs::try_exists(root.join("expired.jpg"))
            .await
            .unwrap()
    );
    assert!(
        tokio::fs::try_exists(root.join("avatars/current.jpg"))
            .await
            .unwrap()
    );
    assert!(
        tokio::fs::try_exists(root.join("covers/current.jpg"))
            .await
            .unwrap()
    );
    for relative in ["orphan.jpg", "avatars/old.jpg"] {
        assert!(!tokio::fs::try_exists(root.join(relative)).await.unwrap());
    }
    tokio::fs::remove_dir_all(root).await.unwrap();
}
