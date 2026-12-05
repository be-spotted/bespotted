use super::*;

async fn seed_direct_activation(db: &PgPool, target: &str, prefix: &str) -> String {
    let proposal_id = format!("{prefix}-proposal");
    let activation_id = format!("{prefix}-activation");
    sqlx::query(
        "INSERT INTO account_moderation_actions
            (id, action_type, target_user_id, report_id, actor_user_id, reason, note, rule)
         VALUES ($1, 'propose_restriction', $2, $3, 'admin', 'reason', 'note', 'threats_harassment')",
    )
    .bind(&proposal_id)
    .bind(target)
    .bind(format!("{prefix}-report"))
    .execute(db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO account_moderation_actions
            (id, action_type, target_user_id, report_id, actor_user_id,
             reason, note, related_action_id, rule)
         VALUES ($1, 'activate_restriction', $2, $3, 'admin2',
                 'reason', 'note', $4, 'threats_harassment')",
    )
    .bind(&activation_id)
    .bind(target)
    .bind(format!("{prefix}-report"))
    .bind(&proposal_id)
    .execute(db)
    .await
    .unwrap();
    activation_id
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn database_write_guard_closes_activation_insert_race() {
    let db = setup_test_db().await;
    register_authenticated_account(&db, "racing-writer")
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup,
             author_id, author_name, created_at)
         VALUES ('race-write-spot', 1, 2, 'Target', '', FALSE, 'other', 'Other', NOW())",
    )
    .execute(&db)
    .await
    .unwrap();
    let activation_id = seed_direct_activation(&db, "racing-writer", "race-write").await;

    let mut activation = db.begin().await.unwrap();
    lock_account_moderation_state(&mut activation, "racing-writer")
        .await
        .unwrap();
    sqlx::query(
        "UPDATE user_account_states
         SET active_restriction_action_id = $2, updated_at = NOW()
         WHERE user_id = $1",
    )
    .bind("racing-writer")
    .bind(activation_id)
    .execute(&mut *activation)
    .await
    .unwrap();
    let writer_db = db.clone();
    let writer = tokio::spawn(async move {
        sqlx::query(
            "INSERT INTO likes (spot_id, user_id, created_at)
             VALUES ('race-write-spot', 'racing-writer', NOW())",
        )
        .execute(&writer_db)
        .await
    });
    tokio::task::yield_now().await;
    activation.commit().await.unwrap();
    let error = writer.await.unwrap().unwrap_err();
    assert!(matches!(
        map_account_write_error(error),
        ApiError::AccountRestricted(_)
    ));
    assert_eq!(
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM likes WHERE user_id = 'racing-writer'")
            .fetch_one(&db)
            .await
            .unwrap(),
        0
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn restricted_interaction_does_not_block_owner_spot_deletion_cascade() {
    let db = setup_test_db().await;
    for user_id in ["spot-owner", "restricted-liker"] {
        register_authenticated_account(&db, user_id).await.unwrap();
    }
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup,
             author_id, author_name, created_at)
         VALUES ('cascade-spot', 1, 2, 'Cascade', '', FALSE,
                 'spot-owner', 'Owner', NOW())",
    )
    .execute(&db)
    .await
    .unwrap();
    sqlx::query("INSERT INTO likes VALUES ('cascade-spot', 'restricted-liker', NOW())")
        .execute(&db)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO replies
            (id, spot_id, author_id, author_name, body, created_at)
         VALUES ('cascade-reply', 'cascade-spot', 'restricted-liker',
                 'Restricted liker', 'Reply', NOW())",
    )
    .execute(&db)
    .await
    .unwrap();
    let activation_id = seed_direct_activation(&db, "restricted-liker", "cascade").await;
    sqlx::query(
        "UPDATE user_account_states SET active_restriction_action_id = $2, updated_at = NOW()
         WHERE user_id = $1",
    )
    .bind("restricted-liker")
    .bind(activation_id)
    .execute(&db)
    .await
    .unwrap();
    let direct_delete = sqlx::query("DELETE FROM replies WHERE id = 'cascade-reply'")
        .execute(&db)
        .await;
    assert!(matches!(
        direct_delete.map_err(map_account_write_error),
        Err(ApiError::AccountRestricted(_))
    ));

    let state = test_state(db);
    assert_eq!(
        delete_spot(
            State(state.clone()),
            Extension(UserId("spot-owner".into())),
            Path("cascade-spot".into()),
        )
        .await
        .unwrap(),
        StatusCode::NO_CONTENT
    );
    let remaining: (i64, i64) = sqlx::query_as(
        "SELECT
            (SELECT COUNT(*) FROM likes WHERE spot_id = 'cascade-spot'),
            (SELECT COUNT(*) FROM replies WHERE id = 'cascade-reply')",
    )
    .fetch_one(&state.db)
    .await
    .unwrap();
    assert_eq!(remaining, (0, 0));
}
