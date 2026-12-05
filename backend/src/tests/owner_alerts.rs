use super::owner_alert_support::*;
use super::*;

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_new_report_alerts_every_admin_once_without_any_content() {
    let state = test_state(setup_test_db().await);
    seed_reportable_user(&state.db).await;

    assert_eq!(report_as(&state, "reporter-1").await, StatusCode::CREATED);

    assert_eq!(
        alert_users(&state.db, "operator_report").await,
        ["admin", "admin2", "admin3"]
    );
    assert_eq!(
        count(
            &state.db,
            "SELECT COUNT(*) FROM notifications WHERE user_id NOT LIKE 'admin%'"
        )
        .await,
        0
    );
    let rows: Vec<String> = sqlx::query_scalar("SELECT to_jsonb(n)::text FROM notifications n")
        .fetch_all(&state.db)
        .await
        .unwrap();
    for row in rows {
        for secret in ["reporter-1", "reported-user", SECRET_REASON, "Reported"] {
            assert!(!row.contains(secret), "{secret} leaked into {row}");
        }
    }

    let owner = list_for(&state, "admin", true).await;
    assert_eq!(owner.len(), 1);
    assert_eq!(owner[0].kind, "operator_report");
    assert!(owner[0].spot.is_none() && owner[0].spot_id.is_none());
    let serialized = serde_json::to_string(&owner[0]).unwrap();
    for secret in ["reporter-1", "reported-user", SECRET_REASON] {
        assert!(!serialized.contains(secret));
    }
    assert!(list_for(&state, "admin", false).await.is_empty());
    assert!(list_for(&state, "reporter-1", true).await.is_empty());
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn feedback_alerts_admins_but_not_its_author_or_other_users() {
    let state = test_state(setup_test_db().await);

    feedback_as(&state, "admin2").await;

    assert_eq!(
        alert_users(&state.db, "operator_feedback").await,
        ["admin", "admin3"]
    );
    let rows: Vec<String> = sqlx::query_scalar("SELECT to_jsonb(n)::text FROM notifications n")
        .fetch_all(&state.db)
        .await
        .unwrap();
    for row in rows {
        assert!(!row.contains(SECRET_MESSAGE) && !row.contains("admin2"));
    }
    assert!(list_for(&state, "someone-else", true).await.is_empty());
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn duplicate_reports_and_floods_do_not_multiply_alerts() {
    let state = test_state(setup_test_db().await);
    seed_reportable_user(&state.db).await;

    assert_eq!(report_as(&state, "reporter-1").await, StatusCode::CREATED);
    assert_eq!(report_as(&state, "reporter-1").await, StatusCode::OK);
    assert_eq!(report_as(&state, "reporter-2").await, StatusCode::CREATED);
    assert_eq!(report_as(&state, "reporter-3").await, StatusCode::CREATED);
    assert_eq!(alert_users(&state.db, "operator_report").await.len(), 3);

    sqlx::query("UPDATE notifications SET read_at = NOW() WHERE user_id = 'admin'")
        .execute(&state.db)
        .await
        .unwrap();
    assert_eq!(report_as(&state, "reporter-4").await, StatusCode::CREATED);
    assert_eq!(
        count(
            &state.db,
            "SELECT COUNT(*) FROM notifications WHERE user_id = 'admin'"
        )
        .await,
        2,
        "a read alert must not hide the next one"
    );
    assert_eq!(
        count(
            &state.db,
            "SELECT COUNT(*) FROM notifications WHERE user_id = 'admin2'"
        )
        .await,
        1
    );

    sqlx::query("UPDATE notifications SET created_at = NOW() - INTERVAL '20 minutes'")
        .execute(&state.db)
        .await
        .unwrap();
    assert_eq!(report_as(&state, "reporter-5").await, StatusCode::CREATED);
    assert_eq!(
        count(
            &state.db,
            "SELECT COUNT(*) FROM notifications WHERE user_id = 'admin2'"
        )
        .await,
        2,
        "an old unread alert does not suppress a new one"
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn an_admin_reporting_does_not_alert_themselves_and_no_admins_means_no_alerts() {
    let mut state = test_state(setup_test_db().await);
    seed_reportable_user(&state.db).await;
    assert_eq!(report_as(&state, "admin").await, StatusCode::CREATED);
    assert_eq!(
        alert_users(&state.db, "operator_report").await,
        ["admin2", "admin3"]
    );

    state.admin_user_ids = Arc::new(HashSet::new());
    feedback_as(&state, "user").await;
    assert!(alert_users(&state.db, "operator_feedback").await.is_empty());
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM feedback_items").await,
        1
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_failing_alert_insert_never_fails_the_report_or_the_feedback() {
    let state = test_state(setup_test_db().await);
    seed_reportable_user(&state.db).await;
    sqlx::query(
        "ALTER TABLE notifications ADD CONSTRAINT alerts_always_fail
         CHECK (kind NOT IN ('operator_report', 'operator_feedback'))",
    )
    .execute(&state.db)
    .await
    .unwrap();

    assert_eq!(report_as(&state, "reporter-1").await, StatusCode::CREATED);
    feedback_as(&state, "author").await;

    assert_eq!(count(&state.db, "SELECT COUNT(*) FROM reports").await, 1);
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM feedback_items").await,
        1
    );
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM notifications").await,
        0
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn only_operator_alerts_may_lack_a_spot() {
    let state = test_state(setup_test_db().await);
    let followed_without_spot = sqlx::query(
        "INSERT INTO notifications (id, user_id, actor_id, spot_id, kind, created_at)
         VALUES ('n1', 'u', 'a', NULL, 'followed_spot', NOW())",
    )
    .execute(&state.db)
    .await;
    assert!(followed_without_spot.is_err());
    sqlx::query(
        "INSERT INTO spots (id, latitude, longitude, caption, topics, is_meetup,
                            author_id, author_name, created_at)
         VALUES ('s1', 52.0, 21.0, 'x', '', FALSE, 'a', 'A', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();
    let operator_with_spot = sqlx::query(
        "INSERT INTO notifications (id, user_id, actor_id, spot_id, kind, created_at)
         VALUES ('n2', 'u', 'a', 's1', 'operator_report', NOW())",
    )
    .execute(&state.db)
    .await;
    assert!(operator_with_spot.is_err());
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn forty_concurrent_reports_create_exactly_one_alert_per_admin() {
    let state = test_state(setup_test_db().await);
    seed_reportable_user(&state.db).await;
    let tasks: Vec<_> = (0..40)
        .map(|index| {
            let state = state.clone();
            tokio::spawn(async move { report_as(&state, &format!("reporter-{index}")).await })
        })
        .collect();
    for task in tasks {
        assert_eq!(task.await.unwrap(), StatusCode::CREATED);
    }
    for admin in ["admin", "admin2", "admin3"] {
        assert_eq!(alert_count(&state.db, admin, "operator_report").await, 1);
    }
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn loading_an_inbox_tab_marks_only_that_kinds_alerts_read() {
    let state = test_state(setup_test_db().await);
    seed_reportable_user(&state.db).await;
    report_as(&state, "reporter-1").await;
    feedback_as(&state, "author").await;

    let unread = |kind: &'static str, user: &'static str| {
        let db = state.db.clone();
        async move {
            sqlx::query_scalar::<_, i64>(
                "SELECT COUNT(*) FROM notifications
                 WHERE user_id = $1 AND kind = $2 AND read_at IS NULL",
            )
            .bind(user)
            .bind(kind)
            .fetch_one(&db)
            .await
            .unwrap()
        }
    };

    let denied = list_admin_reports(
        State(state.clone()),
        Extension(UserId("reporter-1".into())),
        Query(AdminReportQuery {
            status: None,
            limit: None,
            cursor_priority: None,
            cursor_after: None,
            cursor_id: None,
        }),
    )
    .await;
    assert!(matches!(denied, Err(ApiError::Forbidden(_))));
    assert_eq!(unread("operator_report", "admin").await, 1);

    list_admin_reports(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Query(AdminReportQuery {
            status: Some("dismissed".into()),
            limit: None,
            cursor_priority: None,
            cursor_after: None,
            cursor_id: None,
        }),
    )
    .await
    .unwrap();
    assert_eq!(
        unread("operator_report", "admin").await,
        1,
        "the archive does not show new reports"
    );

    list_admin_reports(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Query(AdminReportQuery {
            status: None,
            limit: None,
            cursor_priority: None,
            cursor_after: None,
            cursor_id: None,
        }),
    )
    .await
    .unwrap();
    assert_eq!(unread("operator_report", "admin").await, 0);
    assert_eq!(unread("operator_feedback", "admin").await, 1);
    assert_eq!(unread("operator_report", "admin2").await, 1);

    list_feedback(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Query(FeedbackQuery {
            status: None,
            limit: None,
        }),
    )
    .await
    .unwrap();
    assert_eq!(unread("operator_feedback", "admin").await, 0);

    assert_eq!(report_as(&state, "reporter-2").await, StatusCode::CREATED);
    assert_eq!(alert_count(&state.db, "admin", "operator_report").await, 2);
    assert_eq!(alert_count(&state.db, "admin2", "operator_report").await, 1);
}
