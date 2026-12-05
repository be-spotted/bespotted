use crate::*;
use axum::http::{HeaderValue, header};
use tokio::time::timeout;

const READINESS_TIMEOUT: StdDuration = StdDuration::from_secs(2);

pub(crate) async fn health_live() -> Response {
    health_response(StatusCode::OK, "ok")
}

pub(crate) async fn health_ready(State(state): State<AppState>) -> Response {
    let check = timeout(
        READINESS_TIMEOUT,
        sqlx::query_scalar::<_, i32>("SELECT 1").fetch_one(&state.db),
    )
    .await;
    match check {
        Ok(Ok(1)) => health_response(StatusCode::OK, "ok"),
        Ok(Ok(_)) => {
            tracing::error!("Database readiness query returned an unexpected value");
            health_response(StatusCode::SERVICE_UNAVAILABLE, "not_ready")
        }
        Ok(Err(error)) => {
            tracing::error!(%error, "Database readiness query failed");
            health_response(StatusCode::SERVICE_UNAVAILABLE, "not_ready")
        }
        Err(_) => {
            tracing::error!("Database readiness query timed out");
            health_response(StatusCode::SERVICE_UNAVAILABLE, "not_ready")
        }
    }
}

fn health_response(status: StatusCode, value: &str) -> Response {
    let mut response = (status, Json(serde_json::json!({ "status": value }))).into_response();
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response.headers_mut().insert(
        header::X_CONTENT_TYPE_OPTIONS,
        HeaderValue::from_static("nosniff"),
    );
    response
}
