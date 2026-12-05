use super::*;

#[test]
fn tile_proxy_path_accepts_only_known_namespaces() {
    for path in [
        "planet",
        "planet/2026/0/0/0.pbf",
        "natural_earth/ne.json",
        "fonts/Noto Sans/0-255.pbf",
        "sprites/liberty.json",
    ] {
        assert!(
            normalize_proxy_path(path).is_ok(),
            "path should pass: {path}"
        );
    }
    assert_eq!(
        normalize_proxy_path("fonts/Noto Sans/0-255.pbf").unwrap(),
        "fonts/Noto%20Sans/0-255.pbf"
    );
}

#[test]
fn tile_proxy_path_rejects_traversal_and_unknown_namespaces() {
    for path in [
        "",
        "../secret",
        "planet/../../secret",
        "planet\\secret",
        "https://example.com/tile",
        "styles/unknown",
    ] {
        assert!(
            normalize_proxy_path(path).is_err(),
            "path should be rejected: {path}"
        );
    }
}

#[test]
fn tile_style_rewrite_handles_nested_urls_without_touching_other_hosts() {
    let mut style = serde_json::json!({
        "sources": {
            "map": {
                "url": "https://tiles.example/planet",
                "tiles": ["https://tiles.example/planet/{z}/{x}/{y}.pbf"]
            },
            "external": { "url": "https://cdn.example/sprite.json" }
        }
    });

    rewrite_tile_urls(
        &mut style,
        "https://tiles.example",
        "https://api.example/tiles",
    );

    assert_eq!(
        style["sources"]["map"]["url"],
        "https://api.example/tiles/openfreemap/planet"
    );
    assert_eq!(
        style["sources"]["map"]["tiles"][0],
        "https://api.example/tiles/openfreemap/planet/{z}/{x}/{y}.pbf"
    );
    assert_eq!(
        style["sources"]["external"]["url"],
        "https://cdn.example/sprite.json"
    );
}

#[tokio::test]
async fn saturated_tile_gateway_fails_fast_with_retry_headers() {
    let semaphore = Arc::new(Semaphore::new(1));
    let _held = semaphore.clone().acquire_owned().await.unwrap();
    assert!(try_acquire_tile_slot(&semaphore).is_none());
    let response = tile_saturated_response();
    assert_eq!(response.status(), StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(response.headers()[header::RETRY_AFTER], "1");
    assert_eq!(response.headers()[header::CACHE_CONTROL], "no-store");
}
