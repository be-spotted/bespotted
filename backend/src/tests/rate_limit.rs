use super::*;

#[test]
fn rate_limit_bypass_list_is_exact_and_ignores_empty_values() {
    let ids = rate_limit_bypass_user_ids(" user_one, user_two ,,user_one ");
    assert_eq!(ids.len(), 2);
    assert!(ids.contains("user_one"));
    assert!(ids.contains("user_two"));
    assert!(!ids.contains("user"));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn action_rate_limit_is_scoped_and_persistent() {
    let db = setup_test_db().await;
    let window = ChronoDuration::minutes(10);

    enforce_action_rate_limit(&db, "user-a", REPORT_ACTION, 2, window)
        .await
        .unwrap();
    enforce_action_rate_limit(&db, "user-a", REPORT_ACTION, 2, window)
        .await
        .unwrap();
    let limited = enforce_action_rate_limit(&db, "user-a", REPORT_ACTION, 2, window).await;
    assert!(matches!(limited, Err(ApiError::TooManyRequests(_))));

    enforce_action_rate_limit(&db, "user-a", FOLLOW_ACTION, 2, window)
        .await
        .expect("Different action should have a separate bucket");
    enforce_action_rate_limit(&db, "user-b", REPORT_ACTION, 2, window)
        .await
        .expect("Different user should have a separate bucket");

    let stored: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM rate_limit_events WHERE user_id = 'user-a' AND action = $1",
    )
    .bind(REPORT_ACTION)
    .fetch_one(&db)
    .await
    .unwrap();
    assert_eq!(stored, 2);
}
