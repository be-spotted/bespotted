use crate::*;
use axum::http::{HeaderMap, HeaderValue};
use tokio::sync::OwnedSemaphorePermit;

pub(crate) const DEFAULT_TILE_UPSTREAM_BASE_URL: &str = "https://tiles.openfreemap.org";
const TILE_CACHE_CONTROL: &str = "public, max-age=86400";
const MAX_TILE_STYLE_BYTES: usize = 2 * 1024 * 1024;
const MAX_TILE_ASSET_BYTES: usize = 20 * 1024 * 1024;

pub(crate) async fn get_tile_style(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(style): Path<String>,
) -> Result<Response, ApiError> {
    let _permit = match try_acquire_tile_slot(&state.tile_proxy_semaphore) {
        Some(permit) => permit,
        None => return Ok(tile_saturated_response()),
    };
    let style = match style.as_str() {
        "liberty" | "dark" => style,
        _ => return Err(ApiError::NotFound("Nie znaleziono stylu mapy.".into())),
    };
    let upstream_base = state.tile_upstream_base_url.trim_end_matches('/');
    let public_base = tile_public_base_url(&headers);
    let upstream_url = format!("{upstream_base}/styles/{style}");
    let response = match state.tile_http_client.get(&upstream_url).send().await {
        Ok(response) => response,
        Err(error) => return Ok(tile_upstream_failure(error)),
    };
    let status =
        StatusCode::from_u16(response.status().as_u16()).unwrap_or(StatusCode::BAD_GATEWAY);
    if !status.is_success() {
        return Ok(tile_error_response(status));
    }
    let bytes = limited_response_bytes(response, MAX_TILE_STYLE_BYTES).await?;
    let mut style_json: Value = serde_json::from_slice(&bytes).map_err(ApiError::internal)?;
    rewrite_tile_urls(&mut style_json, upstream_base, &public_base);
    json_response(style_json)
}

pub(crate) async fn proxy_openfreemap_asset(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(path): Path<String>,
) -> Result<Response, ApiError> {
    let _permit = match try_acquire_tile_slot(&state.tile_proxy_semaphore) {
        Some(permit) => permit,
        None => return Ok(tile_saturated_response()),
    };
    let path = normalize_proxy_path(&path)?;
    let upstream_base = state.tile_upstream_base_url.trim_end_matches('/');
    let public_base = tile_public_base_url(&headers);
    let upstream_url = format!("{upstream_base}/{path}");
    let response = match state.tile_http_client.get(&upstream_url).send().await {
        Ok(response) => response,
        Err(error) => return Ok(tile_upstream_failure(error)),
    };
    let status =
        StatusCode::from_u16(response.status().as_u16()).unwrap_or(StatusCode::BAD_GATEWAY);
    if !status.is_success() {
        return Ok(tile_error_response(status));
    }

    let content_type = response
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .unwrap_or("application/octet-stream")
        .to_owned();
    let bytes = limited_response_bytes(response, MAX_TILE_ASSET_BYTES).await?;

    if content_type.contains("json") {
        let mut payload: Value = serde_json::from_slice(&bytes).map_err(ApiError::internal)?;
        rewrite_tile_urls(&mut payload, upstream_base, &public_base);
        return json_response(payload);
    }

    Response::builder()
        .status(StatusCode::OK)
        .header(header::CACHE_CONTROL, TILE_CACHE_CONTROL)
        .header(header::CONTENT_TYPE, content_type)
        .body(Body::from(bytes))
        .map_err(ApiError::internal)
}

async fn limited_response_bytes(
    mut response: reqwest::Response,
    max_bytes: usize,
) -> Result<Vec<u8>, ApiError> {
    if response
        .content_length()
        .is_some_and(|length| length > max_bytes as u64)
    {
        return Err(ApiError::internal("Upstream tile response is too large"));
    }
    let mut body = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(ApiError::internal)? {
        if body.len().saturating_add(chunk.len()) > max_bytes {
            return Err(ApiError::internal("Upstream tile response is too large"));
        }
        body.extend_from_slice(&chunk);
    }
    Ok(body)
}

pub(crate) fn normalize_proxy_path(path: &str) -> Result<String, ApiError> {
    let path = path.trim_start_matches('/');
    if path.is_empty() || path.contains("..") || path.contains('\\') {
        return Err(ApiError::BadRequest(
            "Nieprawidłowa ścieżka kafelka.".into(),
        ));
    }
    let allowed = path == "planet"
        || path.starts_with("planet/")
        || path.starts_with("natural_earth/")
        || path.starts_with("fonts/")
        || path.starts_with("sprites/");
    if !allowed {
        return Err(ApiError::NotFound("Nie znaleziono zasobu mapy.".into()));
    }
    Ok(path.replace(' ', "%20"))
}

fn tile_public_base_url(headers: &HeaderMap) -> String {
    if let Ok(value) = env::var("TILE_PUBLIC_BASE_URL") {
        let value = value.trim().trim_end_matches('/');
        if !value.is_empty() {
            return value.to_owned();
        }
    }
    let proto = headers
        .get("x-forwarded-proto")
        .and_then(|value| value.to_str().ok())
        .unwrap_or("http");
    let host = headers
        .get("x-forwarded-host")
        .or_else(|| headers.get(header::HOST))
        .and_then(|value| value.to_str().ok())
        .map(str::to_owned)
        .or_else(|| {
            env::var("PUBLIC_BASE_URL")
                .ok()
                .map(|value| value.trim().trim_end_matches('/').to_owned())
                .filter(|value| !value.is_empty())
                .and_then(|value| value.split("://").nth(1).map(str::to_owned))
        })
        .unwrap_or_else(|| "127.0.0.1:8787".to_owned());
    format!("{proto}://{host}/tiles")
}

pub(crate) fn rewrite_tile_urls(value: &mut Value, upstream_base: &str, tile_base: &str) {
    match value {
        Value::String(url) => {
            if let Some(path) = url.strip_prefix(upstream_base) {
                *url = format!("{tile_base}/openfreemap{path}");
            }
        }
        Value::Array(items) => {
            for item in items {
                rewrite_tile_urls(item, upstream_base, tile_base);
            }
        }
        Value::Object(map) => {
            for item in map.values_mut() {
                rewrite_tile_urls(item, upstream_base, tile_base);
            }
        }
        _ => {}
    }
}

fn json_response(value: Value) -> Result<Response, ApiError> {
    serde_json::to_vec(&value)
        .map_err(ApiError::internal)
        .and_then(|bytes| {
            Response::builder()
                .status(StatusCode::OK)
                .header(header::CACHE_CONTROL, TILE_CACHE_CONTROL)
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(bytes))
                .map_err(ApiError::internal)
        })
}

pub(crate) fn try_acquire_tile_slot(semaphore: &Arc<Semaphore>) -> Option<OwnedSemaphorePermit> {
    semaphore.clone().try_acquire_owned().ok()
}

pub(crate) fn tile_saturated_response() -> Response {
    let mut response = tile_error_response(StatusCode::SERVICE_UNAVAILABLE);
    response
        .headers_mut()
        .insert(header::RETRY_AFTER, HeaderValue::from_static("1"));
    response
}

fn tile_upstream_failure(error: reqwest::Error) -> Response {
    let status = if error.is_timeout() {
        StatusCode::GATEWAY_TIMEOUT
    } else {
        StatusCode::BAD_GATEWAY
    };
    tracing::warn!(%error, "Tile upstream request failed");
    tile_error_response(status)
}

fn tile_error_response(status: StatusCode) -> Response {
    let mut response = (
        status,
        Json(serde_json::json!({ "error": "Zasób mapy jest chwilowo niedostępny." })),
    )
        .into_response();
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response.headers_mut().insert(
        header::X_CONTENT_TYPE_OPTIONS,
        HeaderValue::from_static("nosniff"),
    );
    response
}
