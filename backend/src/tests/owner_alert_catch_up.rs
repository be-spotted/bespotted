use super::owner_alert_support::*;
use super::*;

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_collapsed_report_gets_one_catch_up_alert_and_never_repeats() {
    let state = test_state(setup_test_db().await);
    seed_reportable_user(&state.db).await;
    assert_eq!(report_as(&state, "reporter-1").await, StatusCode::CREATED);
    age_alerts(&state.db, 20).await;
    sqlx::query("UPDATE reports SET created_at = NOW() - INTERVAL '21 minutes'")
        .execute(&state.db)
        .await
        .unwrap();
    assert_eq!(report_as(&state, "reporter-2").await, StatusCode::CREATED);
    assert_eq!(report_as(&state, "reporter-3").await, StatusCode::CREATED);
    assert_eq!(
        alert_count(&state.db, "admin", "operator_report").await,
        2,
        "the old alert no longer blocks, so the second report alerts normally"
    );

    // Third report collapsed into the second alert; age it so only a catch-up helps.
    sqlx::query(
        "UPDATE notifications SET created_at = NOW() - INTERVAL '20 minutes'
         WHERE spot_id IS NULL",
    )
    .execute(&state.db)
    .await
    .unwrap();
    sqlx::query("UPDATE reports SET created_at = NOW() - INTERVAL '10 minutes' WHERE reporter_user_id = 'reporter-3'")
        .execute(&state.db)
        .await
        .unwrap();
    sqlx::query("UPDATE reports SET created_at = NOW() - INTERVAL '25 minutes' WHERE reporter_user_id <> 'reporter-3'")
        .execute(&state.db)
        .await
        .unwrap();

    run_operator_alert_maintenance(&state).await.unwrap();
    for admin in ["admin", "admin2", "admin3"] {
        assert_eq!(
            alert_count(&state.db, admin, "operator_report").await,
            3,
            "{admin} gets one catch-up alert for the collapsed report"
        );
    }
    let after_first = 3;

    run_operator_alert_maintenance(&state).await.unwrap();
    assert_eq!(
        alert_count(&state.db, "admin", "operator_report").await,
        after_first,
        "a fresh alert blocks a second catch-up"
    );

    age_alerts(&state.db, 20).await;
    sqlx::query("UPDATE reports SET created_at = NOW() - INTERVAL '1 hour'")
        .execute(&state.db)
        .await
        .unwrap();
    run_operator_alert_maintenance(&state).await.unwrap();
    assert_eq!(
        alert_count(&state.db, "admin", "operator_report").await,
        after_first,
        "pending items older than the newest alert never alert again"
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn catch_up_covers_a_report_collapsed_behind_an_unread_alert() {
    let state = test_state(setup_test_db().await);
    seed_reportable_user(&state.db).await;
    feedback_as(&state, "author-1").await;
    feedback_as(&state, "author-2").await;
    assert_eq!(
        alert_count(&state.db, "admin", "operator_feedback").await,
        1
    );

    sqlx::query("UPDATE notifications SET created_at = NOW() - INTERVAL '16 minutes'")
        .execute(&state.db)
        .await
        .unwrap();
    sqlx::query("UPDATE feedback_items SET created_at = NOW() - INTERVAL '20 minutes' WHERE user_id = 'author-1'")
        .execute(&state.db)
        .await
        .unwrap();
    sqlx::query("UPDATE feedback_items SET created_at = NOW() - INTERVAL '10 minutes' WHERE user_id = 'author-2'")
        .execute(&state.db)
        .await
        .unwrap();

    run_operator_alert_maintenance(&state).await.unwrap();
    for admin in ["admin", "admin2", "admin3"] {
        assert_eq!(alert_count(&state.db, admin, "operator_feedback").await, 2);
    }
    assert_eq!(
        alert_count(&state.db, "admin", "operator_report").await,
        0,
        "no pending reports, no report alert"
    );

    sqlx::query("UPDATE feedback_items SET status = 'reviewing'")
        .execute(&state.db)
        .await
        .unwrap();
    age_alerts(&state.db, 30).await;
    run_operator_alert_maintenance(&state).await.unwrap();
    assert_eq!(
        alert_count(&state.db, "admin", "operator_feedback").await,
        2
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn catch_up_skips_the_sender_and_maintenance_prunes_old_read_alerts() {
    let state = test_state(setup_test_db().await);
    feedback_as(&state, "admin2").await;
    age_alerts(&state.db, 20).await;
    sqlx::query("UPDATE feedback_items SET created_at = NOW() - INTERVAL '5 minutes'")
        .execute(&state.db)
        .await
        .unwrap();
    run_operator_alert_maintenance(&state).await.unwrap();
    assert_eq!(
        alert_count(&state.db, "admin", "operator_feedback").await,
        2
    );
    assert_eq!(
        alert_count(&state.db, "admin2", "operator_feedback").await,
        0
    );

    sqlx::query(
        "UPDATE notifications SET read_at = NOW() - INTERVAL '31 days'
         WHERE user_id = 'admin' AND created_at < NOW() - INTERVAL '10 minutes'",
    )
    .execute(&state.db)
    .await
    .unwrap();
    sqlx::query("UPDATE feedback_items SET status = 'resolved'")
        .execute(&state.db)
        .await
        .unwrap();
    run_operator_alert_maintenance(&state).await.unwrap();
    assert_eq!(
        alert_count(&state.db, "admin", "operator_feedback").await,
        1
    );
    assert_eq!(
        alert_count(&state.db, "admin3", "operator_feedback").await,
        2
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_stuck_lock_never_holds_up_the_request_and_catch_up_recovers() {
    let state = test_state(setup_test_db().await);
    seed_reportable_user(&state.db).await;
    let mut holder = state.db.begin().await.unwrap();
    sqlx::query(
        "SELECT pg_advisory_xact_lock(hashtextextended('operator_alert:operator_report', 0))",
    )
    .execute(&mut *holder)
    .await
    .unwrap();

    let status = tokio::time::timeout(StdDuration::from_secs(2), report_as(&state, "reporter-1"))
        .await
        .expect("the report must not wait for the alert lock");
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(alert_count(&state.db, "admin", "operator_report").await, 0);

    holder.rollback().await.unwrap();
    run_operator_alert_maintenance(&state).await.unwrap();
    assert_eq!(alert_count(&state.db, "admin", "operator_report").await, 1);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn deleted_admins_get_no_alerts_and_system_is_not_an_account() {
    let state = test_state(setup_test_db().await);
    seed_current_legal_acceptance(&state.db, "member").await;
    seed_reportable_user(&state.db).await;
    sqlx::query("INSERT INTO account_deletion_requests (user_id) VALUES ('admin2')")
        .execute(&state.db)
        .await
        .unwrap();
    assert_eq!(report_as(&state, "reporter-1").await, StatusCode::CREATED);
    assert_eq!(alert_count(&state.db, "admin2", "operator_report").await, 0);
    assert_eq!(alert_count(&state.db, "admin", "operator_report").await, 1);
    age_alerts(&state.db, 20).await;
    sqlx::query("UPDATE reports SET created_at = NOW() - INTERVAL '1 minute'")
        .execute(&state.db)
        .await
        .unwrap();
    run_operator_alert_maintenance(&state).await.unwrap();
    assert_eq!(alert_count(&state.db, "admin2", "operator_report").await, 0);

    seed_user_profile(&state.db, "member", "Member").await;
    let follow = follow_user(
        State(state.clone()),
        Extension(UserId("member".into())),
        Path("system".into()),
    )
    .await;
    assert!(matches!(follow, Err(ApiError::NotFound(_))));
    let block = block_user(
        State(state.clone()),
        Extension(UserId("member".into())),
        Path("system".into()),
    )
    .await;
    assert!(matches!(block, Err(ApiError::NotFound(_))));
    let report = create_report(
        State(state.clone()),
        Extension(UserId("member".into())),
        Json(NewReport {
            target_type: "user".into(),
            target_id: "system".into(),
            reason: "x".into(),
            details: None,
            illegal: None,
            good_faith: None,
        }),
    )
    .await;
    assert!(report.is_err());
    let mut transaction = state.db.begin().await.unwrap();
    let moderation = ensure_known_account_for_moderation(&mut transaction, "system").await;
    assert!(matches!(moderation, Err(ApiError::NotFound(_))));
}
