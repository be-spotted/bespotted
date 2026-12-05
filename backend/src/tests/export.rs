use super::*;

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn user_export_includes_interactions_and_notifications() {
    let db = setup_test_db().await;
    let state = test_state(db);
    seed_user_profile(&state.db, "exporter", "Exporter").await;
    sqlx::query("UPDATE user_profiles SET handle = 'exporter_handle' WHERE user_id = 'exporter'")
        .execute(&state.db)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, author_id, author_name, created_at)
         VALUES ('export-spot', 52.0, 21.0, 'Test', '', FALSE, 'author', 'Author', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup,
             image_url, media_kind, media_url, media_mime,
             author_id, author_name, created_at)
         VALUES
            ('exporter-video', 52.1, 21.1, 'Video', '', FALSE,
             '/uploads/media/exporter-video-thumbnail.jpg', 'video',
             '/uploads/media/exporter-video.mp4', 'video/mp4',
             'exporter', 'Exporter', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO replies (id, spot_id, author_id, author_name, body, created_at)
         VALUES ('export-reply', 'export-spot', 'author', 'Author', 'Reply', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();
    sqlx::query("INSERT INTO likes VALUES ('export-spot', 'exporter', NOW())")
        .execute(&state.db)
        .await
        .unwrap();
    sqlx::query("INSERT INTO spot_saves VALUES ('export-spot', 'exporter', NOW())")
        .execute(&state.db)
        .await
        .unwrap();
    sqlx::query("INSERT INTO reply_likes VALUES ('export-reply', 'exporter', NOW())")
        .execute(&state.db)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO notifications (id, user_id, actor_id, spot_id, kind, created_at)
         VALUES ('export-notification', 'exporter', 'author', 'export-spot', 'reply', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO moderation_cases
            (id, actor_user_id, subject_type, content, content_hash, source, target_id)
         VALUES ('export-case', 'exporter', 'spot', 'Blocked draft', $1, 'model_alert',
                 'export-spot')",
    )
    .bind("b".repeat(64))
    .execute(&state.db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO feedback_items (id, user_id, category, message)
         VALUES ('export-feedback', 'exporter', 'idea', 'My feedback')",
    )
    .execute(&state.db)
    .await
    .unwrap();

    let export = export_current_user_data(State(state), Extension(UserId("exporter".to_string())))
        .await
        .expect("Export should succeed");
    let activity = &export.0["activity"];

    assert_eq!(export.0["profile"]["handle"], "exporter_handle");

    assert_eq!(activity["likedSpotIds"][0], "export-spot");
    assert_eq!(activity["savedSpotIds"][0], "export-spot");
    assert_eq!(activity["likedReplyIds"][0], "export-reply");
    assert_eq!(activity["notifications"][0]["id"], "export-notification");
    assert_eq!(export.0["spots"][0]["media_kind"], "video");
    assert_eq!(
        export.0["spots"][0]["media_url"],
        "/uploads/media/exporter-video.mp4"
    );
    assert_eq!(export.0["spots"][0]["media_mime"], "video/mp4");
    assert_eq!(export.0["spots"][0]["is_anonymous"], false);
    assert_eq!(
        export.0["automaticModerationCases"][0]["content"],
        "Blocked draft"
    );
    assert_eq!(
        export.0["automaticModerationCases"][0]["target_id"],
        "export-spot"
    );
    assert_eq!(export.0["feedback"][0]["message"], "My feedback");
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn user_export_rejects_concurrent_memory_intensive_runs() {
    let db = setup_test_db().await;
    let state = test_state(db);
    let _permit = state
        .account_export_semaphore
        .clone()
        .acquire_owned()
        .await
        .unwrap();

    let result =
        export_current_user_data(State(state), Extension(UserId("exporter".to_string()))).await;
    assert!(matches!(result, Err(ApiError::TooManyRequests(_))));
}
