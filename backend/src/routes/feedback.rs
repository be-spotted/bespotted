use crate::*;
use axum::http::HeaderValue;

pub(crate) const FEEDBACK_ACTION: &str = "feedback";
pub(crate) const FEEDBACK_RATE_LIMIT_PER_HOUR: i64 = 5;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct NewFeedbackInput {
    pub(crate) category: String,
    pub(crate) message: String,
    pub(crate) app_version: Option<String>,
}

#[derive(Debug, FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct FeedbackItem {
    id: String,
    user_id: String,
    category: String,
    message: String,
    app_version: Option<String>,
    status: String,
    reviewer_user_id: Option<String>,
    reviewer_note: Option<String>,
    reviewed_at: Option<DateTime<Utc>>,
    created_at: DateTime<Utc>,
    updated_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct FeedbackQuery {
    pub(crate) status: Option<String>,
    pub(crate) limit: Option<i64>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct ReviewFeedbackInput {
    pub(crate) status: String,
    pub(crate) note: Option<String>,
}

pub(crate) async fn create_feedback(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Json(input): Json<NewFeedbackInput>,
) -> Result<(StatusCode, Json<Value>), ApiError> {
    require_feature_enabled(
        state.runtime_features.feedback_enabled,
        "Formularz feedbacku jest chwilowo niedostępny.",
    )?;
    let category = normalize_category(&input.category)?;
    let message = input.message.trim();
    if !(3..=2000).contains(&message.chars().count())
        || message
            .chars()
            .any(|value| value.is_control() && !matches!(value, '\n' | '\r' | '\t'))
    {
        return Err(ApiError::BadRequest(
            "Wiadomość musi mieć 3-2000 znaków.".into(),
        ));
    }
    let app_version = input
        .app_version
        .map(|value| {
            value
                .trim()
                .chars()
                .filter(|character| !character.is_control())
                .take(64)
                .collect::<String>()
        })
        .filter(|value| !value.is_empty());
    enforce_action_rate_limit(
        &state.db,
        &user.0,
        FEEDBACK_ACTION,
        FEEDBACK_RATE_LIMIT_PER_HOUR,
        ChronoDuration::hours(1),
    )
    .await?;
    let id = Uuid::new_v4().to_string();
    sqlx::query(
        "INSERT INTO feedback_items
            (id, user_id, category, message, app_version, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, NOW(), NOW())",
    )
    .bind(&id)
    .bind(&user.0)
    .bind(category)
    .bind(message)
    .bind(app_version)
    .execute(&state.db)
    .await
    .map_err(ApiError::internal)?;
    notify_operators(&state, OPERATOR_FEEDBACK_KIND, &user.0).await;
    Ok((StatusCode::CREATED, Json(serde_json::json!({ "id": id }))))
}

pub(crate) async fn list_feedback(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Query(query): Query<FeedbackQuery>,
) -> Result<Response, ApiError> {
    require_admin(&state, &user)?;
    let status = query.status.as_deref().map(normalize_status).transpose()?;
    let limit = query.limit.unwrap_or(50).clamp(1, 100);
    // Before the read, so an alert for an item this list misses stays unread.
    mark_operator_alerts_read(&state.db, &user.0, OPERATOR_FEEDBACK_KIND).await;
    let items = sqlx::query_as::<_, FeedbackItem>(
        "SELECT id, user_id, category, message, app_version, status,
                reviewer_user_id, reviewer_note, reviewed_at, created_at, updated_at
         FROM feedback_items
         WHERE (($1::text IS NULL AND status IN ('pending', 'reviewing')) OR status = $1)
         ORDER BY created_at ASC, id ASC LIMIT $2",
    )
    .bind(status)
    .bind(limit)
    .fetch_all(&state.db)
    .await
    .map_err(ApiError::internal)?;
    Ok(no_store(items))
}

pub(crate) async fn review_feedback(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(id): Path<String>,
    Json(input): Json<ReviewFeedbackInput>,
) -> Result<Response, ApiError> {
    require_admin(&state, &user)?;
    let next = normalize_status(&input.status)?;
    let terminal = matches!(next.as_str(), "resolved" | "dismissed");
    let note = input
        .note
        .map(|value| value.trim().to_owned())
        .filter(|value| !value.is_empty());
    if note
        .as_ref()
        .is_some_and(|value| value.chars().count() > 500)
        || terminal && note.is_none()
    {
        return Err(ApiError::BadRequest(
            "Końcowa decyzja wymaga notatki do 500 znaków.".into(),
        ));
    }
    let item = sqlx::query_as::<_, FeedbackItem>(
        "UPDATE feedback_items
         SET status = $2, reviewer_user_id = $3,
             reviewer_note = COALESCE($4, reviewer_note),
             reviewed_at = CASE WHEN $2 IN ('resolved', 'dismissed') THEN NOW() ELSE NULL END,
             updated_at = NOW()
         WHERE id = $1
           AND ((status = 'pending' AND $2 = 'reviewing')
             OR (status = 'reviewing' AND $2 IN ('pending', 'resolved', 'dismissed')))
         RETURNING id, user_id, category, message, app_version, status,
                   reviewer_user_id, reviewer_note, reviewed_at, created_at, updated_at",
    )
    .bind(&id)
    .bind(next)
    .bind(&user.0)
    .bind(note)
    .fetch_optional(&state.db)
    .await
    .map_err(ApiError::internal)?;
    item.map(no_store)
        .ok_or_else(|| ApiError::Conflict("Feedback zmienił już stan.".into()))
}

fn normalize_category(raw: &str) -> Result<String, ApiError> {
    let value = raw.trim().to_ascii_lowercase();
    ["bug", "idea", "other"]
        .contains(&value.as_str())
        .then_some(value)
        .ok_or_else(|| ApiError::BadRequest("Nieznana kategoria feedbacku.".into()))
}

fn normalize_status(raw: &str) -> Result<String, ApiError> {
    let value = raw.trim().to_ascii_lowercase();
    ["pending", "reviewing", "resolved", "dismissed"]
        .contains(&value.as_str())
        .then_some(value)
        .ok_or_else(|| ApiError::BadRequest("Nieznany status feedbacku.".into()))
}

fn no_store(value: impl Serialize) -> Response {
    let mut response = Json(value).into_response();
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response
}
