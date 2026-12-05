use super::direct_conversations::*;
use super::direct_message_reactions::*;
use super::direct_message_send::send_message;
use crate::*;

pub(crate) fn direct_message_router() -> Router<AppState> {
    Router::new()
        .route("/api/messages", post(send_message))
        .route("/api/messages/unread", get(count_unread_conversations))
        .route(
            "/api/messages/settings",
            get(get_message_settings).put(update_message_settings),
        )
        .route("/api/messages/with/{user_id}", get(get_conversation_with))
        .route("/api/messages/conversations", get(list_conversations))
        .route(
            "/api/messages/conversations/{id}",
            axum::routing::delete(decline_conversation),
        )
        .route(
            "/api/messages/conversations/{id}/messages",
            get(list_messages),
        )
        .route(
            "/api/messages/conversations/{id}/accept",
            post(accept_conversation),
        )
        .route(
            "/api/messages/conversations/{id}/read",
            post(mark_conversation_read),
        )
        .route("/api/messages/{id}", axum::routing::delete(delete_message))
        .route(
            "/api/messages/{id}/reaction",
            axum::routing::put(set_reaction).delete(remove_reaction),
        )
}

#[derive(Debug, FromRow, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct DirectMessage {
    pub(crate) id: String,
    pub(crate) conversation_id: String,
    pub(crate) sender_id: String,
    pub(crate) body: String,
    pub(crate) created_at: DateTime<Utc>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) spot_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) spot_caption: Option<String>,
    #[sqlx(skip)]
    #[serde(default)]
    pub(crate) reactions: Vec<MessageReaction>,
}

/// A message quotes its post only while that post is still there to be read.
pub(crate) const MESSAGE_COLUMNS: &str =
    "SELECT m.id, m.conversation_id, m.sender_id, m.body, m.created_at,
        quoted.id AS spot_id, left(quoted.caption, 140) AS spot_caption
    FROM direct_messages m
    LEFT JOIN spots quoted
      ON quoted.id = m.spot_id
     AND quoted.moderation_hidden_at IS NULL
     AND NOT quoted.is_anonymous";

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct MessageListQuery {
    pub(crate) limit: Option<i64>,
    pub(crate) before: Option<String>,
    pub(crate) before_id: Option<String>,
}

/// One page of a conversation, oldest first. Without a cursor it is the newest
/// page, which the open chat asks for again to pick up new messages.
pub(crate) async fn list_messages(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(id): Path<String>,
    Query(query): Query<MessageListQuery>,
) -> Result<Json<Vec<DirectMessage>>, ApiError> {
    require_messages_enabled(&state)?;
    let cursor = parse_message_cursor(query.before.as_deref(), query.before_id.as_deref())?;
    let (before, before_id) = cursor.map_or((None, None), |(at, id)| (Some(at), Some(id)));
    find_conversation(&state, &user.0, ConversationKey::Id(&id))
        .await?
        .ok_or_else(conversation_not_found)?;
    let mut rows = sqlx::query_as::<_, DirectMessage>(&format!(
        "{MESSAGE_COLUMNS}
         WHERE m.conversation_id = $1
           AND (m.sender_id = $2
                OR m.sender_id NOT IN (SELECT user_id FROM bespotted_shadowed_accounts))
           AND ($3::timestamptz IS NULL OR (m.created_at, m.id) < ($3, $4::text))
         ORDER BY m.created_at DESC, m.id DESC
         LIMIT $5"
    ))
    .bind(&id)
    .bind(&user.0)
    .bind(before)
    .bind(before_id)
    .bind(query.limit.unwrap_or(50).clamp(1, 100))
    .fetch_all(&state.db)
    .await
    .map_err(ApiError::internal)?;
    rows.reverse();
    attach_reactions(&state.db, &user.0, &mut rows).await?;
    Ok(Json(rows))
}

/// The sender takes a message back for both people. The conversation row
/// stays, also when it is left empty: removing it only when it was not
/// declined would tell the writer about a decline.
pub(crate) async fn delete_message(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(id): Path<String>,
) -> Result<StatusCode, ApiError> {
    require_messages_enabled(&state)?;
    require_account_unrestricted(&state.db, &user.0).await?;
    let deleted = sqlx::query("DELETE FROM direct_messages WHERE id = $1 AND sender_id = $2")
        .bind(&id)
        .bind(&user.0)
        .execute(&state.db)
        .await
        .map_err(ApiError::internal)?
        .rows_affected();
    if deleted == 0 {
        return Err(ApiError::NotFound("Nie znaleziono wiadomości.".into()));
    }
    Ok(StatusCode::NO_CONTENT)
}
