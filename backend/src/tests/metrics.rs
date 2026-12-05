use super::*;
use axum::body::to_bytes;
use axum::http::{HeaderMap, HeaderValue};

const TEST_METRICS_TOKEN: &str = "test-only-metrics-bearer-token-with-at-least-forty-three-bytes";

fn bearer_headers(value: &str) -> HeaderMap {
    let mut headers = HeaderMap::new();
    headers.insert(
        header::AUTHORIZATION,
        HeaderValue::from_str(&format!("Bearer {value}")).unwrap(),
    );
    headers
}

#[test]
fn metrics_token_is_required_and_exact() {
    assert!(!metrics_token_allowed(
        &HeaderMap::new(),
        Some(TEST_METRICS_TOKEN)
    ));
    assert!(!metrics_token_allowed(
        &bearer_headers("wrong-token"),
        Some(TEST_METRICS_TOKEN)
    ));
    assert!(!metrics_token_allowed(
        &bearer_headers(TEST_METRICS_TOKEN),
        None
    ));
    assert!(metrics_token_allowed(
        &bearer_headers(TEST_METRICS_TOKEN),
        Some(TEST_METRICS_TOKEN)
    ));
}

#[test]
fn http_metrics_use_bounded_route_labels() {
    let metrics = HttpMetrics::default();
    metrics.observe("GET", "/api/spots/{id}", 200, 0.012);
    let rendered = metrics.render();
    assert!(rendered.contains(
        "bespotted_http_requests_total{method=\"GET\",route=\"/api/spots/{id}\",status=\"200\"} 1"
    ));
    assert!(rendered.contains("bespotted_http_request_duration_seconds_count"));
    assert!(!rendered.contains("private-spot-uuid"));
}

#[test]
fn unmatched_route_label_never_uses_raw_uri_or_query() {
    let request = Request::builder()
        .uri("/uploads/private.jpg?expires=123&signature=secret")
        .body(Body::empty())
        .unwrap();
    assert_eq!(matched_route_label(&request), "__unmatched__");
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn metrics_scrape_is_protected_and_contains_only_aggregate_queue_gauges() {
    let db = setup_isolated_test_db().await;
    run_database_migrations(&db).await.unwrap();
    for (id, status, age) in [
        ("p", "pending", 120),
        ("r", "reviewing", 60),
        ("d", "dismissed", 30),
    ] {
        sqlx::query(
            "INSERT INTO reports
                (id, reporter_user_id, target_type, target_id, reason, status, created_at)
             VALUES ($1, $2, 'spot', $3, $4, $5, NOW() - make_interval(secs => $6))",
        )
        .bind(id)
        .bind(format!("private-user-{id}"))
        .bind(format!("private-target-{id}"))
        .bind(format!("SECRET_REASON_{id}"))
        .bind(status)
        .bind(age)
        .execute(&db)
        .await
        .unwrap();
    }
    sqlx::query(
        "INSERT INTO moderation_cases
            (id, actor_user_id, subject_type, content, content_hash, source)
         VALUES ('case', 'private-user-case', 'spot', 'SECRET_CASE', $1, 'automatic_block')",
    )
    .bind("a".repeat(64))
    .execute(&db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO feedback_items (id, user_id, category, message)
         VALUES ('feedback', 'private-user-feedback', 'bug', 'SECRET_FEEDBACK')",
    )
    .execute(&db)
    .await
    .unwrap();
    let state = test_state(db);
    state
        .http_metrics
        .observe("GET", "/api/admin/reports/{id}", 403, 0.025);
    state.moderation_metrics.observe(
        ModerationProvider::OpenAi,
        ModerationOutcome::RateLimited,
        0.125,
    );
    state
        .moderation_cooldowns
        .start(ModerationProvider::OpenAi, StdDuration::from_secs(30))
        .await;

    let denied = prometheus_metrics(State(state.clone()), bearer_headers("wrong")).await;
    assert_eq!(denied.status(), StatusCode::UNAUTHORIZED);

    let response = prometheus_metrics(State(state), bearer_headers(TEST_METRICS_TOKEN)).await;
    assert_eq!(response.status(), StatusCode::OK);
    assert!(
        response.headers()[header::CONTENT_TYPE]
            .to_str()
            .unwrap()
            .starts_with("text/plain; version=0.0.4")
    );
    assert_eq!(response.headers()[header::CACHE_CONTROL], "no-store");
    let body = to_bytes(response.into_body(), 128 * 1024).await.unwrap();
    let body = String::from_utf8(body.to_vec()).unwrap();
    assert!(body.contains("bespotted_moderation_reports_backlog{status=\"pending\"} 1"));
    assert!(body.contains("bespotted_moderation_reports_backlog{status=\"reviewing\"} 1"));
    assert!(
        body.contains("bespotted_operator_inbox_backlog{queue=\"automatic\",status=\"pending\"} 1")
    );
    assert!(
        body.contains("bespotted_operator_inbox_backlog{queue=\"feedback\",status=\"pending\"} 1")
    );
    assert!(body.contains(
        "bespotted_moderation_provider_checks_total{provider=\"openai\",outcome=\"rate_limited\"} 1"
    ));
    assert!(
        body.contains(
            "bespotted_moderation_provider_cooldown_remaining_seconds{provider=\"openai\"}"
        )
    );
    assert!(body.contains(
        "bespotted_moderation_provider_cooldown_remaining_seconds{provider=\"bielik\"} 0.000"
    ));
    let oldest = body
        .lines()
        .find(|line| line.starts_with("bespotted_moderation_oldest_pending_age_seconds "))
        .and_then(|line| line.split_whitespace().nth(1))
        .and_then(|value| value.parse::<f64>().ok())
        .unwrap();
    assert!(oldest >= 119.0);
    for private in [
        "SECRET_REASON",
        "SECRET_CASE",
        "SECRET_FEEDBACK",
        "private-user",
        "private-target",
    ] {
        assert!(!body.contains(private));
    }
}
