use crate::*;
use axum::{extract::MatchedPath, http::HeaderValue};
use hmac::{Hmac, Mac};
use sha2::Sha256;
use std::{collections::BTreeMap, fmt::Write, sync::Mutex as StdMutex};

const LATENCY_BUCKETS: [f64; 10] = [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0, 10.0];
type HmacSha256 = Hmac<Sha256>;

#[derive(Clone, Eq, Ord, PartialEq, PartialOrd)]
struct RequestKey {
    method: String,
    route: String,
    status: u16,
}

#[derive(Clone, Eq, Ord, PartialEq, PartialOrd)]
struct DurationKey {
    method: String,
    route: String,
}

#[derive(Default)]
struct DurationValues {
    count: u64,
    sum: f64,
    buckets: [u64; LATENCY_BUCKETS.len()],
}

#[derive(Default)]
struct HttpMetricsInner {
    requests: BTreeMap<RequestKey, u64>,
    durations: BTreeMap<DurationKey, DurationValues>,
}

#[derive(Default)]
pub(crate) struct HttpMetrics {
    inner: StdMutex<HttpMetricsInner>,
}

impl HttpMetrics {
    pub(crate) fn observe(&self, method: &str, route: &str, status: u16, seconds: f64) {
        let method = method.to_owned();
        let route = route.to_owned();
        let mut inner = self
            .inner
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        *inner
            .requests
            .entry(RequestKey {
                method: method.clone(),
                route: route.clone(),
                status,
            })
            .or_default() += 1;
        let duration = inner
            .durations
            .entry(DurationKey { method, route })
            .or_default();
        duration.count += 1;
        duration.sum += seconds.max(0.0);
        for (index, boundary) in LATENCY_BUCKETS.iter().enumerate() {
            if seconds <= *boundary {
                duration.buckets[index] += 1;
            }
        }
    }

    pub(crate) fn render(&self) -> String {
        let inner = self
            .inner
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let mut output = String::from(
            "# HELP bespotted_http_requests_total HTTP requests by method, route and status.\n\
             # TYPE bespotted_http_requests_total counter\n",
        );
        for (key, count) in &inner.requests {
            let _ = writeln!(
                output,
                "bespotted_http_requests_total{{method=\"{}\",route=\"{}\",status=\"{}\"}} {}",
                escape_label(&key.method),
                escape_label(&key.route),
                key.status,
                count
            );
        }
        output.push_str(
            "# HELP bespotted_http_request_duration_seconds HTTP request latency.\n\
             # TYPE bespotted_http_request_duration_seconds histogram\n",
        );
        for (key, values) in &inner.durations {
            let method = escape_label(&key.method);
            let route = escape_label(&key.route);
            for (index, boundary) in LATENCY_BUCKETS.iter().enumerate() {
                let _ = writeln!(
                    output,
                    "bespotted_http_request_duration_seconds_bucket{{method=\"{method}\",route=\"{route}\",le=\"{boundary}\"}} {}",
                    values.buckets[index]
                );
            }
            let _ = writeln!(
                output,
                "bespotted_http_request_duration_seconds_bucket{{method=\"{method}\",route=\"{route}\",le=\"+Inf\"}} {}",
                values.count
            );
            let _ = writeln!(
                output,
                "bespotted_http_request_duration_seconds_sum{{method=\"{method}\",route=\"{route}\"}} {:.6}",
                values.sum
            );
            let _ = writeln!(
                output,
                "bespotted_http_request_duration_seconds_count{{method=\"{method}\",route=\"{route}\"}} {}",
                values.count
            );
        }
        output
    }
}

#[derive(FromRow)]
struct ModerationGauges {
    pending: i64,
    reviewing: i64,
    oldest_pending_seconds: f64,
    automatic_pending: i64,
    automatic_reviewing: i64,
    feedback_pending: i64,
    feedback_reviewing: i64,
    hidden: i64,
}

pub(crate) async fn observe_http_request(
    State(state): State<AppState>,
    request: Request,
    next: Next,
) -> Response {
    let method = normalized_http_method(request.method().as_str()).to_owned();
    let route = matched_route_label(&request).to_owned();
    let started = Instant::now();
    let response = next.run(request).await;
    state.http_metrics.observe(
        &method,
        &route,
        response.status().as_u16(),
        started.elapsed().as_secs_f64(),
    );
    response
}

pub(crate) fn matched_route_label(request: &Request) -> &str {
    request
        .extensions()
        .get::<MatchedPath>()
        .map(MatchedPath::as_str)
        .unwrap_or("__unmatched__")
}

fn normalized_http_method(method: &str) -> &str {
    match method {
        "GET" | "HEAD" | "POST" | "PUT" | "PATCH" | "DELETE" | "OPTIONS" => method,
        _ => "OTHER",
    }
}

pub(crate) async fn prometheus_metrics(
    State(state): State<AppState>,
    headers: axum::http::HeaderMap,
) -> Response {
    if !metrics_token_allowed(&headers, state.metrics_bearer_token.as_deref()) {
        return ApiError::Unauthorized.into_response();
    }
    let gauges = sqlx::query_as::<_, ModerationGauges>(
        "SELECT
            (SELECT COUNT(*) FROM reports WHERE status = 'pending')::bigint AS pending,
            (SELECT COUNT(*) FROM reports WHERE status = 'reviewing')::bigint AS reviewing,
            (SELECT COUNT(*) FROM moderation_cases WHERE status = 'pending')::bigint AS automatic_pending,
            (SELECT COUNT(*) FROM moderation_cases WHERE status = 'reviewing')::bigint AS automatic_reviewing,
            (SELECT COUNT(*) FROM feedback_items WHERE status = 'pending')::bigint AS feedback_pending,
            (SELECT COUNT(*) FROM feedback_items WHERE status = 'reviewing')::bigint AS feedback_reviewing,
            ((SELECT COUNT(*) FROM spots WHERE moderation_hidden_at IS NOT NULL) +
             (SELECT COUNT(*) FROM replies WHERE moderation_hidden_at IS NOT NULL))::bigint AS hidden,
            COALESCE(
                GREATEST(
                    EXTRACT(EPOCH FROM (
                        NOW() - (SELECT MIN(created_at) FROM reports WHERE status = 'pending')
                    )),
                    0
                ),
                0
            )::double precision AS oldest_pending_seconds",
    )
    .fetch_one(&state.db)
    .await;
    let gauges = match gauges {
        Ok(gauges) => gauges,
        Err(error) => return ApiError::internal(error).into_response(),
    };
    let mut body = state.http_metrics.render();
    body.push_str(&state.moderation_metrics.render());
    append_provider_cooldown_metrics(&mut body, &state).await;
    append_moderation_gauges(&mut body, &gauges);
    let mut response = body.into_response();
    response.headers_mut().insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("text/plain; version=0.0.4; charset=utf-8"),
    );
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response.headers_mut().insert(
        header::X_CONTENT_TYPE_OPTIONS,
        HeaderValue::from_static("nosniff"),
    );
    response
}

pub(crate) fn metrics_token_allowed(
    headers: &axum::http::HeaderMap,
    expected: Option<&str>,
) -> bool {
    let Some(expected) = expected else {
        return false;
    };
    let Some(provided) = headers
        .get(header::AUTHORIZATION)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.strip_prefix("Bearer "))
    else {
        return false;
    };
    constant_time_equal(expected, provided)
}

fn append_moderation_gauges(output: &mut String, gauges: &ModerationGauges) {
    output.push_str(
        "# HELP bespotted_moderation_reports_backlog Reports waiting for operator review.\n\
         # TYPE bespotted_moderation_reports_backlog gauge\n",
    );
    let _ = writeln!(
        output,
        "bespotted_moderation_reports_backlog{{status=\"pending\"}} {}",
        gauges.pending
    );
    let _ = writeln!(
        output,
        "bespotted_moderation_reports_backlog{{status=\"reviewing\"}} {}",
        gauges.reviewing
    );
    output.push_str(
        "# HELP bespotted_moderation_oldest_pending_age_seconds Age of the oldest pending report.\n\
         # TYPE bespotted_moderation_oldest_pending_age_seconds gauge\n",
    );
    let _ = writeln!(
        output,
        "bespotted_moderation_oldest_pending_age_seconds {:.3}",
        gauges.oldest_pending_seconds.max(0.0)
    );
    output.push_str("# HELP bespotted_operator_inbox_backlog Items waiting in each private operator queue.\n# TYPE bespotted_operator_inbox_backlog gauge\n");
    for (queue, status, value) in [
        ("automatic", "pending", gauges.automatic_pending),
        ("automatic", "reviewing", gauges.automatic_reviewing),
        ("feedback", "pending", gauges.feedback_pending),
        ("feedback", "reviewing", gauges.feedback_reviewing),
        ("hidden", "active", gauges.hidden),
    ] {
        let _ = writeln!(
            output,
            "bespotted_operator_inbox_backlog{{queue=\"{queue}\",status=\"{status}\"}} {value}"
        );
    }
}

fn constant_time_equal(expected: &str, provided: &str) -> bool {
    let key = b"bespotted-metrics-token-comparison-v1";
    let mut expected_mac = HmacSha256::new_from_slice(key).expect("valid HMAC key");
    expected_mac.update(expected.as_bytes());
    let expected_tag = expected_mac.finalize().into_bytes();
    let mut provided_mac = HmacSha256::new_from_slice(key).expect("valid HMAC key");
    provided_mac.update(provided.as_bytes());
    provided_mac.verify_slice(&expected_tag).is_ok()
}

fn escape_label(value: &str) -> String {
    value
        .replace('\\', "\\\\")
        .replace('\n', "\\n")
        .replace('"', "\\\"")
}
