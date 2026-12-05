use axum::http::{HeaderMap, HeaderValue, Uri, header};

use crate::transport_security::{
    forwarded_over_plaintext, https_redirect_location, insert_hsts, normalized_https_origin,
};

#[test]
fn recognizes_cloudflare_plaintext_without_trusting_malformed_headers() {
    let mut headers = HeaderMap::new();
    headers.insert("x-forwarded-proto", HeaderValue::from_static("http, https"));
    assert!(forwarded_over_plaintext(&headers));

    headers.remove("x-forwarded-proto");
    headers.insert(
        "cf-visitor",
        HeaderValue::from_static(r#"{"scheme":"http"}"#),
    );
    assert!(forwarded_over_plaintext(&headers));

    headers.insert("cf-visitor", HeaderValue::from_static("not-json"));
    assert!(!forwarded_over_plaintext(&headers));
}

#[test]
fn builds_an_https_redirect_with_the_original_path_and_query() {
    let origin = normalized_https_origin("https://api.be-spotted.org/path").unwrap();
    assert_eq!(origin, "https://api.be-spotted.org");

    let uri: Uri = "/health/live?probe=external".parse().unwrap();
    let location = https_redirect_location(&origin, &uri).unwrap();
    assert_eq!(
        location.to_str().unwrap(),
        "https://api.be-spotted.org/health/live?probe=external"
    );

    assert!(normalized_https_origin("http://api.be-spotted.org").is_none());
    assert!(normalized_https_origin("https://name:password@example.com").is_none());
}

#[test]
fn emits_a_one_year_hsts_policy() {
    let mut headers = HeaderMap::new();
    insert_hsts(&mut headers);
    assert_eq!(
        headers.get(header::STRICT_TRANSPORT_SECURITY).unwrap(),
        "max-age=31536000; includeSubDomains"
    );
}
