use super::*;
use crate::posthog_query::{PosthogQueries, QueryFailure};
use crate::routes::admin_audience::*;
use crate::routes::admin_audience_queries::*;
use crate::routes::admin_audience_rows::*;
use axum::routing::post;
use serde_json::json;
use tokio::task::JoinHandle;

#[derive(Clone, Copy)]
enum Stub {
    Answers,
    Empty,
    Slow,
    Limited,
    Broken,
}

struct StubPosthog {
    url: String,
    requests: Arc<Mutex<Vec<(String, Value)>>>,
    task: JoinHandle<()>,
}

impl Drop for StubPosthog {
    fn drop(&mut self) {
        self.task.abort();
    }
}

impl StubPosthog {
    async fn count(&self) -> usize {
        self.requests.lock().await.len()
    }
}

// Rows in the documented Query API shape: `results` is a list of rows.
fn canned(name: &str) -> Value {
    let query = name
        .trim_start_matches("bespotted_operator_")
        .rsplit_once('_')
        .map_or(name, |(query, _days)| query);
    let results = match query {
        "summary" => json!([[6, 4, 9, 5, 2]]),
        "daily" => json!([["2026-11-14", 3, 2, 1], ["2026-11-15", "4", 3, 0]]),
        "new_returning" => json!([["2026-11-15", 1, 3]]),
        "devices" => json!([["phone", 4], ["desktop", 1]]),
        "operating_systems" => json!([["Android", 3], ["iOS", 1]]),
        "in_app_browsers" => json!([["none", 1]]),
        "platforms" => json!([["android", 3], ["web", 1]]),
        "app_versions" => json!([["android", "1.4.0", 3]]),
        "entry_sources" => json!([["plakat_c13", 1]]),
        "referrers" => json!([["instagram", 1]]),
        "top_events" => json!([["screen_map_opened", 40, 4], ["spot_opened", 12, 3]]),
        "funnel" => json!([[4, 3, 2, 1]]),
        "session_length" => json!([[5, 312.44, 250, 120.06]]),
        _ => json!([]),
    };
    json!({ "results": results, "columns": [], "types": [], "is_cached": false })
}

fn empty(name: &str) -> Value {
    let results = if name.contains("funnel") {
        json!([[0, 0, 0, 0]])
    } else if name.contains("summary") {
        json!([[0, 0, 0, 0, 0]])
    } else if name.contains("session_length") {
        json!([[0, null, null, null]])
    } else {
        json!([])
    };
    json!({ "results": results })
}

async fn stub_posthog(mode: Stub) -> StubPosthog {
    let requests: Arc<Mutex<Vec<(String, Value)>>> = Arc::default();
    let seen = requests.clone();
    let app = Router::new().route(
        "/api/projects/4242/query/",
        post(
            move |headers: axum::http::HeaderMap, Json(body): Json<Value>| {
                let seen = seen.clone();
                async move {
                    let auth = headers
                        .get(header::AUTHORIZATION)
                        .and_then(|value| value.to_str().ok())
                        .unwrap_or_default()
                        .to_owned();
                    seen.lock().await.push((auth, body.clone()));
                    let name = body["name"].as_str().unwrap_or_default().to_owned();
                    match mode {
                    Stub::Answers => Json(canned(&name)).into_response(),
                    Stub::Empty => Json(empty(&name)).into_response(),
                    Stub::Slow => {
                        tokio::time::sleep(StdDuration::from_secs(2)).await;
                        Json(canned(&name)).into_response()
                    }
                    Stub::Limited => (
                        StatusCode::TOO_MANY_REQUESTS,
                        [(header::RETRY_AFTER, "120")],
                        Json(json!({ "type": "throttled", "code": "api_queries_budget_exceeded" })),
                    )
                        .into_response(),
                    Stub::Broken => (
                        StatusCode::BAD_REQUEST,
                        Json(json!({ "type": "validation_error", "code": "query_error" })),
                    )
                        .into_response(),
                }
                }
            },
        ),
    );
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    let task = tokio::spawn(async move {
        axum::serve(listener, app).await.unwrap();
    });
    StubPosthog {
        url,
        requests,
        task,
    }
}

fn queries_for(stub: &StubPosthog, timeout_ms: u64) -> Arc<PosthogQueries> {
    Arc::new(PosthogQueries::new(
        &stub.url,
        "4242",
        "phx_test_only_key".into(),
        reqwest::Client::new(),
        StdDuration::from_millis(timeout_ms),
    ))
}

fn lazy_state() -> AppState {
    test_state(
        PgPoolOptions::new()
            .connect_lazy("postgres://unused")
            .unwrap(),
    )
}

fn as_json<T: Serialize>(value: &T) -> Value {
    serde_json::to_value(value).unwrap()
}

#[tokio::test]
async fn without_a_key_the_panel_reads_not_connected() {
    let state = lazy_state();
    let response = get_audience_analytics(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Query(AnalyticsRange { days: Some(30) }),
    )
    .await
    .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(response.headers()[header::CACHE_CONTROL], "no-store");
    let body = axum::body::to_bytes(response.into_body(), 1 << 16)
        .await
        .unwrap();
    let body: Value = serde_json::from_slice(&body).unwrap();
    assert_eq!(body["configured"], false);
    assert_eq!(body["blocks"], Value::Null);
    assert_eq!(body["population"], "analyticsOptIn");

    let refused = get_audience_analytics(
        State(state.clone()),
        Extension(UserId("ola".into())),
        Query(AnalyticsRange { days: Some(30) }),
    )
    .await;
    assert!(matches!(refused, Err(ApiError::Forbidden(_))));
    let odd_range = get_audience_analytics(
        State(state),
        Extension(UserId("admin".into())),
        Query(AnalyticsRange { days: Some(45) }),
    )
    .await;
    assert!(matches!(odd_range, Err(ApiError::BadRequest(_))));
}

#[tokio::test]
async fn canned_answers_map_to_blocks_and_are_cached() {
    let stub = stub_posthog(Stub::Answers).await;
    let queries = queries_for(&stub, 2_000);
    let report = audience_report(queries.clone(), 30).await;
    let blocks = report.blocks.as_ref().unwrap();
    assert!(report.configured);

    assert_eq!(
        blocks.daily,
        Block::Ok {
            data: vec![
                VisitorDay {
                    day: "2026-11-14".into(),
                    visitors: 3,
                    app_sessions: 2,
                    web_visits: 1
                },
                VisitorDay {
                    day: "2026-11-15".into(),
                    visitors: 4,
                    app_sessions: 3,
                    web_visits: 0
                },
            ]
        }
    );
    assert_eq!(
        blocks.funnel,
        Block::Ok {
            data: FUNNEL_EVENTS
                .iter()
                .zip([4, 3, 2, 1])
                .map(|(event, visitors)| FunnelStep {
                    event: (*event).into(),
                    visitors
                })
                .collect()
        }
    );
    assert_eq!(
        blocks.session_length,
        Block::Ok {
            data: SessionLength {
                sessions: 5,
                average_seconds: 312.4,
                median_seconds: 250.0,
                average_active_seconds: 120.1,
            }
        }
    );
    assert_eq!(
        blocks.cities,
        Block::NotCollected,
        "GeoIP is off, so no query is sent"
    );
    let json = as_json(&report);
    assert_eq!(
        json["blocks"]["appVersions"]["data"][0]["appVersion"],
        "1.4.0"
    );
    assert_eq!(json["blocks"]["platforms"]["data"][1]["label"], "web");
    assert_eq!(
        blocks.summary,
        Block::Ok {
            data: AudienceSummary {
                visitors: 6,
                previous_visitors: 4,
                sessions: 9,
                previous_sessions: 5,
                new_visitors: 2,
                returning_visitors: 4,
            }
        }
    );
    assert_eq!(json["blocks"]["countries"]["status"], "notCollected");
    assert_eq!(json["blocks"]["devices"]["status"], "ok");
    assert_eq!(json["visitor"], "anonymousInstall");

    let requests = stub.requests.lock().await.clone();
    assert_eq!(requests.len(), AUDIENCE_QUERIES.len());
    for (auth, body) in &requests {
        assert_eq!(auth, "Bearer phx_test_only_key");
        assert_eq!(body["query"]["kind"], "HogQLQuery");
        let sql = body["query"]["query"].as_str().unwrap();
        assert!(!sql.contains("person"), "no person data is read: {sql}");
        assert!(sql.contains("INTERVAL 29 DAY"));
    }

    let again = audience_report(queries, 30).await;
    assert_eq!(
        stub.count().await,
        AUDIENCE_QUERIES.len(),
        "a second load is served from memory"
    );
    assert_eq!(again.blocks.unwrap().daily, blocks.daily);
}

#[tokio::test]
async fn empty_answers_are_empty_blocks() {
    let stub = stub_posthog(Stub::Empty).await;
    let report = audience_report(queries_for(&stub, 2_000), 7).await;
    let json = as_json(&report.blocks.unwrap());
    for block in [
        "summary",
        "appVersions",
        "daily",
        "devices",
        "topEvents",
        "funnel",
        "sessionLength",
        "platforms",
    ] {
        assert_eq!(json[block]["status"], "empty", "{block}");
    }
}

#[tokio::test]
async fn a_slow_posthog_leaves_blocks_unavailable() {
    let stub = stub_posthog(Stub::Slow).await;
    let report = audience_report(queries_for(&stub, 200), 14).await;
    let blocks = report.blocks.unwrap();
    assert_eq!(
        blocks.daily,
        Block::Unavailable {
            reason: QueryFailure::Timeout
        }
    );
    assert_eq!(
        blocks.session_length,
        Block::Unavailable {
            reason: QueryFailure::Timeout
        }
    );
}

#[tokio::test]
async fn a_rate_limit_pauses_further_queries() {
    let stub = stub_posthog(Stub::Limited).await;
    let queries = queries_for(&stub, 2_000);
    let report = audience_report(queries.clone(), 30).await;
    let blocks = report.blocks.unwrap();
    assert_eq!(
        blocks.top_events,
        Block::Unavailable {
            reason: QueryFailure::RateLimited
        }
    );
    let sent = stub.count().await;
    assert!(
        (1..=2).contains(&sent),
        "queries after the first 429 wait for Retry-After"
    );

    let other_range = audience_report(queries, 7).await;
    assert_eq!(
        other_range.blocks.unwrap().daily,
        Block::Unavailable {
            reason: QueryFailure::RateLimited
        }
    );
    assert_eq!(stub.count().await, sent, "nothing is sent while paused");
}

#[tokio::test]
async fn a_refused_query_is_not_cached() {
    let stub = stub_posthog(Stub::Broken).await;
    let queries = queries_for(&stub, 2_000);
    let first = audience_report(queries.clone(), 30).await;
    assert_eq!(
        first.blocks.unwrap().funnel,
        Block::Unavailable {
            reason: QueryFailure::Error
        }
    );
    audience_report(queries, 30).await;
    assert_eq!(stub.count().await, AUDIENCE_QUERIES.len() * 2);
}
