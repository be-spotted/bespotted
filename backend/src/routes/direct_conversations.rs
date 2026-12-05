use crate::*;

pub(crate) const MESSAGE_POLICIES: [&str; 3] = ["everyone", "following", "nobody"];

pub(crate) fn require_messages_enabled(state: &AppState) -> Result<(), ApiError> {
    require_feature_enabled(
        state.runtime_features.direct_messages_enabled,
        "Wiadomości prywatne są chwilowo wyłączone.",
    )
}

#[derive(Debug, FromRow, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ConversationSummary {
    pub(crate) id: String,
    /// `accepted`, `request` (waits for this viewer) or `pending` (the viewer
    /// wrote first and waits for the other person).
    pub(crate) state: String,
    pub(crate) other_user_id: String,
    pub(crate) other_handle: String,
    pub(crate) other_display_name: String,
    pub(crate) other_avatar_url: Option<String>,
    #[sqlx(skip)]
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) other_avatar_small_url: Option<String>,
    pub(crate) last_message_sender_id: String,
    pub(crate) last_message_body: String,
    pub(crate) last_message_at: DateTime<Utc>,
    pub(crate) unread_count: i64,
}

const SUMMARY_COLUMNS: &str = "SELECT c.id,
        CASE WHEN c.accepted_at IS NOT NULL THEN 'accepted'
             WHEN c.recipient_id = $1 THEN 'request'
             ELSE 'pending' END AS state,
        me.other_id AS other_user_id,
        COALESCE(up.handle, '') AS other_handle,
        COALESCE(up.display_name, '') AS other_display_name,
        up.avatar_url AS other_avatar_url,
        newest.sender_id AS last_message_sender_id,
        left(newest.body, 140) AS last_message_body,
        newest.created_at AS last_message_at,
        (SELECT COUNT(*) FROM direct_messages unread
         WHERE unread.conversation_id = c.id
           AND unread.sender_id = me.other_id
           AND NOT other.shadowed
           AND unread.created_at > COALESCE(me.read_at, '-infinity'::timestamptz)
        ) AS unread_count";

/// Every conversation the viewer (`$1`) may see. A declined request is gone for
/// the person who declined it. A blocked or banned person takes the whole
/// conversation out of both lists. Messages from a shadowbanned sender reach
/// nobody else, so a conversation holding only those does not exist for the
/// other side.
const SUMMARY_FROM: &str = "FROM direct_conversations c
    CROSS JOIN LATERAL (
        SELECT CASE WHEN c.requester_id = $1 THEN c.recipient_id ELSE c.requester_id END
                   AS other_id,
               CASE WHEN c.requester_id = $1 THEN c.requester_read_at ELSE c.recipient_read_at END
                   AS read_at
    ) me
    CROSS JOIN LATERAL (
        SELECT me.other_id IN (SELECT user_id FROM bespotted_shadowed_accounts) AS shadowed
    ) other
    JOIN LATERAL (
        SELECT m.sender_id, m.body, m.created_at
        FROM direct_messages m
        WHERE m.conversation_id = c.id
          AND NOT (other.shadowed AND m.sender_id = me.other_id)
        ORDER BY m.created_at DESC, m.id DESC
        LIMIT 1
    ) newest ON TRUE
    LEFT JOIN user_profiles up ON up.user_id = me.other_id
    WHERE (c.requester_id = $1 OR c.recipient_id = $1)
      AND NOT (c.recipient_id = $1 AND c.accepted_at IS NULL AND c.declined_at IS NOT NULL)
      AND me.other_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
      AND NOT EXISTS (
          SELECT 1 FROM blocks b
          WHERE (b.blocker_id = $1 AND b.blocked_id = me.other_id)
             OR (b.blocker_id = me.other_id AND b.blocked_id = $1)
      )";

#[derive(Clone, Copy)]
pub(crate) enum ConversationKey<'a> {
    Id(&'a str),
    OtherUser(&'a str),
}

pub(crate) async fn find_conversation(
    state: &AppState,
    viewer_id: &str,
    key: ConversationKey<'_>,
) -> Result<Option<ConversationSummary>, ApiError> {
    let (filter, value) = match key {
        ConversationKey::Id(id) => ("c.id = $2", id),
        ConversationKey::OtherUser(id) => ("me.other_id = $2", id),
    };
    let mut summary = sqlx::query_as::<_, ConversationSummary>(&format!(
        "{SUMMARY_COLUMNS} {SUMMARY_FROM} AND {filter}"
    ))
    .bind(viewer_id)
    .bind(value)
    .fetch_optional(&state.db)
    .await
    .map_err(ApiError::internal)?;
    if let Some(summary) = &mut summary {
        summary.other_avatar_small_url =
            sign_small_avatar(&state.media_url_signer, summary.other_avatar_url.as_deref());
        sign_avatar_url(state, &mut summary.other_avatar_url);
    }
    Ok(summary)
}

pub(crate) fn conversation_not_found() -> ApiError {
    ApiError::NotFound("Nie znaleziono rozmowy.".into())
}

pub(crate) type MessageCursor = Option<(DateTime<Utc>, String)>;

/// `before` and `beforeId` name the last row of the previous page.
pub(crate) fn parse_message_cursor(
    before: Option<&str>,
    before_id: Option<&str>,
) -> Result<MessageCursor, ApiError> {
    match (before.map(str::trim), before_id.map(str::trim)) {
        (None, None) => Ok(None),
        (Some(before), Some(id)) if !id.is_empty() && id.chars().count() <= 128 => {
            let before = DateTime::parse_from_rfc3339(before)
                .map_err(|_| ApiError::BadRequest("before musi być datą ISO 8601.".into()))?;
            Ok(Some((before.with_timezone(&Utc), id.to_owned())))
        }
        _ => Err(ApiError::BadRequest(
            "Kursor wymaga before i beforeId.".into(),
        )),
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ConversationListQuery {
    pub(crate) requests: Option<bool>,
    pub(crate) limit: Option<i64>,
    pub(crate) before: Option<String>,
    pub(crate) before_id: Option<String>,
}

/// The inbox (accepted conversations and the viewer's own waiting first
/// messages), or with `requests=true` the first messages that wait for the viewer.
pub(crate) async fn list_conversations(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Query(query): Query<ConversationListQuery>,
) -> Result<Json<Vec<ConversationSummary>>, ApiError> {
    require_messages_enabled(&state)?;
    let cursor = parse_message_cursor(query.before.as_deref(), query.before_id.as_deref())?;
    let (before, before_id) = cursor.map_or((None, None), |(at, id)| (Some(at), Some(id)));
    let mut rows = sqlx::query_as::<_, ConversationSummary>(&format!(
        "{SUMMARY_COLUMNS} {SUMMARY_FROM}
           AND CASE WHEN $2 THEN c.accepted_at IS NULL AND c.recipient_id = $1
                    ELSE c.accepted_at IS NOT NULL OR c.requester_id = $1 END
           AND ($3::timestamptz IS NULL OR (newest.created_at, c.id) < ($3, $4::text))
         ORDER BY newest.created_at DESC, c.id DESC
         LIMIT $5"
    ))
    .bind(&user.0)
    .bind(query.requests.unwrap_or(false))
    .bind(before)
    .bind(before_id)
    .bind(query.limit.unwrap_or(30).clamp(1, 50))
    .fetch_all(&state.db)
    .await
    .map_err(ApiError::internal)?;
    for row in &mut rows {
        row.other_avatar_small_url =
            sign_small_avatar(&state.media_url_signer, row.other_avatar_url.as_deref());
        sign_avatar_url(&state, &mut row.other_avatar_url);
    }
    Ok(Json(rows))
}

/// What the badge shows: conversations with something new, and waiting requests.
pub(crate) async fn count_unread_conversations(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
) -> Result<Json<Value>, ApiError> {
    require_messages_enabled(&state)?;
    let (unread, requests) = unread_conversation_counts(&state.db, &user.0).await?;
    Ok(Json(
        serde_json::json!({ "unread": unread, "requests": requests }),
    ))
}

pub(crate) async fn unread_conversation_counts(
    db: &PgPool,
    user_id: &str,
) -> Result<(i64, i64), ApiError> {
    sqlx::query_as(&format!(
        "SELECT COUNT(*) FILTER (WHERE s.state <> 'request' AND s.unread_count > 0),
                COUNT(*) FILTER (WHERE s.state = 'request')
         FROM ({SUMMARY_COLUMNS} {SUMMARY_FROM}) s"
    ))
    .bind(user_id)
    .fetch_one(db)
    .await
    .map_err(ApiError::internal)
}

/// Whether `sender_id` may write a first message to `recipient_id`.
pub(crate) async fn ensure_may_start_conversation(
    db: &PgPool,
    sender_id: &str,
    recipient_id: &str,
) -> Result<(), ApiError> {
    if sender_id == recipient_id {
        return Err(ApiError::BadRequest("Nie możesz napisać do siebie.".into()));
    }
    ensure_profile_visible_to_user(db, recipient_id, sender_id).await?;
    ensure_users_not_blocked(db, sender_id, recipient_id).await?;
    let allowed: bool = sqlx::query_scalar(
        "SELECT CASE COALESCE(
                    (SELECT message_policy FROM user_profiles WHERE user_id = $1), 'everyone')
                WHEN 'everyone' THEN TRUE
                WHEN 'following' THEN EXISTS (
                    SELECT 1 FROM follows WHERE follower_id = $1 AND following_id = $2)
                ELSE FALSE END",
    )
    .bind(recipient_id)
    .bind(sender_id)
    .fetch_one(db)
    .await
    .map_err(ApiError::internal)?;
    if allowed {
        Ok(())
    } else {
        Err(ApiError::Forbidden(
            "Ta osoba nie przyjmuje wiadomości od nowych osób.".into(),
        ))
    }
}

/// The conversation with one person, if there is one, and whether the viewer
/// may write to them now. Lets a profile or a post open the chat directly.
pub(crate) async fn get_conversation_with(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(other_id): Path<String>,
) -> Result<Json<Value>, ApiError> {
    require_messages_enabled(&state)?;
    ensure_profile_visible_to_user(&state.db, &other_id, &user.0).await?;
    let conversation =
        find_conversation(&state, &user.0, ConversationKey::OtherUser(&other_id)).await?;
    let can_message = match &conversation {
        Some(conversation) => conversation.state != "pending",
        // Two people who already talk keep talking, also after every message
        // was taken back and the conversation shows nowhere.
        None if has_accepted_conversation(&state.db, &user.0, &other_id).await? => {
            ensure_users_not_blocked(&state.db, &user.0, &other_id)
                .await
                .is_ok()
        }
        None => ensure_may_start_conversation(&state.db, &user.0, &other_id)
            .await
            .is_ok(),
    };
    Ok(Json(serde_json::json!({
        "conversation": conversation,
        "canMessage": can_message,
    })))
}

async fn has_accepted_conversation(
    db: &PgPool,
    first: &str,
    second: &str,
) -> Result<bool, ApiError> {
    sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM direct_conversations
                        WHERE LEAST(requester_id, recipient_id) = LEAST($1, $2)
                          AND GREATEST(requester_id, recipient_id) = GREATEST($1, $2)
                          AND accepted_at IS NOT NULL)",
    )
    .bind(first)
    .bind(second)
    .fetch_one(db)
    .await
    .map_err(ApiError::internal)
}

pub(crate) async fn accept_conversation(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(id): Path<String>,
) -> Result<Json<ConversationSummary>, ApiError> {
    require_messages_enabled(&state)?;
    require_account_unrestricted(&state.db, &user.0).await?;
    require_current_legal_acceptance(&state.db, &user.0).await?;
    sqlx::query(
        "UPDATE direct_conversations SET accepted_at = NOW(), declined_at = NULL
         WHERE id = $1 AND recipient_id = $2 AND accepted_at IS NULL",
    )
    .bind(&id)
    .bind(&user.0)
    .execute(&state.db)
    .await
    .map_err(ApiError::internal)?;
    find_conversation(&state, &user.0, ConversationKey::Id(&id))
        .await?
        .filter(|conversation| conversation.state == "accepted")
        .map(Json)
        .ok_or_else(conversation_not_found)
}

/// Puts a waiting request away for good. The person who wrote is not told.
pub(crate) async fn decline_conversation(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(id): Path<String>,
) -> Result<StatusCode, ApiError> {
    require_messages_enabled(&state)?;
    let declined = sqlx::query(
        "UPDATE direct_conversations SET declined_at = NOW()
         WHERE id = $1 AND recipient_id = $2 AND accepted_at IS NULL",
    )
    .bind(&id)
    .bind(&user.0)
    .execute(&state.db)
    .await
    .map_err(ApiError::internal)?
    .rows_affected();
    if declined == 0 {
        return Err(conversation_not_found());
    }
    Ok(StatusCode::NO_CONTENT)
}

pub(crate) async fn mark_conversation_read(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(id): Path<String>,
) -> Result<StatusCode, ApiError> {
    require_messages_enabled(&state)?;
    let updated = sqlx::query(
        "UPDATE direct_conversations
         SET requester_read_at = CASE WHEN requester_id = $2 THEN NOW() ELSE requester_read_at END,
             recipient_read_at = CASE WHEN recipient_id = $2 THEN NOW() ELSE recipient_read_at END
         WHERE id = $1 AND (requester_id = $2 OR recipient_id = $2)",
    )
    .bind(&id)
    .bind(&user.0)
    .execute(&state.db)
    .await
    .map_err(ApiError::internal)?
    .rows_affected();
    if updated == 0 {
        return Err(conversation_not_found());
    }
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct MessageSettings {
    pub(crate) message_policy: String,
}

pub(crate) async fn get_message_settings(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
) -> Result<Json<MessageSettings>, ApiError> {
    require_messages_enabled(&state)?;
    let message_policy: Option<String> =
        sqlx::query_scalar("SELECT message_policy FROM user_profiles WHERE user_id = $1")
            .bind(&user.0)
            .fetch_optional(&state.db)
            .await
            .map_err(ApiError::internal)?;
    Ok(Json(MessageSettings {
        message_policy: message_policy.unwrap_or_else(|| "everyone".into()),
    }))
}

pub(crate) async fn update_message_settings(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Json(settings): Json<MessageSettings>,
) -> Result<Json<MessageSettings>, ApiError> {
    require_messages_enabled(&state)?;
    require_account_unrestricted(&state.db, &user.0).await?;
    if !MESSAGE_POLICIES.contains(&settings.message_policy.as_str()) {
        return Err(ApiError::BadRequest(
            "Nieznane ustawienie wiadomości.".into(),
        ));
    }
    let updated = sqlx::query("UPDATE user_profiles SET message_policy = $2 WHERE user_id = $1")
        .bind(&user.0)
        .bind(&settings.message_policy)
        .execute(&state.db)
        .await
        .map_err(map_account_write_error)?
        .rows_affected();
    if updated == 0 {
        return Err(ApiError::NotFound("Najpierw uzupełnij profil.".into()));
    }
    Ok(Json(settings))
}
