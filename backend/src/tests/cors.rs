use super::*;

use axum::http::Method;
use tower::ServiceExt;

#[test]
fn cors_origins_accept_http_hosts_and_normalize_trailing_slashes() {
    let origins =
        parse_cors_allowed_origins("https://app.bespotted.example/, http://localhost:19006")
            .unwrap();

    assert_eq!(origins[0], "https://app.bespotted.example");
    assert_eq!(origins[1], "http://localhost:19006");
}

#[test]
fn cors_origins_reject_wildcards_paths_and_non_http_schemes() {
    for value in [
        "*",
        "https://app.example/path",
        "https://app.example?query=1",
        "file://local",
        "https://user@app.example",
        "not-an-origin",
    ] {
        assert!(
            parse_cors_allowed_origins(value).is_err(),
            "origin should be rejected: {value}"
        );
    }
}

#[tokio::test]
async fn cors_preflight_allows_every_method_the_clients_send() {
    let app = Router::new()
        .route("/spot", axum::routing::patch(|| async { StatusCode::OK }))
        .layer(cors_layer_for_origins(
            parse_cors_allowed_origins("https://app.bespotted.example").unwrap(),
        ));

    for method in ["GET", "POST", "PUT", "PATCH", "DELETE"] {
        let response = app
            .clone()
            .oneshot(
                Request::builder()
                    .method(Method::OPTIONS)
                    .uri("/spot")
                    .header(header::ORIGIN, "https://app.bespotted.example")
                    .header(header::ACCESS_CONTROL_REQUEST_METHOD, method)
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        let allowed = response.headers()[header::ACCESS_CONTROL_ALLOW_METHODS]
            .to_str()
            .unwrap()
            .to_owned();
        assert!(
            allowed.split(',').any(|value| value.trim() == method),
            "{method} missing from {allowed}"
        );
        assert_eq!(
            response.headers()[header::ACCESS_CONTROL_ALLOW_ORIGIN],
            "https://app.bespotted.example"
        );
    }
}
