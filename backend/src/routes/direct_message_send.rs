use super::direct_conversations::*;
use super::direct_messages::*;
use crate::*;

const MAX_MESSAGE_CHARS: usize = 1000;
const DUPLICATE_MESSAGE_WINDOW_SECONDS: i64 = 10;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct NewDirectMessage {
    pub(crate) recipient_id: String,
    pub(crate) body: String,
    pub(crate) spot_id: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SentMessage {
    pub(crate) conversation: ConversationSummary,
    pub(crate) message: DirectMessage,
}

fn message_body(raw: &str) -> Result<String, ApiError> {
    let body = raw.replace("\r\n", "\n").trim().to_owned();
    if body.is_empty()
        || body.chars().count() > MAX_MESSAGE_CHARS
        || body.chars().any(|c| c.is_control() && c != '\n')
    {
        return Err(ApiError::BadRequest(
            "Wiadomość musi mieć 1-1000 znaków.".into(),
        ));
    }
    Ok(body)
}

/// The quoted post must be a signed post of the recipient that the sender can
/// see. One answer for every other case, so an anonymous post never confirms
/// who wrote it.
async fn ensure_quotable_spot(
    db: &PgPool,
    spot_id: &str,
    sender_id: &str,
    recipient_id: &str,
) -> Result<(), ApiError> {
    let quotable: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM spots
                        WHERE id = $1 AND author_id = $2 AND NOT is_anonymous)",
    )
    .bind(spot_id)
    .bind(recipient_id)
    .fetch_one(db)
    .await
    .map_err(ApiError::internal)?;
    let visible = quotable
        && ensure_spot_visible_to_user(db, spot_id, sender_id)
            .await
            .is_ok();
    if visible {
        Ok(())
    } else {
        Err(ApiError::NotFound("Nie znaleziono wpisu.".into()))
    }
}

struct ConversationRow {
    id: String,
    requester_id: String,
    accepted: bool,
    /// The requester's first message is still there.
    request_stands: bool,
}

async fn lock_conversation(
    transaction: &mut sqlx::Transaction<'_, Postgres>,
    first: &str,
    second: &str,
) -> Result<Option<ConversationRow>, ApiError> {
    // Two first messages at once must not both create the conversation.
    sqlx::query(
        "SELECT pg_advisory_xact_lock(hashtextextended(
            'bespotted-dm:' || LEAST($1, $2) || ':' || GREATEST($1, $2), 0))",
    )
    .bind(first)
    .bind(second)
    .execute(&mut **transaction)
    .await
    .map_err(ApiError::internal)?;
    let row: Option<(String, String, bool, bool)> = sqlx::query_as(
        "SELECT c.id, c.requester_id, c.accepted_at IS NOT NULL,
                EXISTS (SELECT 1 FROM direct_messages m
                        WHERE m.conversation_id = c.id AND m.sender_id = c.requester_id)
         FROM direct_conversations c
         WHERE LEAST(c.requester_id, c.recipient_id) = LEAST($1, $2)
           AND GREATEST(c.requester_id, c.recipient_id) = GREATEST($1, $2)
         FOR UPDATE OF c",
    )
    .bind(first)
    .bind(second)
    .fetch_optional(&mut **transaction)
    .await
    .map_err(ApiError::internal)?;
    Ok(row.map(
        |(id, requester_id, accepted, request_stands)| ConversationRow {
            id,
            requester_id,
            accepted,
            request_stands,
        },
    ))
}

/// Sends a message, starting the conversation when there is none. A first
/// message to someone who does not follow the sender is a request: one message,
/// and no more until the other person answers or accepts.
pub(crate) async fn send_message(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Json(input): Json<NewDirectMessage>,
) -> Result<(StatusCode, Json<SentMessage>), ApiError> {
    require_messages_enabled(&state)?;
    require_account_unrestricted(&state.db, &user.0).await?;
    require_current_legal_acceptance(&state.db, &user.0).await?;
    let body = message_body(&input.body)?;
    let recipient_id = input.recipient_id.trim().to_owned();
    let spot_id = input
        .spot_id
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty());
    if recipient_id == user.0 {
        return Err(ApiError::BadRequest("Nie możesz napisać do siebie.".into()));
    }
    ensure_profile_visible_to_user(&state.db, &recipient_id, &user.0).await?;
    ensure_users_not_blocked(&state.db, &user.0, &recipient_id).await?;
    if let Some(spot_id) = spot_id {
        ensure_quotable_spot(&state.db, spot_id, &user.0, &recipient_id).await?;
    }
    enforce_action_rate_limit(
        &state.db,
        &user.0,
        MESSAGE_SEND_ACTION,
        60,
        ChronoDuration::minutes(10),
    )
    .await?;
    // A request is a first message, or a new one after the writer took the
    // first back. Its rules are checked here, before the transaction: a check
    // inside it would need a second pooled connection while holding the pair
    // lock, and a burst of sends could then drain the pool.
    let is_request: bool = sqlx::query_scalar(
        "SELECT NOT EXISTS (
            SELECT 1 FROM direct_conversations c
            WHERE LEAST(c.requester_id, c.recipient_id) = LEAST($1, $2)
              AND GREATEST(c.requester_id, c.recipient_id) = GREATEST($1, $2)
              AND (c.accepted_at IS NOT NULL
                   OR c.requester_id <> $1
                   OR EXISTS (SELECT 1 FROM direct_messages m
                              WHERE m.conversation_id = c.id AND m.sender_id = $1)))",
    )
    .bind(&user.0)
    .bind(&recipient_id)
    .fetch_one(&state.db)
    .await
    .map_err(ApiError::internal)?;
    if is_request {
        ensure_may_request(&state, &user.0, &recipient_id).await?;
    }
    // The conversation changed between that check and the lock: try again.
    let changed = || ApiError::Conflict("Spróbuj wysłać wiadomość jeszcze raz.".into());

    let now = Utc::now();
    let mut transaction = state.db.begin().await.map_err(ApiError::internal)?;
    let conversation_id = match lock_conversation(&mut transaction, &user.0, &recipient_id).await? {
        Some(conversation) if conversation.accepted => conversation.id,
        // A writer who took the request back may write it again, under the same
        // rules as a first request. That is the same whether or not it was
        // declined, so a decline stays invisible.
        Some(conversation)
            if conversation.requester_id == user.0 && !conversation.request_stands =>
        {
            if !is_request {
                return Err(changed());
            }
            conversation.id
        }
        Some(conversation) if conversation.requester_id == user.0 => {
            if let Some(repeat) =
                recent_duplicate(&mut transaction, &conversation.id, &user.0, &body, now).await?
            {
                drop(transaction);
                return sent(&state, &user.0, repeat, StatusCode::OK).await;
            }
            return Err(ApiError::Conflict(
                "Poczekaj, aż ta osoba odpowie na Twoją pierwszą wiadomość.".into(),
            ));
        }
        Some(conversation) => {
            // Answering a request accepts it.
            sqlx::query(
                "UPDATE direct_conversations SET accepted_at = $2, declined_at = NULL
                 WHERE id = $1",
            )
            .bind(&conversation.id)
            .bind(now)
            .execute(&mut *transaction)
            .await
            .map_err(ApiError::internal)?;
            conversation.id
        }
        None => {
            if !is_request {
                return Err(changed());
            }
            let id = Uuid::new_v4().to_string();
            sqlx::query(
                "INSERT INTO direct_conversations
                    (id, requester_id, recipient_id, accepted_at, created_at)
                 VALUES ($1, $2, $3,
                    CASE WHEN EXISTS (SELECT 1 FROM follows
                                      WHERE follower_id = $3 AND following_id = $2)
                         THEN $4::timestamptz END,
                    $4)",
            )
            .bind(&id)
            .bind(&user.0)
            .bind(&recipient_id)
            .bind(now)
            .execute(&mut *transaction)
            .await
            .map_err(ApiError::internal)?;
            id
        }
    };
    if let Some(repeat) =
        recent_duplicate(&mut transaction, &conversation_id, &user.0, &body, now).await?
    {
        drop(transaction);
        return sent(&state, &user.0, repeat, StatusCode::OK).await;
    }
    let message_id = Uuid::new_v4().to_string();
    sqlx::query(
        "INSERT INTO direct_messages (id, conversation_id, sender_id, body, spot_id, created_at)
         VALUES ($1, $2, $3, $4, $5, $6)",
    )
    .bind(&message_id)
    .bind(&conversation_id)
    .bind(&user.0)
    .bind(&body)
    .bind(spot_id)
    .bind(now)
    .execute(&mut *transaction)
    .await
    .map_err(map_account_write_error)?;
    sqlx::query(
        "UPDATE direct_conversations
         SET requester_read_at = CASE WHEN requester_id = $2 THEN $3 ELSE requester_read_at END,
             recipient_read_at = CASE WHEN recipient_id = $2 THEN $3 ELSE recipient_read_at END
         WHERE id = $1",
    )
    .bind(&conversation_id)
    .bind(&user.0)
    .bind(now)
    .execute(&mut *transaction)
    .await
    .map_err(ApiError::internal)?;
    transaction.commit().await.map_err(ApiError::internal)?;
    sent(&state, &user.0, message_id, StatusCode::CREATED).await
}

/// A request has to pass the recipient's setting, and requests are scarce:
/// writing to strangers is where spam starts.
async fn ensure_may_request(
    state: &AppState,
    sender_id: &str,
    recipient_id: &str,
) -> Result<(), ApiError> {
    ensure_may_start_conversation(&state.db, sender_id, recipient_id).await?;
    enforce_action_rate_limit(
        &state.db,
        sender_id,
        MESSAGE_REQUEST_ACTION,
        20,
        ChronoDuration::hours(24),
    )
    .await
}

/// A second tap or a retried request must not send the same text twice.
async fn recent_duplicate(
    transaction: &mut sqlx::Transaction<'_, Postgres>,
    conversation_id: &str,
    sender_id: &str,
    body: &str,
    now: DateTime<Utc>,
) -> Result<Option<String>, ApiError> {
    sqlx::query_scalar(
        "SELECT id FROM direct_messages
         WHERE conversation_id = $1 AND sender_id = $2 AND body = $3 AND created_at >= $4
         ORDER BY created_at DESC LIMIT 1",
    )
    .bind(conversation_id)
    .bind(sender_id)
    .bind(body)
    .bind(now - ChronoDuration::seconds(DUPLICATE_MESSAGE_WINDOW_SECONDS))
    .fetch_optional(&mut **transaction)
    .await
    .map_err(ApiError::internal)
}

async fn sent(
    state: &AppState,
    sender_id: &str,
    message_id: String,
    status: StatusCode,
) -> Result<(StatusCode, Json<SentMessage>), ApiError> {
    let message = sqlx::query_as::<_, DirectMessage>(&format!("{MESSAGE_COLUMNS} WHERE m.id = $1"))
        .bind(&message_id)
        .fetch_one(&state.db)
        .await
        .map_err(ApiError::internal)?;
    let conversation = find_conversation(
        state,
        sender_id,
        ConversationKey::Id(&message.conversation_id),
    )
    .await?
    .ok_or_else(conversation_not_found)?;
    Ok((
        status,
        Json(SentMessage {
            conversation,
            message,
        }),
    ))
}
