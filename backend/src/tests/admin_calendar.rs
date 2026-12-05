use super::*;
use crate::routes::admin_calendar::*;
use std::sync::atomic::{AtomicUsize, Ordering};

const ICS: &str = "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n";

struct StubCalendar {
    url: reqwest::Url,
    hits: Arc<AtomicUsize>,
    task: tokio::task::JoinHandle<()>,
}

impl Drop for StubCalendar {
    fn drop(&mut self) {
        self.task.abort();
    }
}

async fn stub_calendar(body: &'static str, status: StatusCode) -> StubCalendar {
    let hits = Arc::new(AtomicUsize::new(0));
    let seen = hits.clone();
    let app = Router::new().route(
        "/cal",
        get(move || {
            seen.fetch_add(1, Ordering::SeqCst);
            async move { (status, body) }
        }),
    );
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}/cal?export", listener.local_addr().unwrap());
    let task = tokio::spawn(async move {
        axum::serve(listener, app).await.unwrap();
    });
    StubCalendar {
        url: reqwest::Url::parse(&url).unwrap(),
        hits,
        task,
    }
}

fn calendar_for(stub: &StubCalendar) -> OperatorCalendar {
    OperatorCalendar::new(
        Some(stub.url.clone()),
        reqwest::Client::new(),
        StdDuration::from_secs(2),
    )
}

fn lazy_state() -> AppState {
    test_state(
        PgPoolOptions::new()
            .connect_lazy("postgres://unused")
            .unwrap(),
    )
}

#[tokio::test]
async fn without_an_address_the_calendar_reads_not_configured_and_only_for_the_operator() {
    let calendar = Arc::new(OperatorCalendar::new(
        None,
        reqwest::Client::new(),
        StdDuration::from_secs(2),
    ));
    let response = get_operator_calendar(
        State(lazy_state()),
        Extension(UserId("admin".into())),
        Extension(calendar.clone()),
    )
    .await
    .unwrap();
    assert_eq!(response.headers()[header::CACHE_CONTROL], "no-store");
    let body = axum::body::to_bytes(response.into_body(), 1 << 16)
        .await
        .unwrap();
    let body: Value = serde_json::from_slice(&body).unwrap();
    assert_eq!(body["status"], "notConfigured");
    assert_eq!(body["ics"], Value::Null);

    let refused = get_operator_calendar(
        State(lazy_state()),
        Extension(UserId("ola".into())),
        Extension(calendar),
    )
    .await;
    assert!(matches!(refused, Err(ApiError::Forbidden(_))));
}

#[tokio::test]
async fn the_calendar_text_is_passed_on_and_kept_for_a_minute() {
    let stub = stub_calendar(ICS, StatusCode::OK).await;
    let calendar = calendar_for(&stub);
    let first = calendar.report().await;
    assert_eq!(first.status, CalendarStatus::Ok);
    assert_eq!(first.ics.as_deref(), Some(ICS));
    assert_eq!(calendar.report().await, first);
    assert_eq!(stub.hits.load(Ordering::SeqCst), 1);
}

#[tokio::test]
async fn a_refusal_or_another_page_is_unavailable_and_not_kept() {
    let refused = stub_calendar(ICS, StatusCode::NOT_FOUND).await;
    let report = calendar_for(&refused).report().await;
    assert_eq!(report.status, CalendarStatus::Unavailable);
    assert_eq!(report.ics, None);

    let html = stub_calendar("<!doctype html><html></html>", StatusCode::OK).await;
    let calendar = calendar_for(&html);
    assert_eq!(calendar.report().await.status, CalendarStatus::Unavailable);
    assert_eq!(calendar.report().await.status, CalendarStatus::Unavailable);
    assert_eq!(html.hits.load(Ordering::SeqCst), 2);
}
