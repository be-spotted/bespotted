use crate::moderation_lab::{
    DryRunInput, SubmissionKind, dry_run_submission, lab_settings, lab_state, list_lab_audit,
    list_watch_cases, notes_with_status, submission_view, update_settings,
};
use crate::routes::admin_moderation_lab_eval::eval_router;
use crate::routes::admin_moderation_lab_image::image_router;
use crate::routes::admin_moderation_lab_watch::watch_router;
use crate::*;

/// Bumped when the panel needs a newer lab; the panel shows a notice instead
/// of the page while the server has no lab at all.
const LAB_API_VERSION: u32 = 1;

pub(crate) fn moderation_lab_router() -> Router<AppState> {
    Router::new()
        .route("/api/admin/moderation/lab/status", get(lab_status))
        .route("/api/admin/moderation/lab/dry-run", post(dry_run))
        .route("/api/admin/moderation/lab/settings", put(put_settings))
        .route("/api/admin/moderation/lab/audit", get(lab_audit))
        .merge(eval_router())
        .merge(watch_router())
        .merge(image_router())
}

async fn lab_status(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
) -> Result<Response, ApiError> {
    require_admin(&state, &user)?;
    let judge = state.moderation_judge.as_ref();
    let watch_cases = list_watch_cases(&state.db).await?.len();
    Ok(no_store_json(serde_json::json!({
        "labVersion": LAB_API_VERSION,
        "guard": {
            "configured": state.polish_guard_api_url.is_some(),
            "model": state.polish_guard_model,
            "threshold": state.polish_guard_threshold,
            "timeoutMs": u64::try_from(state.moderation_provider_timeout.as_millis()).unwrap_or(u64::MAX),
        },
        "openaiText": state.openai_api_key.is_some(),
        "failOpen": state.moderation_fail_open,
        "judge": {
            "configured": judge.is_some(),
            "paused": judge.is_some_and(ModerationJudge::paused),
            "timeoutMs": judge.map(|judge| u64::try_from(judge.timeout().as_millis()).unwrap_or(u64::MAX)),
            "holdsAnonymous": judge.is_some_and(ModerationJudge::holds_anonymous),
            "notesInPrompt": judge.is_some_and(|judge| judge.active_notes().is_some()),
        },
        "image": {
            "enabled": state.image_moderation.is_some(),
            "filter": state.image_moderation.as_ref().map(|_| format!("openai {}", state.openai_model)),
            "testerPerMinute": crate::moderation_lab::IMAGE_CHECKS_PER_MINUTE,
            "runbook": "docs/MEDIA_MODERATION.md",
        },
        "settings": lab_settings(&state.db).await?,
        "notes": {
            "active": notes_with_status(&state.db, "active").await?,
            "draft": notes_with_status(&state.db, "draft").await?,
            "maxNotes": MAX_JUDGE_NOTES,
            "maxNoteChars": MAX_JUDGE_NOTE_CHARS,
        },
        "watchCases": watch_cases,
    })))
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DryRunRequest {
    kind: SubmissionKind,
    #[serde(default)]
    anonymous: bool,
    text: String,
    #[serde(default)]
    topics: String,
    #[serde(default)]
    meetup_at: Option<String>,
    #[serde(default)]
    use_draft_notes: bool,
}

/// Runs the publish path's checks on a text without storing anything. The
/// text and the answer are not logged or kept.
async fn dry_run(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Json(input): Json<DryRunRequest>,
) -> Result<Response, ApiError> {
    require_admin(&state, &user)?;
    if input.text.chars().count() > 1_000 {
        return Err(ApiError::BadRequest(
            "Tekst może mieć najwyżej 1000 znaków.".into(),
        ));
    }
    let draft = match input.use_draft_notes {
        true => Some(
            notes_with_status(&state.db, "draft")
                .await?
                .ok_or_else(|| ApiError::NotFound("Nie ma szkicu notatek.".into()))?,
        ),
        false => None,
    };
    let lab = lab_state(&state);
    let lab_judge = match (&draft, state.moderation_judge.as_ref()) {
        (Some(draft), Some(judge)) => Some(LabJudge::new(
            judge,
            render_notes(&draft.lines).map(Arc::from),
        )),
        _ => None,
    };
    let submission = DryRunInput {
        kind: input.kind,
        anonymous: input.anonymous,
        text: input.text,
        topics: input.topics,
        meetup_at: input.meetup_at,
    };
    let trace =
        with_guard_payloads(dry_run_submission(&lab, &submission, lab_judge.as_ref())).await;
    let mut view = submission_view(&lab, trace).await;
    let notes_in_prompt = state
        .moderation_judge
        .as_ref()
        .is_some_and(|judge| judge.active_notes().is_some());
    view["notes"] = match (lab_judge.is_some(), notes_in_prompt) {
        (true, _) => "draft",
        (false, true) => "active",
        (false, false) => "none",
    }
    .into();
    Ok(no_store_json(view))
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SettingsInput {
    notes_enabled: Option<bool>,
    watch_cases_enabled: Option<bool>,
}

async fn put_settings(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Json(input): Json<SettingsInput>,
) -> Result<Response, ApiError> {
    require_admin(&state, &user)?;
    let settings = update_settings(
        &state,
        &user.0,
        input.notes_enabled,
        input.watch_cases_enabled,
    )
    .await?;
    Ok(no_store_json(settings))
}

async fn lab_audit(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
) -> Result<Response, ApiError> {
    require_admin(&state, &user)?;
    Ok(no_store_json(serde_json::json!({
        "items": list_lab_audit(&state.db, 50).await?,
    })))
}
