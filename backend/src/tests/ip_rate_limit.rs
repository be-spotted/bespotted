use super::*;
use crate::ip_rate_limit::*;
use axum::extract::ConnectInfo;
use std::net::{IpAddr, SocketAddr};
use tower::ServiceExt;

fn ip(value: &str) -> IpAddr {
    value.parse().unwrap()
}

fn headers_with_client(value: &str) -> axum::http::HeaderMap {
    let mut headers = axum::http::HeaderMap::new();
    headers.insert("cf-connecting-ip", value.parse().unwrap());
    headers
}

#[test]
fn bursts_pass_and_floods_wait_for_refill() {
    let limiter = IpRateLimiter::new(3, 60, 10);
    let start = Instant::now();
    let client = ip("203.0.113.7");

    for _ in 0..3 {
        assert!(limiter.check(client, start).is_ok());
    }
    assert_eq!(limiter.check(client, start), Err(1));
    assert!(limiter.check(ip("203.0.113.8"), start).is_ok());
    assert!(
        limiter
            .check(client, start + StdDuration::from_millis(1_100))
            .is_ok()
    );
}

#[test]
fn one_ipv6_customer_network_shares_a_bucket() {
    let limiter = IpRateLimiter::new(1, 60, 10);
    let now = Instant::now();
    assert!(limiter.check(ip("2001:db8:1:2::1"), now).is_ok());
    assert!(limiter.check(ip("2001:db8:1:2:ffff::9"), now).is_err());
    assert!(limiter.check(ip("2001:db8:1:3::1"), now).is_ok());
    assert_eq!(rate_limit_key(ip("::ffff:203.0.113.7")), ip("203.0.113.7"));
}

#[test]
fn tracked_clients_stay_bounded() {
    let limiter = IpRateLimiter::new(2, 60, 4);
    let now = Instant::now();
    for index in 0..20u8 {
        let client = IpAddr::from([198, 51, 100, index]);
        assert!(limiter.check(client, now).is_ok());
        assert!(limiter.tracked_clients() <= 4);
    }
}

#[test]
fn forwarded_client_is_trusted_only_from_the_local_proxy() {
    let headers = headers_with_client("203.0.113.9");

    assert_eq!(client_ip(ip("127.0.0.1"), &headers), ip("203.0.113.9"));
    assert_eq!(client_ip(ip("172.18.0.1"), &headers), ip("203.0.113.9"));
    assert_eq!(client_ip(ip("::1"), &headers), ip("203.0.113.9"));
    assert_eq!(client_ip(ip("198.51.100.4"), &headers), ip("198.51.100.4"));
    assert_eq!(
        client_ip(ip("127.0.0.1"), &headers_with_client("not-an-ip")),
        ip("127.0.0.1")
    );
}

#[tokio::test]
async fn limited_public_requests_get_429_with_retry_after() {
    let limiter = Arc::new(IpRateLimiter::new(1, 1, 10));
    let app = Router::new()
        .route("/api/public/spots", get(|| async { StatusCode::OK }))
        .layer(middleware::from_fn_with_state(
            limiter,
            enforce_public_ip_limit,
        ));
    let request = || {
        let mut request = Request::get("/api/public/spots")
            .header("cf-connecting-ip", "203.0.113.10")
            .body(Body::empty())
            .unwrap();
        request
            .extensions_mut()
            .insert(ConnectInfo(SocketAddr::from(([127, 0, 0, 1], 40_000))));
        request
    };

    let first = app.clone().oneshot(request()).await.unwrap();
    let second = app.clone().oneshot(request()).await.unwrap();

    assert_eq!(first.status(), StatusCode::OK);
    assert_eq!(second.status(), StatusCode::TOO_MANY_REQUESTS);
    assert!(second.headers().contains_key(header::RETRY_AFTER));
}

// A guest reads a profile's public posts, friends and following (see
// tests/public_profile.rs), but there is no public followers list.
#[tokio::test]
async fn guests_cannot_read_a_followers_list() {
    let db = PgPoolOptions::new()
        .connect_lazy("postgres://bespotted:test@127.0.0.1:1/test")
        .unwrap();
    let app = public_api_router().unwrap().with_state(test_state(db));

    for path in ["/api/public/users/user-1/followers"] {
        let request = Request::get(path).body(Body::empty()).unwrap();
        let response = app.clone().oneshot(request).await.unwrap();
        assert_eq!(response.status(), StatusCode::NOT_FOUND, "{path}");
    }
}
