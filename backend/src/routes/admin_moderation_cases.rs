use crate::*;
use axum::http::HeaderValue;

const DEFAULT_CASE_LIMIT: i64 = 50;
const MAX_CASE_LIMIT: i64 = 100;

#[derive(Debug, FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ModerationCaseItem {
    id: String,
    actor_user_id: String,
    subject_type: String,
    subject_id: Option<String>,
    field: Option<String>,
    content: String,
    source: String,
    status: String,
    reviewer_user_id: Option<String>,
    reviewer_note: Option<String>,
    reviewed_at: Option<DateTime<Utc>>,
    created_at: DateTime<Utc>,
    updated_at: DateTime<Utc>,
    target_id: Option<String>,
    target_exists: bool,
    target_hidden: bool,
    /// An anonymous post held for the moderation judge, never published yet:
    /// approving publishes it, confirming discards it.
    target_held: bool,
}

/// The case with the spot or reply a published alert let through. The target
/// type is the case's subject_type.
const CASE_SELECT: &str = "SELECT c.id, c.actor_user_id, c.subject_type, c.subject_id, c.field,
            c.content, c.source, c.status, c.reviewer_user_id, c.reviewer_note,
            c.reviewed_at, c.created_at, c.updated_at, c.target_id,
            (target_spot.id IS NOT NULL OR target_reply.id IS NOT NULL) AS target_exists,
            COALESCE(target_spot.moderation_hidden_at, target_reply.moderation_hidden_at)
                IS NOT NULL AS target_hidden,
            held.id IS NOT NULL AS target_held
     FROM moderation_cases c
     LEFT JOIN scheduled_spots held
       ON held.review_case_id = c.id
      AND held.hold_state IN ('awaiting_judge', 'awaiting_person')
     LEFT JOIN spots target_spot
       ON c.subject_type = 'spot' AND target_spot.id = c.target_id
     LEFT JOIN replies target_reply
       ON c.subject_type = 'reply' AND target_reply.id = c.target_id";

pub(crate) async fn fetch_moderation_case(
    executor: impl sqlx::PgExecutor<'_>,
    id: &str,
) -> Result<ModerationCaseItem, ApiError> {
    sqlx::query_as::<_, ModerationCaseItem>(&format!("{CASE_SELECT} WHERE c.id = $1"))
        .bind(id)
        .fetch_one(executor)
        .await
        .map_err(ApiError::internal)
}

#[derive(Debug, Deserialize)]
pub(crate) struct ModerationCaseQuery {
    pub(crate) status: Option<String>,
    pub(crate) limit: Option<i64>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct ReviewModerationCaseInput {
    pub(crate) status: String,
    pub(crate) note: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct HideCaseTargetInput {
    pub(crate) note: Option<String>,
    pub(crate) notify_author: Option<bool>,
    pub(crate) rule: Option<String>,
    pub(crate) legal_basis: Option<String>,
}

pub(crate) async fn list_moderation_cases(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Query(query): Query<ModerationCaseQuery>,
) -> Result<Response, ApiError> {
    require_admin(&state, &user)?;
    let status = query
        .status
        .as_deref()
        .map(normalize_case_status)
        .transpose()?;
    let limit = query
        .limit
        .unwrap_or(DEFAULT_CASE_LIMIT)
        .clamp(1, MAX_CASE_LIMIT);
    // Before the read, so an alert for a case this list misses stays unread. Only
    // the open queue counts as seeing them, not the archive.
    if matches!(status.as_deref(), None | Some("pending" | "reviewing")) {
        mark_operator_alerts_read(&state.db, &user.0, OPERATOR_HELD_KIND).await;
    }
    let cases = sqlx::query_as::<_, ModerationCaseItem>(&format!(
        "{CASE_SELECT}
         WHERE (($1::text IS NULL AND c.status IN ('pending', 'reviewing')) OR c.status = $1)
         ORDER BY CASE c.source
                    WHEN 'crisis_held' THEN 0
                    WHEN 'self_harm_alert' THEN 0
                    WHEN 'held_for_review' THEN 1
                    WHEN 'model_alert' THEN 2
                    WHEN 'automatic_block' THEN 3
                    ELSE 4
                  END ASC,
                  c.created_at ASC, c.id ASC
         LIMIT $2"
    ))
    .bind(status)
    .bind(limit)
    .fetch_all(&state.db)
    .await
    .map_err(ApiError::internal)?;
    Ok(no_store(cases))
}

pub(crate) async fn review_moderation_case(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(id): Path<String>,
    Json(input): Json<ReviewModerationCaseInput>,
) -> Result<Response, ApiError> {
    require_admin(&state, &user)?;
    let next_status = normalize_case_status(&input.status)?;
    let terminal = matches!(next_status.as_str(), "approved" | "confirmed");
    let note = normalize_review_note(input.note, terminal)?;
    if next_status == "approved" {
        let is_media: Option<bool> = sqlx::query_scalar::<_, Option<bool>>(
            "SELECT field = 'media' FROM moderation_cases WHERE id = $1",
        )
        .bind(&id)
        .fetch_optional(&state.db)
        .await
        .map_err(ApiError::internal)?
        .flatten();
        if is_media == Some(true) {
            return Err(ApiError::Conflict(
                "Zdjęcia i filmu nie można zatwierdzić. Użytkownik może dodać inny plik.".into(),
            ));
        }
    }
    let mut transaction = state.db.begin().await.map_err(ApiError::internal)?;
    let updated: Option<String> = sqlx::query_scalar(
        "UPDATE moderation_cases
         SET status = $2,
             reviewer_user_id = $3,
             reviewer_note = COALESCE($4, reviewer_note),
             reviewed_at = CASE WHEN $2 IN ('approved', 'confirmed') THEN NOW() ELSE NULL END,
             updated_at = NOW()
         WHERE id = $1
           AND ((status = 'pending' AND $2 = 'reviewing')
             OR (status = 'reviewing' AND $2 IN ('pending', 'approved', 'confirmed')))
         RETURNING id",
    )
    .bind(&id)
    .bind(&next_status)
    .bind(&user.0)
    .bind(note.as_deref())
    .fetch_optional(&mut *transaction)
    .await
    .map_err(ApiError::internal)?;
    // A post the judge hid after publication comes back with its approval.
    let judged = match (&updated, note.as_deref()) {
        (Some(id), Some(note)) if next_status == "approved" => {
            restore_judged_targets(&mut transaction, id, &user.0, note).await?
        }
        _ => false,
    };
    // An anonymous post held for the judge goes live with its approval, and
    // is never published when the hold is confirmed.
    let (released, dropped) = match &updated {
        Some(id) if next_status == "approved" => (
            release_held_spot_for_case(&mut transaction, id).await?,
            Vec::new(),
        ),
        Some(id) if next_status == "confirmed" => {
            (false, drop_held_spot_for_case(&mut transaction, id).await?)
        }
        _ => (false, Vec::new()),
    };
    let case = match updated {
        Some(id) => Some(fetch_moderation_case(&mut *transaction, &id).await?),
        None => None,
    };
    // An alert was published already: "approved" would tell the author their
    // post was approved, which they never asked for. A post the judge hid has
    // its restore notice.
    if let Some(case) = case.as_ref().filter(|case| {
        case.status == "approved"
            && !judged
            && !released
            && !matches!(case.source.as_str(), "self_harm_alert" | "model_alert")
    }) {
        notify_case_approved(&mut transaction, &case.id).await;
    }
    transaction.commit().await.map_err(ApiError::internal)?;
    for leftovers in dropped {
        leftovers.discard(&state.db).await;
    }
    if judged {
        clear_all_response_caches(&state).await;
    }
    case.map(no_store)
        .ok_or_else(|| ApiError::Conflict("Sprawa nie istnieje albo zmieniła już stan.".into()))
}

/// Hides the spot or reply a published alert let through, and closes the case.
pub(crate) async fn hide_moderation_case_target(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(id): Path<String>,
    Json(input): Json<HideCaseTargetInput>,
) -> Result<Response, ApiError> {
    require_admin(&state, &user)?;
    let note = normalize_operator_note(input.note, true)?.expect("required note");
    let notify_author = input.notify_author.unwrap_or(true);
    let ground = normalize_hide_ground(input.rule, input.legal_basis)?;
    let case = hide_case_target(&state.db, &id, &user.0, &note, notify_author, &ground).await?;
    clear_all_response_caches(&state).await;
    Ok(no_store(case))
}

fn normalize_case_status(raw: &str) -> Result<String, ApiError> {
    let status = raw.trim().to_ascii_lowercase();
    if ["pending", "reviewing", "approved", "confirmed"].contains(&status.as_str()) {
        Ok(status)
    } else {
        Err(ApiError::BadRequest(
            "Nieznany status sprawy moderacyjnej.".into(),
        ))
    }
}

fn normalize_review_note(raw: Option<String>, required: bool) -> Result<Option<String>, ApiError> {
    let note = raw
        .map(|value| value.trim().to_owned())
        .filter(|value| !value.is_empty());
    if note
        .as_ref()
        .is_some_and(|value| value.chars().count() > 500 || value.chars().any(char::is_control))
    {
        return Err(ApiError::BadRequest(
            "Notatka może mieć maksymalnie 500 znaków.".into(),
        ));
    }
    if required && note.is_none() {
        return Err(ApiError::BadRequest(
            "Końcowa decyzja wymaga krótkiej notatki.".into(),
        ));
    }
    Ok(note)
}

fn no_store(value: impl Serialize) -> Response {
    let mut response = Json(value).into_response();
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response
}
