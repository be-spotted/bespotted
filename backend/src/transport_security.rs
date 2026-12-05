use std::{env, sync::OnceLock};

use axum::{
    extract::Request,
    http::{HeaderMap, HeaderValue, StatusCode, Uri, header},
    middleware::Next,
    response::{IntoResponse, Response},
};

const HSTS_VALUE: &str = "max-age=31536000; includeSubDomains";
static PUBLIC_HTTPS_ORIGIN: OnceLock<Option<String>> = OnceLock::new();

pub(crate) async fn enforce_transport_security(request: Request, next: Next) -> Response {
    if forwarded_over_plaintext(request.headers())
        && let Some(location) =
            public_https_origin().and_then(|origin| https_redirect_location(origin, request.uri()))
    {
        let mut response = StatusCode::PERMANENT_REDIRECT.into_response();
        response.headers_mut().insert(header::LOCATION, location);
        insert_hsts(response.headers_mut());
        return response;
    }

    let mut response = next.run(request).await;
    insert_hsts(response.headers_mut());
    response
}

fn public_https_origin() -> Option<&'static str> {
    PUBLIC_HTTPS_ORIGIN
        .get_or_init(|| {
            env::var("PUBLIC_BASE_URL")
                .ok()
                .and_then(|value| normalized_https_origin(&value))
        })
        .as_deref()
}

pub(crate) fn forwarded_over_plaintext(headers: &HeaderMap) -> bool {
    let x_forwarded_http = headers
        .get("x-forwarded-proto")
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.split(',').next())
        .is_some_and(|value| value.trim().eq_ignore_ascii_case("http"));
    if x_forwarded_http {
        return true;
    }

    headers
        .get("cf-visitor")
        .and_then(|value| value.to_str().ok())
        .and_then(|value| serde_json::from_str::<serde_json::Value>(value).ok())
        .and_then(|value| {
            value
                .get("scheme")
                .and_then(|scheme| scheme.as_str())
                .map(str::to_owned)
        })
        .is_some_and(|scheme| scheme.eq_ignore_ascii_case("http"))
}

pub(crate) fn normalized_https_origin(value: &str) -> Option<String> {
    let parsed = reqwest::Url::parse(value.trim()).ok()?;
    if parsed.scheme() != "https"
        || !parsed.username().is_empty()
        || parsed.password().is_some()
        || parsed.host_str().is_none()
    {
        return None;
    }
    Some(parsed.origin().ascii_serialization())
}

pub(crate) fn https_redirect_location(origin: &str, uri: &Uri) -> Option<HeaderValue> {
    let path_and_query = uri
        .path_and_query()
        .map(|value| value.as_str())
        .unwrap_or("/");
    HeaderValue::from_str(&format!("{origin}{path_and_query}")).ok()
}

pub(crate) fn insert_hsts(headers: &mut HeaderMap) {
    headers.insert(
        header::STRICT_TRANSPORT_SECURITY,
        HeaderValue::from_static(HSTS_VALUE),
    );
}
