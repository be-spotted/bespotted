use super::*;

fn reply_query() -> Query<ReplyQuery> {
    Query(ReplyQuery {
        limit: None,
        cursor_after: None,
        cursor_id: None,
    })
}

fn feed_query() -> Query<SpotQuery> {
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
}

async fn seed_reply_fixture(db: &PgPool) {
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup,
             author_id, author_name, created_at)
         VALUES ('reply-spot', 52, 21, 'Replies', '', FALSE, 'author', 'Author', NOW())",
    )
    .execute(db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO replies
            (id, spot_id, parent_reply_id, author_id, author_name, body, created_at)
         VALUES
            ('root-a', 'reply-spot', NULL, 'a', 'A', 'Root A', NOW()),
            ('child-a', 'reply-spot', 'root-a', 'a2', 'A2', 'Child A', NOW()),
            ('root-b', 'reply-spot', NULL, 'b', 'B', 'Root B', NOW()),
            ('child-b', 'reply-spot', 'root-b', 'b2', 'B2', 'Child B', NOW())",
    )
    .execute(db)
    .await
    .unwrap();
    for (id, target) in [("root-report", "root-a"), ("child-report", "child-b")] {
        sqlx::query(
            "INSERT INTO reports
                (id, reporter_user_id, target_type, target_id, reason, status, created_at)
             VALUES ($1, $2, 'reply', $3, 'reason', 'reviewing', NOW())",
        )
        .bind(id)
        .bind(format!("reporter-{id}"))
        .bind(target)
        .execute(db)
        .await
        .unwrap();
    }
}

async fn hide_report(state: AppState, report_id: &str) -> Result<Response, ApiError> {
    review_admin_report(
        State(state),
        Extension(UserId("admin".into())),
        Path(report_id.into()),
        Json(ReviewReportInput {
            status: "actioned".into(),
            note: Some("confirmed violation".into()),
            action: Some("hide_target".into()),
            notify_author: None,
            rule: Some("spam".into()),
            legal_basis: None,
        }),
    )
    .await
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn hide_root_and_child_reply_then_restore_without_rewriting_report_history() {
    let db = setup_test_db().await;
    seed_reply_fixture(&db).await;
    let state = test_state(db);

    hide_report(state.clone(), "root-report").await.unwrap();
    let after_root = list_replies(
        State(state.clone()),
        Extension(UserId("viewer".into())),
        Path("reply-spot".into()),
        reply_query(),
    )
    .await
    .unwrap()
    .0;
    assert_eq!(
        after_root
            .iter()
            .map(|reply| reply.id.as_str())
            .collect::<Vec<_>>(),
        ["root-b", "child-b"]
    );
    let feed = list_spots(
        State(state.clone()),
        Extension(UserId("viewer".into())),
        feed_query(),
    )
    .await
    .unwrap()
    .0;
    assert_eq!(feed[0].replies_count, 2);
    assert!(matches!(
        toggle_reply_like(
            State(state.clone()),
            Extension(UserId("viewer".into())),
            Path("root-a".into()),
        )
        .await,
        Err(ApiError::NotFound(_))
    ));
    let owner_export =
        export_current_user_data(State(state.clone()), Extension(UserId("a".into())))
            .await
            .unwrap()
            .0;
    assert_eq!(owner_export["replies"].as_array().unwrap().len(), 1);

    let denied = restore_moderation_target(
        State(state.clone()),
        Extension(UserId("viewer".into())),
        Json(RestoreModerationTargetInput {
            target_type: "reply".into(),
            target_id: "root-a".into(),
            note: "appeal accepted".into(),
        }),
    )
    .await;
    assert!(matches!(denied, Err(ApiError::Forbidden(_))));
    let restored = restore_moderation_target(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Json(RestoreModerationTargetInput {
            target_type: "reply".into(),
            target_id: "root-a".into(),
            note: "appeal accepted".into(),
        }),
    )
    .await
    .unwrap();
    assert_eq!(restored.headers()[header::CACHE_CONTROL], "no-store");
    let history: (String, i64, i64) = sqlx::query_as(
        "SELECT
            (SELECT status FROM reports WHERE id = 'root-report'),
            (SELECT COUNT(*) FROM moderation_actions WHERE target_id = 'root-a'),
            (SELECT COUNT(*) FROM replies
             WHERE id IN ('root-a', 'child-a') AND moderation_hidden_at IS NULL)",
    )
    .fetch_one(&state.db)
    .await
    .unwrap();
    assert_eq!(history, ("actioned".into(), 2, 2));

    hide_report(state.clone(), "child-report").await.unwrap();
    let after_child = list_replies(
        State(state.clone()),
        Extension(UserId("viewer".into())),
        Path("reply-spot".into()),
        reply_query(),
    )
    .await
    .unwrap()
    .0;
    assert_eq!(
        after_child
            .iter()
            .map(|reply| reply.id.as_str())
            .collect::<Vec<_>>(),
        ["root-a", "child-a", "root-b"]
    );
    let feed = list_spots(
        State(state),
        Extension(UserId("viewer".into())),
        feed_query(),
    )
    .await
    .unwrap()
    .0;
    assert_eq!(feed[0].replies_count, 3);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn actioned_requires_exact_action_and_rejects_user_targets() {
    let db = setup_test_db().await;
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup,
             author_id, author_name, created_at)
         VALUES ('guard-spot', 1, 2, 'Guard', '', FALSE, 'author', 'Author', NOW())",
    )
    .execute(&db)
    .await
    .unwrap();
    for (id, target_type, target_id) in [
        ("spot-guard", "spot", "guard-spot"),
        ("user-guard", "user", "user-target"),
    ] {
        sqlx::query(
            "INSERT INTO reports
                (id, reporter_user_id, target_type, target_id, reason, status, created_at)
             VALUES ($1, $2, $3, $4, 'reason', 'reviewing', NOW())",
        )
        .bind(id)
        .bind(format!("reporter-{id}"))
        .bind(target_type)
        .bind(target_id)
        .execute(&db)
        .await
        .unwrap();
    }
    let state = test_state(db);

    for action in [None, Some("delete_target".to_string())] {
        let result = review_admin_report(
            State(state.clone()),
            Extension(UserId("admin".into())),
            Path("spot-guard".into()),
            Json(ReviewReportInput {
                status: "actioned".into(),
                note: Some("attempt".into()),
                action,
                notify_author: None,
                rule: None,
                legal_basis: None,
            }),
        )
        .await;
        assert!(matches!(result, Err(ApiError::Conflict(_))));
    }
    let user_result = hide_report(state.clone(), "user-guard").await;
    assert!(matches!(user_result, Err(ApiError::Conflict(_))));
    let unchanged: (String, String, i64) = sqlx::query_as(
        "SELECT
            (SELECT status FROM reports WHERE id = 'spot-guard'),
            (SELECT status FROM reports WHERE id = 'user-guard'),
            (SELECT COUNT(*) FROM moderation_actions)",
    )
    .fetch_one(&state.db)
    .await
    .unwrap();
    assert_eq!(unchanged, ("reviewing".into(), "reviewing".into(), 0));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn concurrent_actioned_transition_creates_exactly_one_hide_action() {
    let db = setup_test_db().await;
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup,
             author_id, author_name, created_at)
         VALUES ('race-spot', 1, 2, 'Race', '', FALSE, 'author', 'Author', NOW())",
    )
    .execute(&db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO reports
            (id, reporter_user_id, target_type, target_id, reason, status, created_at)
         VALUES ('race-report', 'reporter', 'spot', 'race-spot', 'reason', 'reviewing', NOW())",
    )
    .execute(&db)
    .await
    .unwrap();
    let state = test_state(db);

    let (first, second) = tokio::join!(
        hide_report(state.clone(), "race-report"),
        hide_report(state.clone(), "race-report")
    );
    assert_ne!(first.is_ok(), second.is_ok());
    let failed = if first.is_err() { first } else { second };
    assert!(matches!(failed, Err(ApiError::Conflict(_))));
    let result: (String, i64, bool) = sqlx::query_as(
        "SELECT
            (SELECT status FROM reports WHERE id = 'race-report'),
            (SELECT COUNT(*) FROM moderation_actions WHERE report_id = 'race-report'),
            (SELECT moderation_hidden_at IS NOT NULL FROM spots WHERE id = 'race-spot')",
    )
    .fetch_one(&state.db)
    .await
    .unwrap();
    assert_eq!(result, ("actioned".into(), 1, true));
}
