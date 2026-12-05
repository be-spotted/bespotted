use crate::moderation_lab::{
    WatchCaseInput, create_watch_case, delete_watch_case, list_watch_cases, update_watch_case,
    watch_cases_jsonl,
};
use crate::*;

pub(crate) fn watch_router() -> Router<AppState> {
    Router::new()
        .route(
            "/api/admin/moderation/lab/watch-cases",
            get(list_cases).post(create_case),
        )
        .route(
            "/api/admin/moderation/lab/watch-cases/export",
            get(export_cases),
        )
        .route(
            "/api/admin/moderation/lab/watch-cases/{id}",
            patch(update_case).delete(delete_case),
        )
}

async fn list_cases(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
) -> Result<Response, ApiError> {
    require_admin(&state, &user)?;
    Ok(no_store_json(serde_json::json!({
        "items": list_watch_cases(&state.db).await?,
    })))
}

async fn create_case(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Json(input): Json<WatchCaseInput>,
) -> Result<Response, ApiError> {
    require_admin(&state, &user)?;
    let case = create_watch_case(&state.db, &user.0, input).await?;
    let mut response = no_store_json(case);
    *response.status_mut() = StatusCode::CREATED;
    Ok(response)
}

async fn update_case(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(id): Path<String>,
    Json(input): Json<WatchCaseInput>,
) -> Result<Response, ApiError> {
    require_admin(&state, &user)?;
    Ok(no_store_json(
        update_watch_case(&state.db, &user.0, &id, input).await?,
    ))
}

async fn delete_case(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(id): Path<String>,
) -> Result<StatusCode, ApiError> {
    require_admin(&state, &user)?;
    delete_watch_case(&state.db, &user.0, &id).await?;
    Ok(StatusCode::NO_CONTENT)
}

/// JSON Lines in the fixture format, to commit next to the eval files.
async fn export_cases(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
) -> Result<Response, ApiError> {
    require_admin(&state, &user)?;
    let body = watch_cases_jsonl(&list_watch_cases(&state.db).await?);
    Ok((
        [
            (header::CONTENT_TYPE, "application/x-ndjson; charset=utf-8"),
            (header::CACHE_CONTROL, "no-store"),
            (
                header::CONTENT_DISPOSITION,
                "attachment; filename=\"watch_cases.jsonl\"",
            ),
        ],
        body,
    )
        .into_response())
}
