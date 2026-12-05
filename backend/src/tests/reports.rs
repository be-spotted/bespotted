use super::*;

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn create_report_rejects_unknown_target_type() {
    let db = setup_test_db().await;
    let result = create_report(
        State(test_state(db)),
        Extension(UserId("reporter".to_string())),
        Json(NewReport {
            target_type: "page".to_string(),
            target_id: "home".to_string(),
            reason: "powód".to_string(),
            details: None,
            illegal: None,
            good_faith: None,
        }),
    )
    .await;

    assert!(matches!(result, Err(ApiError::BadRequest(_))));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn create_report_rejects_missing_user() {
    let db = setup_test_db().await;
    let result = create_report(
        State(test_state(db)),
        Extension(UserId("reporter".to_string())),
        Json(NewReport {
            target_type: "user".to_string(),
            target_id: "missing-user".to_string(),
            reason: "Podszywanie się".to_string(),
            details: None,
            illegal: None,
            good_faith: None,
        }),
    )
    .await;

    assert!(matches!(result, Err(ApiError::NotFound(_))));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn create_report_for_spot_persists_row() {
    let db = setup_test_db().await;
    sqlx::query(
        "INSERT INTO spots (id, latitude, longitude, caption, topics, is_meetup, meetup_at, image_url, author_id, author_name, author_avatar, created_at)
         VALUES ('spot-1', 1.0, 2.0, 'Test spot', '', FALSE, NULL, NULL, 'author', 'Autor', NULL, '2026-07-01T00:00:00Z')",
    )
    .execute(&db)
    .await
    .expect("Could not seed spot");

    let state = test_state(db);
    let result = create_report(
        State(state.clone()),
        Extension(UserId("reporter".to_string())),
        Json(NewReport {
            target_type: "spot".to_string(),
            target_id: "spot-1".to_string(),
            reason: "nieodpowiedni".to_string(),
            details: None,
            illegal: None,
            good_faith: None,
        }),
    )
    .await
    .expect("Report should be accepted");

    assert_eq!(result.0, StatusCode::CREATED);
    assert_eq!(result.1.0["duplicate"], false);

    let persisted: (String, String) =
        sqlx::query_as("SELECT status, reason FROM reports WHERE id = $1")
            .bind(result.1.0["id"].as_str().unwrap())
            .fetch_one(&state.db)
            .await
            .unwrap();
    assert_eq!(persisted, ("pending".into(), "nieodpowiedni".into()));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn active_report_deduplication_is_atomic_and_allows_new_report_after_resolution() {
    let db = setup_test_db().await;
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, author_id, author_name, created_at)
         VALUES ('dedupe-target', 1, 2, 'Target', '', FALSE, 'author', 'Author', NOW())",
    )
    .execute(&db)
    .await
    .unwrap();
    let state = test_state(db);
    let submit = |state: AppState, reason: &str| {
        let reason = reason.to_owned();
        async move {
            create_report(
                State(state),
                Extension(UserId("same-reporter".into())),
                Json(NewReport {
                    target_type: "spot".into(),
                    target_id: "dedupe-target".into(),
                    reason,
                    details: None,
                    illegal: None,
                    good_faith: None,
                }),
            )
            .await
            .unwrap()
        }
    };

    let (first, second) = tokio::join!(
        submit(state.clone(), "first reason"),
        submit(state.clone(), "second reason")
    );
    let statuses = [first.0, second.0];
    assert!(statuses.contains(&StatusCode::CREATED));
    assert!(statuses.contains(&StatusCode::OK));
    assert_eq!(first.1.0["id"], second.1.0["id"]);
    assert_ne!(first.1.0["duplicate"], second.1.0["duplicate"]);

    let active_count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM reports
         WHERE reporter_user_id = 'same-reporter'
           AND target_type = 'spot'
           AND target_id = 'dedupe-target'
           AND status IN ('pending', 'reviewing')",
    )
    .fetch_one(&state.db)
    .await
    .unwrap();
    assert_eq!(active_count, 1);

    sqlx::query(
        "UPDATE reports SET status='dismissed', reviewer_note='resolved', reviewed_at=NOW()
         WHERE id=$1",
    )
    .bind(first.1.0["id"].as_str().unwrap())
    .execute(&state.db)
    .await
    .unwrap();
    let third = submit(state.clone(), "new incident").await;
    assert_eq!(third.0, StatusCode::CREATED);
    assert_ne!(third.1.0["id"], first.1.0["id"]);

    let total_count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM reports")
        .fetch_one(&state.db)
        .await
        .unwrap();
    assert_eq!(total_count, 2);
}

async fn submit_report(
    state: AppState,
    reporter: &str,
    target_type: &str,
    target_id: &str,
) -> Result<(StatusCode, Json<Value>), ApiError> {
    create_report(
        State(state),
        Extension(UserId(reporter.into())),
        Json(NewReport {
            target_type: target_type.into(),
            target_id: target_id.into(),
            reason: "policy concern".into(),
            details: None,
            illegal: None,
            good_faith: None,
        }),
    )
    .await
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn reporting_spots_requires_real_viewer_visibility_without_existence_oracle() {
    let db = setup_test_db().await;
    for user_id in ["reporter", "author", "restricted-author"] {
        register_authenticated_account(&db, user_id).await.unwrap();
    }
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, author_id,
             author_name, created_at, expires_at, visibility)
         VALUES
            ('expired', 1, 2, 'Expired', '', FALSE, 'author', 'Author', NOW(), NOW() - INTERVAL '1 second', 'public'),
            ('followers-only', 1, 2, 'Private', '', FALSE, 'author', 'Author', NOW(), NOW() + INTERVAL '1 day', 'followers'),
            ('blocked', 1, 2, 'Blocked', '', FALSE, 'author', 'Author', NOW(), NOW() + INTERVAL '1 day', 'public'),
            ('restricted-spot', 1, 2, 'Restricted', '', FALSE, 'restricted-author', 'Restricted', NOW(), NOW() + INTERVAL '1 day', 'public')",
    )
    .execute(&db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO blocks (blocker_id, blocked_id, created_at)
         VALUES ('author', 'reporter', NOW())",
    )
    .execute(&db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO account_moderation_actions
            (id, action_type, target_user_id, report_id, actor_user_id, reason, note, rule)
         VALUES ('report-proposal', 'propose_restriction', 'restricted-author',
                 'historic-report', 'admin', 'reason', 'note', 'threats_harassment')",
    )
    .execute(&db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO account_moderation_actions
            (id, action_type, target_user_id, report_id, actor_user_id,
             reason, note, related_action_id, rule)
         VALUES ('report-activation', 'activate_restriction', 'restricted-author',
                 'historic-report', 'admin2', 'reason', 'note', 'report-proposal', 'threats_harassment')",
    )
    .execute(&db)
    .await
    .unwrap();
    sqlx::query(
        "UPDATE user_account_states
         SET active_restriction_action_id = 'report-activation', updated_at = NOW()
         WHERE user_id = 'restricted-author'",
    )
    .execute(&db)
    .await
    .unwrap();
    let state = test_state(db);

    for target_id in [
        "expired",
        "followers-only",
        "blocked",
        "restricted-spot",
        "missing",
    ] {
        let result = submit_report(state.clone(), "reporter", "spot", target_id).await;
        assert!(
            matches!(result, Err(ApiError::NotFound(_))),
            "{target_id} must look unavailable"
        );
    }

    sqlx::query("DELETE FROM blocks WHERE blocker_id = 'author' AND blocked_id = 'reporter'")
        .execute(&state.db)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO follows (follower_id, following_id, created_at)
         VALUES ('reporter', 'author', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();
    assert_eq!(
        submit_report(state, "reporter", "spot", "followers-only")
            .await
            .unwrap()
            .0,
        StatusCode::CREATED
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn reporting_reply_requires_visible_spot_root_and_reply_authors() {
    let db = setup_test_db().await;
    for user_id in ["reporter", "spot-author", "root-author", "child-author"] {
        register_authenticated_account(&db, user_id).await.unwrap();
    }
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, author_id,
             author_name, created_at, expires_at, visibility)
         VALUES ('reply-visibility', 1, 2, 'Private', '', FALSE, 'spot-author',
                 'Spot author', NOW(), NOW() + INTERVAL '1 day', 'followers')",
    )
    .execute(&db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO replies
            (id, spot_id, parent_reply_id, author_id, author_name, body, created_at)
         VALUES
            ('visible-root', 'reply-visibility', NULL, 'root-author', 'Root', 'Root', NOW()),
            ('visible-child', 'reply-visibility', 'visible-root', 'child-author', 'Child', 'Child', NOW())",
    )
    .execute(&db)
    .await
    .unwrap();
    let state = test_state(db);
    assert!(matches!(
        submit_report(state.clone(), "reporter", "reply", "visible-child").await,
        Err(ApiError::NotFound(_))
    ));

    sqlx::query(
        "INSERT INTO follows (follower_id, following_id, created_at)
         VALUES ('reporter', 'spot-author', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO blocks (blocker_id, blocked_id, created_at)
         VALUES ('root-author', 'reporter', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();
    assert!(matches!(
        submit_report(state.clone(), "reporter", "reply", "visible-child").await,
        Err(ApiError::NotFound(_))
    ));
    sqlx::query("DELETE FROM blocks WHERE blocker_id = 'root-author'")
        .execute(&state.db)
        .await
        .unwrap();
    assert_eq!(
        submit_report(state, "reporter", "reply", "visible-child")
            .await
            .unwrap()
            .0,
        StatusCode::CREATED
    );
}
