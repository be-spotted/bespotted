use crate::moderation_action_store::*;
use crate::*;
use axum::http::HeaderValue;

pub(crate) const MAX_OPERATOR_NOTE_CHARS: usize = 500;

#[derive(Debug, FromRow)]
struct ReportTargetRow {
    id: String,
    target_type: String,
    target_id: String,
    status: String,
}

#[derive(Debug, FromRow, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ModerationActionItem {
    pub(crate) id: String,
    pub(crate) action_type: String,
    pub(crate) target_type: String,
    pub(crate) target_id: String,
    pub(crate) report_id: Option<String>,
    pub(crate) actor_user_id: String,
    pub(crate) note: String,
    pub(crate) related_action_id: Option<String>,
    pub(crate) author_notice_suppressed: bool,
    pub(crate) created_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct RestoreModerationTargetInput {
    pub(crate) target_type: String,
    pub(crate) target_id: String,
    pub(crate) note: String,
}

pub(crate) async fn hide_report_target(
    db: &PgPool,
    report_id: &str,
    actor_user_id: &str,
    note: &str,
    notify_author: bool,
    ground: &HideGround,
) -> Result<ModerationReportItem, ApiError> {
    let mut transaction = db.begin().await.map_err(ApiError::internal)?;
    let report = sqlx::query_as::<_, ReportTargetRow>(
        "SELECT id, target_type, target_id, status
         FROM reports
         WHERE id = $1
         FOR UPDATE",
    )
    .bind(report_id)
    .fetch_optional(&mut *transaction)
    .await
    .map_err(ApiError::internal)?
    .ok_or_else(|| ApiError::NotFound("Nie znaleziono zgłoszenia.".into()))?;

    if report.status != "reviewing" {
        return Err(ApiError::Conflict(format!(
            "Niedozwolone przejście statusu: {} -> actioned.",
            report.status
        )));
    }
    if report.target_type == "user" {
        return Err(ApiError::Conflict(
            "Zgłoszenie użytkownika wymaga ręcznej drugiej recenzji w Clerk; ta akcja obsługuje tylko spot lub reply.".into(),
        ));
    }
    if !matches!(report.target_type.as_str(), "spot" | "reply") {
        return Err(ApiError::Conflict(
            "Typ celu nie obsługuje akcji hide_target.".into(),
        ));
    }

    lock_unhidden_target(&mut transaction, &report.target_type, &report.target_id).await?;
    let action_id = Uuid::new_v4().to_string();
    insert_action(
        &mut transaction,
        NewModerationAction {
            id: &action_id,
            action_type: "hide_target",
            target_type: &report.target_type,
            target_id: &report.target_id,
            report_id: Some(&report.id),
            case_id: None,
            actor_user_id,
            note,
            related_action_id: None,
            author_notice_suppressed: !notify_author,
            ground: Some(ground),
            automated_detection: false,
        },
    )
    .await?;
    apply_hide(
        &mut transaction,
        &report.target_type,
        &report.target_id,
        &action_id,
    )
    .await?;
    notify_action_author(&mut transaction, &action_id).await;

    let updated = sqlx::query_as::<_, ModerationReportItem>(
        "UPDATE reports
         SET status = 'actioned', reviewer_user_id = $2, reviewed_at = NOW(),
             reviewer_note = $3, updated_at = NOW()
         WHERE id = $1 AND status = 'reviewing'
         RETURNING id, target_type, target_id, reason, status, created_at,
                   reviewer_user_id AS reviewer_id, reviewed_at,
                   reviewer_note AS note, updated_at",
    )
    .bind(report_id)
    .bind(actor_user_id)
    .bind(note)
    .fetch_one(&mut *transaction)
    .await
    .map_err(ApiError::internal)?;
    notify_report_outcome(&mut transaction, report_id).await;
    close_reports_covered_by_hide(
        &mut transaction,
        &report.target_type,
        &report.target_id,
        &action_id,
        actor_user_id,
        note,
    )
    .await?;
    transaction.commit().await.map_err(ApiError::internal)?;
    Ok(updated)
}

pub(crate) async fn restore_moderation_target(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Json(input): Json<RestoreModerationTargetInput>,
) -> Result<Response, ApiError> {
    require_admin(&state, &user)?;
    let target_type = normalize_action_target_type(&input.target_type)?;
    let target_id = normalize_action_target_id(&input.target_id)?;
    let note = normalize_operator_note(Some(input.note), true)?.expect("required note");
    let action = restore_target(&state.db, &target_type, &target_id, &user.0, &note).await?;
    clear_all_response_caches(&state).await;
    Ok(no_store_action_json(action))
}

async fn restore_target(
    db: &PgPool,
    target_type: &str,
    target_id: &str,
    actor_user_id: &str,
    note: &str,
) -> Result<ModerationActionItem, ApiError> {
    let mut transaction = db.begin().await.map_err(ApiError::internal)?;
    let hide_action_id = lock_hidden_target(&mut transaction, target_type, target_id).await?;
    let hide_action: (Option<String>, String, String) = sqlx::query_as(
        "SELECT report_id, target_type, target_id
         FROM moderation_actions
         WHERE id = $1 AND action_type = 'hide_target'",
    )
    .bind(&hide_action_id)
    .fetch_optional(&mut *transaction)
    .await
    .map_err(ApiError::internal)?
    .ok_or_else(|| ApiError::Conflict("Brakuje pierwotnej akcji ukrycia.".into()))?;
    if hide_action.1 != target_type || hide_action.2 != target_id {
        return Err(ApiError::Conflict(
            "Przywrócenie musi wskazywać główny cel pierwotnej akcji ukrycia.".into(),
        ));
    }

    let restore_id = Uuid::new_v4().to_string();
    insert_action(
        &mut transaction,
        NewModerationAction {
            id: &restore_id,
            action_type: "restore_target",
            target_type,
            target_id,
            report_id: hide_action.0.as_deref(),
            case_id: None,
            actor_user_id,
            note,
            related_action_id: Some(&hide_action_id),
            author_notice_suppressed: false,
            ground: None,
            automated_detection: false,
        },
    )
    .await?;
    apply_restore(&mut transaction, target_type, target_id, &hide_action_id).await?;
    notify_action_author(&mut transaction, &restore_id).await;
    let action = fetch_action(&mut transaction, &restore_id).await?;
    transaction.commit().await.map_err(ApiError::internal)?;
    Ok(action)
}

pub(crate) fn normalize_operator_note(
    raw: Option<String>,
    required: bool,
) -> Result<Option<String>, ApiError> {
    let note = raw.map(|value| value.trim().to_owned());
    if note.as_ref().is_some_and(|value| {
        value.chars().count() > MAX_OPERATOR_NOTE_CHARS || value.chars().any(char::is_control)
    }) {
        return Err(ApiError::BadRequest(
            "Notatka może mieć maksymalnie 500 znaków i jedną linię.".into(),
        ));
    }
    let note = note.filter(|value| !value.is_empty());
    if required && note.is_none() {
        return Err(ApiError::BadRequest(
            "Ta operacja wymaga krótkiej notatki operacyjnej.".into(),
        ));
    }
    Ok(note)
}

pub(crate) fn normalize_action_target_type(raw: &str) -> Result<String, ApiError> {
    let value = raw.trim().to_ascii_lowercase();
    match value.as_str() {
        "spot" | "reply" => Ok(value),
        _ => Err(ApiError::BadRequest(
            "Akcja moderacyjna obsługuje tylko spot lub reply.".into(),
        )),
    }
}

pub(crate) fn normalize_action_target_id(raw: &str) -> Result<String, ApiError> {
    let value = raw.trim();
    if value.is_empty() || value.chars().count() > 128 || value.chars().any(char::is_control) {
        return Err(ApiError::BadRequest(
            "Nieprawidłowy identyfikator celu.".into(),
        ));
    }
    Ok(value.to_owned())
}

pub(crate) fn no_store_action_json(value: impl Serialize) -> Response {
    let mut response = Json(value).into_response();
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response.headers_mut().insert(
        header::X_CONTENT_TYPE_OPTIONS,
        HeaderValue::from_static("nosniff"),
    );
    response
}
