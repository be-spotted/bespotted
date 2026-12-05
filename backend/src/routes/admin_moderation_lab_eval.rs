use crate::moderation_lab::{
    Activation, EvalOptions, activate_draft, cancel_eval_run, discard_draft, eval_run_detail,
    list_eval_runs, list_notes_versions, restore_previous_notes, save_draft, start_eval_run,
};
use crate::*;

pub(crate) fn eval_router() -> Router<AppState> {
    Router::new()
        .route(
            "/api/admin/moderation/lab/eval/runs",
            get(list_runs).post(start_run),
        )
        .route("/api/admin/moderation/lab/eval/runs/{id}", get(get_run))
        .route(
            "/api/admin/moderation/lab/eval/runs/{id}/cancel",
            post(cancel_run),
        )
        .route("/api/admin/moderation/lab/notes", get(list_notes))
        .route(
            "/api/admin/moderation/lab/notes/draft",
            put(put_draft).delete(delete_draft),
        )
        .route(
            "/api/admin/moderation/lab/notes/activate",
            post(activate_notes),
        )
        .route(
            "/api/admin/moderation/lab/notes/restore",
            post(restore_notes),
        )
}

async fn list_runs(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
) -> Result<Response, ApiError> {
    require_admin(&state, &user)?;
    Ok(no_store_json(serde_json::json!({
        "items": list_eval_runs(&state.db).await?,
    })))
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StartRunInput {
    #[serde(default)]
    draft: bool,
}

async fn start_run(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Json(input): Json<StartRunInput>,
) -> Result<Response, ApiError> {
    require_admin(&state, &user)?;
    let id = start_eval_run(&state, &user.0, EvalOptions { draft: input.draft }).await?;
    let mut response = no_store_json(serde_json::json!({ "id": id }));
    *response.status_mut() = StatusCode::ACCEPTED;
    Ok(response)
}

async fn get_run(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(id): Path<String>,
) -> Result<Response, ApiError> {
    require_admin(&state, &user)?;
    Ok(no_store_json(eval_run_detail(&state.db, &id).await?))
}

async fn cancel_run(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(id): Path<String>,
) -> Result<StatusCode, ApiError> {
    require_admin(&state, &user)?;
    cancel_eval_run(&state, &user.0, &id).await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn list_notes(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
) -> Result<Response, ApiError> {
    require_admin(&state, &user)?;
    Ok(no_store_json(serde_json::json!({
        "items": list_notes_versions(&state.db).await?,
    })))
}

#[derive(Debug, Deserialize)]
struct DraftInput {
    lines: Vec<String>,
}

async fn put_draft(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Json(input): Json<DraftInput>,
) -> Result<Response, ApiError> {
    require_admin(&state, &user)?;
    Ok(no_store_json(
        save_draft(&state.db, &user.0, &input.lines).await?,
    ))
}

async fn delete_draft(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
) -> Result<StatusCode, ApiError> {
    require_admin(&state, &user)?;
    discard_draft(&state.db, &user.0).await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ActivateInput {
    run_id: String,
    #[serde(default)]
    confirm_regressions: bool,
}

/// Activates the draft notes after its eval run. When the draft breaks cases
/// that passed, or the judge skipped cases, the answer is `409` with the list,
/// and the same call with `confirmRegressions` activates it.
async fn activate_notes(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Json(input): Json<ActivateInput>,
) -> Result<Response, ApiError> {
    require_admin(&state, &user)?;
    match activate_draft(&state, &user.0, &input.run_id, input.confirm_regressions).await? {
        Activation::Activated(active) => Ok(no_store_json(active)),
        Activation::NeedsConfirmation {
            regressions,
            unjudged,
        } => {
            let mut response = no_store_json(serde_json::json!({
                "error": "Szkic psuje przypadki, które przechodziły, albo sędzia nie odpowiedział o części przypadków. Potwierdź, aby mimo to włączyć.",
                "code": "confirmation_required",
                "regressions": regressions,
                "unjudged": unjudged,
            }));
            *response.status_mut() = StatusCode::CONFLICT;
            Ok(response)
        }
    }
}

async fn restore_notes(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
) -> Result<Response, ApiError> {
    require_admin(&state, &user)?;
    let restored = restore_previous_notes(&state, &user.0).await?;
    Ok(no_store_json(serde_json::json!({ "active": restored })))
}
