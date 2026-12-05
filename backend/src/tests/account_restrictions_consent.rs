use super::*;
use axum::body::to_bytes;

async fn seed_user_report(db: &PgPool, report_id: &str, target: &str) {
    register_authenticated_account(db, target).await.unwrap();
    seed_user_profile(db, target, "Banned user").await;
    sqlx::query(
        "INSERT INTO reports
            (id, reporter_user_id, target_type, target_id, reason, status,
             reviewer_user_id, created_at, updated_at)
         VALUES ($1, 'reporter', 'user', $2, 'policy report', 'reviewing', 'admin', NOW(), NOW())",
    )
    .bind(report_id)
    .bind(target)
    .execute(db)
    .await
    .unwrap();
}

async fn restrict(db: &PgPool, report_id: &str) {
    let proposal = propose_restriction(
        db,
        report_id,
        "admin",
        "policy match",
        "evidence",
        &test_ban_ground(),
    )
    .await
    .unwrap();
    resolve_restriction_proposal(db, &proposal.id, "admin2", "approved", true)
        .await
        .unwrap();
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn banned_account_can_withdraw_analytics_consent_but_not_grant_it() {
    let db = setup_test_db().await;
    seed_user_report(&db, "consent-report", "consent-target").await;
    let user = || Extension(UserId("consent-target".to_string()));
    let state = test_state(db.clone());
    let _ = accept_legal(
        State(state.clone()),
        user(),
        Json(LegalAcceptanceInput {
            legal_version: Some(CURRENT_LEGAL_VERSION.to_string()),
            privacy_version: Some(CURRENT_PRIVACY_VERSION.to_string()),
            age_confirmed: true,
            minimum_age: Some(CURRENT_MINIMUM_AGE),
            locale: Some("pl".to_string()),
            analytics_consent: Some(true),
        }),
    )
    .await
    .unwrap();
    restrict(&db, "consent-report").await;

    let withdrawn = set_analytics_consent(
        State(state.clone()),
        user(),
        Json(AnalyticsConsentInput { granted: false }),
    )
    .await
    .unwrap();
    assert_eq!(withdrawn.0["analyticsConsent"].as_bool(), Some(false));

    let granted = set_analytics_consent(
        State(state),
        user(),
        Json(AnalyticsConsentInput { granted: true }),
    )
    .await;
    assert!(matches!(granted, Err(ApiError::AccountRestricted(_))));

    let stored: bool = sqlx::query_scalar(
        "SELECT analytics_consent FROM legal_acceptances WHERE user_id = 'consent-target'",
    )
    .fetch_one(&db)
    .await
    .unwrap();
    assert!(!stored);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn account_pending_deletion_is_not_shown_as_banned() {
    let db = setup_test_db().await;
    seed_user_report(&db, "deleting-report", "deleting-target").await;
    sqlx::query(
        "INSERT INTO account_deletion_requests
            (user_id, requested_at, attempts, next_attempt_at)
         VALUES ('deleting-target', NOW(), 0, NOW())",
    )
    .execute(&db)
    .await
    .unwrap();

    let mut state = test_state(db);
    state.admin_user_ids = Arc::new(HashSet::from(["admin".to_string()]));
    let queue = list_admin_reports(
        State(state),
        Extension(UserId("admin".into())),
        Query(AdminReportQuery {
            status: Some("reviewing".into()),
            limit: None,
            cursor_priority: None,
            cursor_after: None,
            cursor_id: None,
        }),
    )
    .await
    .unwrap();
    let bytes = to_bytes(queue.into_body(), 64 * 1024).await.unwrap();
    let items: Value = serde_json::from_slice(&bytes).unwrap();
    assert_eq!(items[0]["id"], "deleting-report");
    assert_eq!(items[0]["targetAuthorRestricted"], false);
}
