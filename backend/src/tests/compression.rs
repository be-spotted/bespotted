use super::*;

use tower::ServiceExt;

fn large_json() -> Json<Value> {
    let spots: Vec<Value> = (0..80)
        .map(|index| serde_json::json!({ "id": index, "title": "Spot nad Wisłą", "likes": 3 }))
        .collect();
    Json(serde_json::json!({ "spots": spots }))
}

async fn video() -> Response {
    Response::builder()
        .header(header::CONTENT_TYPE, "video/mp4")
        .header(header::ACCEPT_RANGES, "bytes")
        .body(Body::from(vec![0_u8; 8 * 1024]))
        .unwrap()
}

fn app() -> Router {
    Router::new()
        .route("/feed", get(|| async { large_json() }))
        .route(
            "/small",
            get(|| async { Json(serde_json::json!({ "ok": true })) }),
        )
        .route("/video", get(video))
        .layer(api_compression_layer())
}

async fn get_with_gzip(path: &str) -> Response {
    app()
        .oneshot(
            Request::get(path)
                .header(header::ACCEPT_ENCODING, "gzip, br")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap()
}

#[tokio::test]
async fn large_json_is_gzipped_when_the_client_accepts_it() {
    let uncompressed = axum::body::to_bytes(
        app()
            .oneshot(Request::get("/feed").body(Body::empty()).unwrap())
            .await
            .unwrap()
            .into_body(),
        usize::MAX,
    )
    .await
    .unwrap();

    let response = get_with_gzip("/feed").await;
    assert_eq!(response.headers()[header::CONTENT_ENCODING], "gzip");
    assert_eq!(response.headers()[header::VARY], "accept-encoding");
    let compressed = axum::body::to_bytes(response.into_body(), usize::MAX)
        .await
        .unwrap();
    assert!(compressed.len() * 4 < uncompressed.len());
}

#[tokio::test]
async fn json_stays_plain_without_accept_encoding() {
    let response = app()
        .oneshot(Request::get("/feed").body(Body::empty()).unwrap())
        .await
        .unwrap();
    assert!(!response.headers().contains_key(header::CONTENT_ENCODING));
}

#[tokio::test]
async fn media_head_keeps_length_and_ranges() {
    let response = app()
        .oneshot(
            Request::head("/video")
                .header(header::ACCEPT_ENCODING, "gzip")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert!(!response.headers().contains_key(header::CONTENT_ENCODING));
    assert_eq!(response.headers()[header::CONTENT_LENGTH], "8192");
    assert_eq!(response.headers()[header::ACCEPT_RANGES], "bytes");
}

#[tokio::test]
async fn small_json_and_media_are_not_compressed() {
    let small = get_with_gzip("/small").await;
    assert!(!small.headers().contains_key(header::CONTENT_ENCODING));

    let video = get_with_gzip("/video").await;
    assert!(!video.headers().contains_key(header::CONTENT_ENCODING));
    assert_eq!(video.headers()[header::ACCEPT_RANGES], "bytes");
}

#[test]
fn only_text_like_content_types_are_compressible() {
    let check = |content_type: &str| {
        let mut headers = axum::http::HeaderMap::new();
        headers.insert(header::CONTENT_TYPE, content_type.parse().unwrap());
        compressible_content_type(
            StatusCode::OK,
            axum::http::Version::HTTP_11,
            &headers,
            &axum::http::Extensions::new(),
        )
    };

    for content_type in [
        "application/json",
        "application/json; charset=utf-8",
        "application/problem+json",
        "text/plain; version=0.0.4",
    ] {
        assert!(check(content_type), "{content_type} should compress");
    }
    for content_type in [
        "image/jpeg",
        "video/mp4",
        "application/x-protobuf",
        "application/octet-stream",
    ] {
        assert!(!check(content_type), "{content_type} should not compress");
    }
}
