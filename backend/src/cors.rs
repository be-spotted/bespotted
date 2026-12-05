use crate::*;
use axum::http::{HeaderValue, Method, Uri};
use tower_http::cors::AllowOrigin;

pub(crate) fn configured_cors_layer() -> Result<CorsLayer> {
    let configured = env::var("CORS_ALLOWED_ORIGINS").unwrap_or_default();

    if !is_production_environment() && configured.trim().is_empty() {
        return Ok(CorsLayer::permissive());
    }

    Ok(cors_layer_for_origins(parse_cors_allowed_origins(
        &configured,
    )?))
}

pub(crate) fn cors_layer_for_origins(origins: Vec<HeaderValue>) -> CorsLayer {
    let layer = CorsLayer::new()
        .allow_methods([
            Method::GET,
            Method::POST,
            Method::PUT,
            Method::PATCH,
            Method::DELETE,
        ])
        .allow_headers([header::AUTHORIZATION, header::CONTENT_TYPE]);
    if origins.is_empty() {
        layer
    } else {
        layer.allow_origin(AllowOrigin::list(origins))
    }
}

pub(crate) fn parse_cors_allowed_origins(raw: &str) -> Result<Vec<HeaderValue>> {
    raw.split(',')
        .map(str::trim)
        .filter(|origin| !origin.is_empty())
        .map(|origin| {
            if origin == "*" {
                anyhow::bail!("CORS wildcard is not allowed in explicit origin configuration");
            }
            let normalized = origin.trim_end_matches('/');
            let uri: Uri = normalized
                .parse()
                .with_context(|| format!("Invalid CORS origin: {origin}"))?;
            let scheme = uri.scheme_str().unwrap_or_default();
            let authority = uri
                .authority()
                .map(|value| value.as_str())
                .unwrap_or_default();
            if !matches!(scheme, "http" | "https")
                || authority.is_empty()
                || authority.contains('@')
                || uri
                    .path_and_query()
                    .is_some_and(|value| value.as_str() != "/")
            {
                anyhow::bail!("CORS origin must contain only an HTTP(S) scheme and host: {origin}");
            }
            HeaderValue::from_str(normalized)
                .with_context(|| format!("Invalid CORS origin header: {origin}"))
        })
        .collect()
}
