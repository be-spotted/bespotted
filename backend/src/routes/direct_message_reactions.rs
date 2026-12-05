use super::direct_conversations::*;
use super::direct_messages::DirectMessage;
use crate::*;

pub(crate) const MESSAGE_REACTIONS: [&str; 6] =
    ["heart", "laugh", "wow", "sad", "thumbs_up", "fire"];
const REACTION_LIMIT: i64 = 60;

#[derive(Debug, Clone, FromRow, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct MessageReaction {
    pub(crate) user_id: String,
    pub(crate) emoji: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ReactionInput {
    pub(crate) emoji: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct MessageReactions {
    pub(crate) reactions: Vec<MessageReaction>,
}

#[derive(FromRow)]
struct ReactionRow {
    message_id: String,
    user_id: String,
    emoji: String,
}

/// Fills in the reactions of one page of messages for its viewer. A
/// shadowbanned account's reactions reach nobody else, like its messages.
pub(crate) async fn attach_reactions(
    db: &PgPool,
    viewer_id: &str,
    messages: &mut [DirectMessage],
) -> Result<(), ApiError> {
    if messages.is_empty() {
        return Ok(());
    }
    let ids: Vec<String> = messages.iter().map(|message| message.id.clone()).collect();
    let rows = sqlx::query_as::<_, ReactionRow>(
        "SELECT message_id, user_id, emoji FROM direct_message_reactions
         WHERE message_id = ANY($1)
           AND (user_id = $2 OR user_id NOT IN (SELECT user_id FROM bespotted_shadowed_accounts))
         ORDER BY created_at, user_id",
    )
    .bind(&ids)
    .bind(viewer_id)
    .fetch_all(db)
    .await
    .map_err(ApiError::internal)?;
    for row in rows {
        if let Some(message) = messages.iter_mut().find(|m| m.id == row.message_id) {
            message.reactions.push(MessageReaction {
                user_id: row.user_id,
                emoji: row.emoji,
            });
        }
    }
    Ok(())
}

/// The message as its reader sees it: in an accepted conversation of theirs
/// that is still there for them (no block, no ban, not declined), and not a
/// shadowbanned sender's message to someone else.
async fn reactable_message(
    state: &AppState,
    viewer_id: &str,
    message_id: &str,
) -> Result<(), ApiError> {
    let not_found = || ApiError::NotFound("Nie znaleziono wiadomości.".into());
    let conversation_id: String = sqlx::query_scalar(
        "SELECT conversation_id FROM direct_messages
         WHERE id = $1
           AND (sender_id = $2
                OR sender_id NOT IN (SELECT user_id FROM bespotted_shadowed_accounts))",
    )
    .bind(message_id)
    .bind(viewer_id)
    .fetch_optional(&state.db)
    .await
    .map_err(ApiError::internal)?
    .ok_or_else(not_found)?;
    let conversation = find_conversation(state, viewer_id, ConversationKey::Id(&conversation_id))
        .await?
        .ok_or_else(not_found)?;
    if conversation.state != "accepted" {
        return Err(ApiError::Conflict(
            "Reakcje działają po przyjęciu rozmowy.".into(),
        ));
    }
    Ok(())
}

async fn reaction_guard(state: &AppState, user_id: &str, message_id: &str) -> Result<(), ApiError> {
    require_messages_enabled(state)?;
    require_account_unrestricted(&state.db, user_id).await?;
    require_current_legal_acceptance(&state.db, user_id).await?;
    reactable_message(state, user_id, message_id).await?;
    enforce_action_rate_limit(
        &state.db,
        user_id,
        MESSAGE_REACTION_ACTION,
        REACTION_LIMIT,
        ChronoDuration::minutes(10),
    )
    .await
}

async fn current_reactions(
    state: &AppState,
    viewer_id: &str,
    message_id: &str,
) -> Result<Json<MessageReactions>, ApiError> {
    let reactions = sqlx::query_as::<_, MessageReaction>(
        "SELECT user_id, emoji FROM direct_message_reactions
         WHERE message_id = $1
           AND (user_id = $2 OR user_id NOT IN (SELECT user_id FROM bespotted_shadowed_accounts))
         ORDER BY created_at, user_id",
    )
    .bind(message_id)
    .bind(viewer_id)
    .fetch_all(&state.db)
    .await
    .map_err(ApiError::internal)?;
    Ok(Json(MessageReactions { reactions }))
}

/// Sets the viewer's one reaction on a message, replacing an earlier one.
pub(crate) async fn set_reaction(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(id): Path<String>,
    Json(input): Json<ReactionInput>,
) -> Result<Json<MessageReactions>, ApiError> {
    let emoji = input.emoji.trim();
    if !MESSAGE_REACTIONS.contains(&emoji) {
        return Err(ApiError::BadRequest("Nieznana reakcja.".into()));
    }
    reaction_guard(&state, &user.0, &id).await?;
    sqlx::query(
        "INSERT INTO direct_message_reactions (message_id, user_id, emoji, created_at)
         VALUES ($1, $2, $3, NOW())
         ON CONFLICT (message_id, user_id)
         DO UPDATE SET emoji = EXCLUDED.emoji, created_at = EXCLUDED.created_at
         WHERE direct_message_reactions.emoji <> EXCLUDED.emoji",
    )
    .bind(&id)
    .bind(&user.0)
    .bind(emoji)
    .execute(&state.db)
    .await
    .map_err(|error| match &error {
        // The sender took the message back in the meantime.
        sqlx::Error::Database(database_error) if database_error.is_foreign_key_violation() => {
            ApiError::NotFound("Nie znaleziono wiadomości.".into())
        }
        _ => map_account_write_error(error),
    })?;
    current_reactions(&state, &user.0, &id).await
}

/// Takes the viewer's reaction off a message. Removing a reaction that is not
/// there succeeds too, so a repeated tap does no harm.
pub(crate) async fn remove_reaction(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(id): Path<String>,
) -> Result<Json<MessageReactions>, ApiError> {
    reaction_guard(&state, &user.0, &id).await?;
    sqlx::query("DELETE FROM direct_message_reactions WHERE message_id = $1 AND user_id = $2")
        .bind(&id)
        .bind(&user.0)
        .execute(&state.db)
        .await
        .map_err(ApiError::internal)?;
    current_reactions(&state, &user.0, &id).await
}
