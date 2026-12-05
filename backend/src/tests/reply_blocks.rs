use super::*;

async fn seed_thread_with_block(db: &PgPool) {
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup,
             author_id, author_name, created_at)
         VALUES ('thread-spot', 52.0, 21.0, 'Test', '', FALSE,
                 'creator', 'Creator', NOW())",
    )
    .execute(db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO replies
            (id, spot_id, parent_reply_id, author_id, author_name, body, created_at)
         VALUES
            ('root-by-blocker', 'thread-spot', NULL, 'blocker', 'Blocker', 'Root', NOW()),
            ('child-by-other', 'thread-spot', 'root-by-blocker', 'other', 'Other', 'Child', NOW())",
    )
    .execute(db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO blocks (blocker_id, blocked_id, created_at)
         VALUES ('blocker', 'blocked', NOW())",
    )
    .execute(db)
    .await
    .unwrap();
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_blocked_user_cannot_reply_under_the_blockers_comment() {
    let db = setup_test_db().await;
    let state = test_state(db);
    seed_thread_with_block(&state.db).await;
    seed_user_profile(&state.db, "blocked", "Blocked").await;
    seed_current_legal_acceptance(&state.db, "blocked").await;

    let result = create_reply(
        State(state.clone()),
        Extension(UserId("blocked".into())),
        Path("thread-spot".into()),
        Json(NewReply {
            body: "Odpowiedź pod komentarzem".into(),
            author_name: "Blocked".into(),
            parent_reply_id: Some("root-by-blocker".into()),
        }),
    )
    .await;

    assert!(matches!(result, Err(ApiError::NotFound(_))));
    let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM replies WHERE author_id = 'blocked'")
        .fetch_one(&state.db)
        .await
        .unwrap();
    assert_eq!(count, 0);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_blocked_user_cannot_like_a_reply_in_the_blockers_thread() {
    let db = setup_test_db().await;
    let state = test_state(db);
    seed_thread_with_block(&state.db).await;

    let result = toggle_reply_like(
        State(state.clone()),
        Extension(UserId("blocked".into())),
        Path("child-by-other".into()),
    )
    .await;

    assert!(matches!(result, Err(ApiError::NotFound(_))));
    let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM reply_likes")
        .fetch_one(&state.db)
        .await
        .unwrap();
    assert_eq!(count, 0);
}
