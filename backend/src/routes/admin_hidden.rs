use crate::*;
use axum::http::HeaderValue;

#[derive(Debug, FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct HiddenModerationItem {
    action_id: String,
    report_id: Option<String>,
    case_id: Option<String>,
    target_type: String,
    target_id: String,
    content: String,
    media_url: Option<String>,
    author_id: String,
    report_reason: Option<String>,
    case_source: Option<String>,
    reviewer_note: String,
    author_notified: bool,
    hidden_at: DateTime<Utc>,
}

pub(crate) async fn list_hidden_moderation_items(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
) -> Result<Response, ApiError> {
    require_admin(&state, &user)?;
    let mut items = sqlx::query_as::<_, HiddenModerationItem>(
        "SELECT action.id AS action_id,
                action.report_id,
                action.case_id,
                action.target_type,
                action.target_id,
                CASE action.target_type
                    WHEN 'spot' THEN spot.caption
                    ELSE reply.body
                END AS content,
                CASE action.target_type
                    WHEN 'spot' THEN COALESCE(spot.media_url, spot.image_url)
                    ELSE NULL
                END AS media_url,
                CASE action.target_type
                    WHEN 'spot' THEN spot.author_id
                    ELSE reply.author_id
                END AS author_id,
                report.reason AS report_reason,
                moderation_case.source AS case_source,
                action.note AS reviewer_note,
                EXISTS (
                    SELECT 1 FROM notifications notice
                    WHERE notice.id = md5('moderation:' || action.id)
                ) AS author_notified,
                action.created_at AS hidden_at
         FROM moderation_actions action
         LEFT JOIN reports report ON report.id = action.report_id
         LEFT JOIN moderation_cases moderation_case ON moderation_case.id = action.case_id
         LEFT JOIN spots spot
           ON action.target_type = 'spot' AND spot.id = action.target_id
          AND spot.moderation_hidden_by_action_id = action.id
         LEFT JOIN replies reply
           ON action.target_type = 'reply' AND reply.id = action.target_id
          AND reply.moderation_hidden_by_action_id = action.id
         WHERE action.action_type = 'hide_target'
           AND (spot.id IS NOT NULL OR reply.id IS NOT NULL)
         ORDER BY action.created_at DESC, action.id DESC
         LIMIT 100",
    )
    .fetch_all(&state.db)
    .await
    .map_err(ApiError::internal)?;
    for item in &mut items {
        if let Some(media_url) = item.media_url.as_mut() {
            *media_url = state.media_url_signer.sign_url(media_url);
        }
    }
    let mut response = Json(items).into_response();
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    Ok(response)
}
