use super::*;
use axum::{Router, http::HeaderMap, routing::post};
use std::sync::atomic::{AtomicUsize, Ordering};
use tokio::task::JoinHandle;

pub(super) struct FakeProvider {
    pub(super) url: String,
    task: JoinHandle<()>,
}

impl Drop for FakeProvider {
    fn drop(&mut self) {
        self.task.abort();
    }
}

pub(super) fn provider_state() -> AppState {
    let db = PgPoolOptions::new()
        .connect_lazy("postgres://bespotted:test@127.0.0.1:1/test")
        .unwrap();
    let mut state = test_state(db);
    state.moderation_fail_open = false;
    state.moderation_provider_timeout = StdDuration::from_millis(40);
    state.moderation_provider_cooldown = StdDuration::from_millis(80);
    state
}

pub(super) async fn static_provider(
    status: StatusCode,
    body: Value,
    delay: StdDuration,
) -> (FakeProvider, Arc<AtomicUsize>) {
    let hits = Arc::new(AtomicUsize::new(0));
    let handler_hits = hits.clone();
    let app = Router::new().route(
        "/moderate",
        post(move || {
            let body = body.clone();
            let hits = handler_hits.clone();
            async move {
                hits.fetch_add(1, Ordering::SeqCst);
                tokio::time::sleep(delay).await;
                (status, Json(body))
            }
        }),
    );
    (spawn(app).await, hits)
}

pub(super) type CapturedRequests = Arc<std::sync::Mutex<Vec<(String, Value)>>>;

pub(super) async fn scripted_provider(
    respond: impl Fn(usize) -> (StatusCode, Value) + Send + Sync + 'static,
) -> (FakeProvider, Arc<AtomicUsize>, CapturedRequests) {
    let hits = Arc::new(AtomicUsize::new(0));
    let captured = CapturedRequests::default();
    let respond = Arc::new(respond);
    let handler_hits = hits.clone();
    let handler_captured = captured.clone();
    let app = Router::new().route(
        "/moderate",
        post(move |headers: HeaderMap, Json(body): Json<Value>| {
            let respond = respond.clone();
            let hits = handler_hits.clone();
            let captured = handler_captured.clone();
            async move {
                let attempt = hits.fetch_add(1, Ordering::SeqCst);
                let authorization = headers
                    .get(header::AUTHORIZATION)
                    .and_then(|value| value.to_str().ok())
                    .unwrap_or_default()
                    .to_owned();
                captured.lock().unwrap().push((authorization, body));
                let (status, body) = respond(attempt);
                (status, Json(body))
            }
        }),
    );
    (spawn(app).await, hits, captured)
}

pub(super) fn openai_flagged() -> Value {
    serde_json::json!({"results": [{"flagged": true, "categories": {}}]})
}

pub(super) async fn recovering_provider(
    first_status: StatusCode,
    allowed_body: Value,
) -> (FakeProvider, Arc<AtomicUsize>) {
    let hits = Arc::new(AtomicUsize::new(0));
    let handler_hits = hits.clone();
    let app = Router::new().route(
        "/moderate",
        post(move || {
            let allowed_body = allowed_body.clone();
            let hits = handler_hits.clone();
            async move {
                let attempt = hits.fetch_add(1, Ordering::SeqCst);
                if attempt == 0 {
                    (
                        first_status,
                        Json(serde_json::json!({"error": "test-only"})),
                    )
                } else {
                    (StatusCode::OK, Json(allowed_body))
                }
            }
        }),
    );
    (spawn(app).await, hits)
}

pub(super) async fn recovering_timeout_provider(
    first_delay: StdDuration,
    allowed_body: Value,
) -> (FakeProvider, Arc<AtomicUsize>) {
    let hits = Arc::new(AtomicUsize::new(0));
    let handler_hits = hits.clone();
    let app = Router::new().route(
        "/moderate",
        post(move || {
            let allowed_body = allowed_body.clone();
            let hits = handler_hits.clone();
            async move {
                let attempt = hits.fetch_add(1, Ordering::SeqCst);
                if attempt == 0 {
                    tokio::time::sleep(first_delay).await;
                }
                (StatusCode::OK, Json(allowed_body))
            }
        }),
    );
    (spawn(app).await, hits)
}

pub(super) fn openai_allowed() -> Value {
    serde_json::json!({"results": [{"flagged": false, "categories": {}}]})
}

pub(super) fn bielik_allowed() -> Value {
    bielik_scores(-5.0)
}

pub(super) fn bielik_blocked() -> Value {
    bielik_scores(5.0)
}

/// Self-harm next to hate: a safety flag, which still blocks on its own.
pub(super) fn bielik_safety() -> Value {
    serde_json::json!([
        {"label": "hate", "score": 5.0},
        {"label": "vulgar", "score": -5.0},
        {"label": "sex", "score": -5.0},
        {"label": "crime", "score": -5.0},
        {"label": "self-harm", "score": 5.0}
    ])
}

fn bielik_scores(hate_logit: f64) -> Value {
    serde_json::json!([
        {"label": "hate", "score": hate_logit},
        {"label": "vulgar", "score": -5.0},
        {"label": "sex", "score": -5.0},
        {"label": "crime", "score": -5.0},
        {"label": "self-harm", "score": -5.0}
    ])
}

pub(super) fn hits(counter: &AtomicUsize) -> usize {
    counter.load(Ordering::SeqCst)
}

pub(super) async fn spawn(app: Router) -> FakeProvider {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    let task = tokio::spawn(async move {
        axum::serve(listener, app).await.unwrap();
    });
    FakeProvider {
        url: format!("http://{address}/moderate"),
        task,
    }
}
