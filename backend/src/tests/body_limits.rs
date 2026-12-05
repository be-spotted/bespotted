use super::*;

use axum::body::Bytes;
use tower::ServiceExt;

async fn read_body(body: Bytes) -> StatusCode {
    let _ = body;
    StatusCode::OK
}

#[tokio::test]
async fn ordinary_bodies_are_small_while_media_routes_keep_the_upload_limit() {
    let oversized_json = vec![b'x'; server::MAX_DEFAULT_REQUEST_BODY_BYTES + 1];
    let app = Router::new()
        .route("/json", post(read_body))
        .route(
            "/media",
            post(read_body).layer(DefaultBodyLimit::max(MAX_MEDIA_MULTIPART_BYTES)),
        )
        .layer(DefaultBodyLimit::max(
            server::MAX_DEFAULT_REQUEST_BODY_BYTES,
        ));

    let json_response = app
        .clone()
        .oneshot(
            Request::post("/json")
                .body(Body::from(oversized_json.clone()))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(json_response.status(), StatusCode::PAYLOAD_TOO_LARGE);

    let media_response = app
        .oneshot(
            Request::post("/media")
                .body(Body::from(oversized_json))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(media_response.status(), StatusCode::OK);
}

#[test]
fn upload_permits_follow_the_declared_size() {
    assert_eq!(upload_permits(Some(1)), 1);
    assert_eq!(upload_permits(Some(10 * 1024 * 1024)), 10);
    assert_eq!(upload_permits(Some(u64::MAX)), upload_permits(None));
    assert_eq!(upload_permits(None), 27);
}

#[tokio::test]
async fn uploads_over_the_memory_budget_are_refused_before_the_body_is_read() {
    let budget = Arc::new(Semaphore::new(4));
    let app = Router::new()
        .route("/media", post(read_body).get(|| async { StatusCode::OK }))
        .layer(middleware::from_fn_with_state(
            budget.clone(),
            reserve_upload_memory,
        ));
    let send = |method: &str, megabytes: usize| {
        Request::builder()
            .method(method)
            // A lie the budget must ignore, as hyper accepts it next to chunked.
            .header(header::CONTENT_LENGTH, "1")
            .uri("/media")
            .body(Body::from(vec![0u8; megabytes * 1024 * 1024]))
            .unwrap()
    };

    let refused = app.clone().oneshot(send("POST", 5)).await.unwrap();
    assert_eq!(refused.status(), StatusCode::TOO_MANY_REQUESTS);
    let accepted = app.clone().oneshot(send("POST", 2)).await.unwrap();
    assert_eq!(accepted.status(), StatusCode::OK);
    assert_eq!(budget.available_permits(), 4, "the share comes back");

    let _held = budget.clone().try_acquire_many_owned(4).unwrap();
    let read = app.oneshot(send("GET", 0)).await.unwrap();
    assert_eq!(
        read.status(),
        StatusCode::OK,
        "reads never wait for uploads"
    );
}
