use super::*;
use std::sync::atomic::{AtomicUsize, Ordering};

async fn clerk_delete_batch_mock(
    State(calls): State<Arc<AtomicUsize>>,
    Path(user_id): Path<String>,
    headers: axum::http::HeaderMap,
) -> StatusCode {
    assert_eq!(
        headers
            .get(header::AUTHORIZATION)
            .and_then(|value| value.to_str().ok()),
        Some("Bearer sk_live_test-account-deletion-secret")
    );
    calls.fetch_add(1, Ordering::SeqCst);
    if user_id == "poison-user" {
        StatusCode::SERVICE_UNAVAILABLE
    } else {
        StatusCode::OK
    }
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn account_deletion_batch_continues_after_one_request_fails() {
    let db = setup_test_db().await;
    let calls = Arc::new(AtomicUsize::new(0));
    let app = Router::new()
        .route(
            "/v1/users/{id}",
            axum::routing::delete(clerk_delete_batch_mock),
        )
        .with_state(calls.clone());
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
        .await
        .expect("Could not bind Clerk mock");
    let address = listener.local_addr().expect("Could not read mock address");
    let server = tokio::spawn(async move {
        axum::serve(listener, app).await.expect("Clerk mock failed");
    });

    let mut state = test_state(db);
    state.clerk_api_base_url = format!("http://{address}/v1");
    state.clerk_secret_key = Some(Arc::from("sk_live_test-account-deletion-secret"));
    sqlx::query(
        "INSERT INTO account_deletion_requests
            (user_id, requested_at, data_deleted_at, identity_deleted_at,
             attempts, next_attempt_at)
         VALUES
            ('poison-user', NOW() - INTERVAL '3 minutes', NOW(), NULL,
             2147483647, NOW()),
            ('healthy-user', NOW() - INTERVAL '2 minutes', NOW(), NULL,
             0, NOW()),
            ('expired-tombstone', NOW() - INTERVAL '2 days',
             NOW() - INTERVAL '2 days', NOW() - INTERVAL '25 hours', 0, NOW())",
    )
    .execute(&state.db)
    .await
    .expect("Could not seed deletion queue");

    let failed_count = process_pending_deletions(&state)
        .await
        .expect("One failed request must not abort the deletion batch");
    assert_eq!(failed_count, 1, "batch failure must remain alertable");

    let healthy_identity_deleted: bool = sqlx::query_scalar(
        "SELECT identity_deleted_at IS NOT NULL
         FROM account_deletion_requests WHERE user_id = 'healthy-user'",
    )
    .fetch_one(&state.db)
    .await
    .unwrap();
    assert!(healthy_identity_deleted);
    let tombstone_count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM account_deletion_requests
         WHERE user_id = 'expired-tombstone'",
    )
    .fetch_one(&state.db)
    .await
    .unwrap();
    assert_eq!(
        tombstone_count, 0,
        "cleanup must run after a failed request"
    );
    assert_eq!(calls.load(Ordering::SeqCst), 2);
    server.abort();
}
