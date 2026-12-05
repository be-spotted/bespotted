use super::duplicate_submit::*;
use super::mentions::*;
use super::reply_notifications::notify_reply;
use crate::*;

#[derive(Debug, FromRow, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Reply {
    pub(crate) id: String,
    pub(crate) spot_id: String,
    pub(crate) parent_reply_id: Option<String>,
    pub(crate) author_id: String,
    pub(crate) author_name: String,
    pub(crate) author_avatar: Option<String>,
    #[sqlx(skip)]
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) author_avatar_small_url: Option<String>,
    pub(crate) body: String,
    pub(crate) created_at: DateTime<Utc>,
    #[sqlx(default)]
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) edited_at: Option<DateTime<Utc>>,
    pub(crate) likes_count: i64,
    pub(crate) liked: bool,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub(crate) author_shadowed: bool,
    #[sqlx(default)]
    #[serde(default)]
    pub(crate) mentions: MentionList,
}

pub(crate) async fn list_replies(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(id): Path<String>,
    Query(query): Query<ReplyQuery>,
) -> Result<Json<Vec<Reply>>, ApiError> {
    let operator = sees_shadowed_content(&state, &user.0);
    ensure_spot_readable_by_user(&state.db, &id, &user.0, operator).await?;
    let (limit, cursor) = parse_reply_page(query)?;
    let cursor_key = cursor
        .as_ref()
        .map(|(created_at, reply_id)| format!("{}:{reply_id}", created_at.timestamp_micros()))
        .unwrap_or_else(|| "first".into());
    let cache_key = format!("replies:v2:{}:{id}:{limit}:{cursor_key}", user.0);
    let db = state.db.clone();
    let (cursor_after, cursor_id) = cursor
        .map(|(created_at, reply_id)| (Some(created_at), Some(reply_id)))
        .unwrap_or((None, None));

    let mut rows = cached_json_payload(
        &state,
        cache_key,
        REPLY_RESPONSE_CACHE_TTL,
        move || async move {
            sqlx::query_as::<_, Reply>(
                "WITH page_roots AS (
                    SELECT root.id, root.created_at
                    FROM replies root
                    WHERE root.spot_id = $2
                      AND root.parent_reply_id IS NULL
                      AND root.moderation_hidden_at IS NULL
                      AND root.author_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
                      AND root.author_id NOT IN (
                          SELECT user_id FROM bespotted_shadowed_accounts
                          WHERE user_id <> $1 AND NOT $6
                      )
                      AND NOT EXISTS (
                          SELECT 1 FROM blocks root_block
                          WHERE (root_block.blocker_id = $1 AND root_block.blocked_id = root.author_id)
                             OR (root_block.blocker_id = root.author_id AND root_block.blocked_id = $1)
                      )
                      AND (
                          $3::timestamptz IS NULL
                          OR (root.created_at, root.id) > ($3, $4)
                      )
                    ORDER BY root.created_at ASC, root.id ASC
                    LIMIT $5
                )
             SELECT
                r.id,
                r.spot_id,
                r.parent_reply_id,
                r.author_id,
                COALESCE(up.display_name, r.author_name) AS author_name,
                up.avatar_url AS author_avatar,
                r.body,
                r.created_at,
                r.edited_at,
                COALESCE(l.likes_count, 0) AS likes_count,
                (ul.reply_id IS NOT NULL) AS liked,
                ($6 AND r.author_id IN (SELECT user_id FROM bespotted_shadowed_accounts))
                    AS author_shadowed,
                bespotted_mentions_json(r.id, $1) AS mentions
             FROM page_roots page
             JOIN replies r
               ON r.id = page.id OR r.parent_reply_id = page.id
             LEFT JOIN user_profiles up ON up.user_id = r.author_id
             LEFT JOIN LATERAL (
                SELECT COUNT(*) AS likes_count
                FROM reply_likes rl
                WHERE rl.reply_id = r.id
                  AND rl.user_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
             ) l ON TRUE
             LEFT JOIN reply_likes ul ON ul.reply_id = r.id AND ul.user_id = $1
               AND ul.user_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
             WHERE r.spot_id = $2
               AND r.moderation_hidden_at IS NULL
               AND r.author_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
               AND r.author_id NOT IN (
                    SELECT user_id FROM bespotted_shadowed_accounts
                    WHERE user_id <> $1 AND NOT $6
               )
               AND NOT EXISTS (
                    SELECT 1 FROM blocks b
                    WHERE (b.blocker_id = $1 AND b.blocked_id = r.author_id)
                       OR (b.blocker_id = r.author_id AND b.blocked_id = $1)
               )
             ORDER BY
                page.created_at ASC,
                page.id ASC,
                CASE WHEN r.id = page.id THEN 0 ELSE 1 END ASC,
                r.created_at ASC,
                r.id ASC",
            )
            .bind(&user.0)
            .bind(&id)
            .bind(cursor_after)
            .bind(cursor_id)
            .bind(limit)
            .bind(operator)
            .fetch_all(&db)
            .await
            .map_err(ApiError::internal)
        },
    )
    .await?;
    sign_reply_collection(&state, &mut rows);

    Ok(Json(rows))
}

pub(crate) type ReplyCursor = (DateTime<Utc>, String);
pub(crate) type ParsedReplyPage = (i64, Option<ReplyCursor>);

pub(crate) fn parse_reply_page(query: ReplyQuery) -> Result<ParsedReplyPage, ApiError> {
    let limit = query
        .limit
        .unwrap_or(DEFAULT_REPLY_ROOT_LIMIT)
        .clamp(1, MAX_REPLY_ROOT_LIMIT);
    let cursor_after = query.cursor_after.as_deref().map(str::trim);
    let cursor_id = query.cursor_id.as_deref().map(str::trim);
    match (cursor_after, cursor_id) {
        (None, None) => Ok((limit, None)),
        (Some(_), None) | (None, Some(_)) => Err(ApiError::BadRequest(
            "Cursor odpowiedzi wymaga cursorAfter i cursorId.".into(),
        )),
        (Some(created_at), Some(reply_id)) => {
            if reply_id.is_empty()
                || reply_id.chars().count() > 128
                || reply_id.chars().any(char::is_control)
            {
                return Err(ApiError::BadRequest(
                    "cursorId odpowiedzi jest nieprawidłowy.".into(),
                ));
            }
            let created_at = DateTime::parse_from_rfc3339(created_at)
                .map(|value| value.with_timezone(&Utc))
                .map_err(|_| ApiError::BadRequest("cursorAfter musi być datą ISO 8601.".into()))?;
            Ok((limit, Some((created_at, reply_id.to_owned()))))
        }
    }
}

pub(crate) async fn create_reply(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(id): Path<String>,
    Json(input): Json<NewReply>,
) -> Result<(StatusCode, Json<Reply>), ApiError> {
    let received_at = Utc::now();
    require_account_unrestricted(&state.db, &user.0).await?;
    require_current_legal_acceptance(&state.db, &user.0).await?;
    ensure_spot_visible_to_user(&state.db, &id, &user.0).await?;

    let body = input.body.trim().to_owned();
    if body.is_empty() || body.chars().count() > 280 {
        return Err(ApiError::BadRequest(
            "Odpowiedź musi mieć 1-280 znaków".into(),
        ));
    }

    let parent_reply_id = input
        .parent_reply_id
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_owned);
    if let Some(existing) = find_recent_duplicate_reply(
        &state.db,
        &user.0,
        &id,
        parent_reply_id.as_deref(),
        &body,
        received_at,
    )
    .await?
    {
        return Ok(existing_reply_response(&state, existing));
    }
    let admitted = match enforce_action_rate_limit(
        &state.db,
        &user.0,
        REPLY_CREATE_ACTION,
        12,
        ChronoDuration::minutes(10),
    )
    .await
    {
        Ok(()) => ensure_reply_human_pace(&state.db, &user.0, &id, &body).await,
        Err(error) => Err(error),
    };
    if let Err(error) = admitted {
        let existing = find_recent_duplicate_reply(
            &state.db,
            &user.0,
            &id,
            parent_reply_id.as_deref(),
            &body,
            received_at,
        )
        .await?;
        return match existing {
            Some(existing) => Ok(existing_reply_response(&state, existing)),
            None => Err(error),
        };
    }
    let mut alerts = PendingAlertCases::new(&state.db);
    alerts.add(
        check_published_text(
            &state,
            ModerationAuditContext {
                actor_user_id: &user.0,
                subject_type: "reply",
                subject_id: Some(&id),
            },
            &body,
            None,
        )
        .await?,
    );
    let (author_name, author_avatar) = match get_cached_profile(&state.db, &user.0).await? {
        Some((display_name, _, avatar_url)) => (display_name, avatar_url),
        None => {
            let display_name = validate_profile_display_name(&input.author_name)?;
            check_user_text_content(
                &state,
                ModerationAuditContext {
                    actor_user_id: &user.0,
                    subject_type: "profile",
                    subject_id: Some(&user.0),
                },
                &display_name,
                Some(ModeratedField::Profile),
            )
            .await?;
            upsert_user_profile(&state.db, &user.0, &display_name, None).await?;
            forget_spot_cards_by_author(&state, &user.0).await;
            (display_name, None)
        }
    };
    let mut reply = Reply {
        id: Uuid::new_v4().to_string(),
        spot_id: id,
        parent_reply_id,
        author_id: user.0.clone(),
        author_name,
        author_avatar,
        author_avatar_small_url: None,
        body,
        created_at: Utc::now(),
        edited_at: None,
        likes_count: 0,
        liked: false,
        author_shadowed: false,
        mentions: Default::default(),
    };
    reply.mentions.0 = resolve_mentions(&state.db, &user.0, &reply.body).await?;

    let mut transaction = state.db.begin().await.map_err(ApiError::internal)?;
    let scope = reply_submit_scope(
        &reply.spot_id,
        reply.parent_reply_id.as_deref(),
        &reply.body,
    );
    lock_duplicate_submit(&mut transaction, &user.0, &scope).await?;
    lock_spot_for_reply_creation(&mut transaction, &reply.spot_id, &user.0).await?;
    if let Some(parent_id) = reply.parent_reply_id.as_deref() {
        let parent_parent_id: Option<Option<String>> = sqlx::query_scalar(
            "SELECT parent_reply_id
             FROM replies
             WHERE id = $1 AND spot_id = $2 AND moderation_hidden_at IS NULL
               AND author_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
               AND author_id NOT IN (
                    SELECT user_id FROM bespotted_shadowed_accounts WHERE user_id <> $3
               )
               AND NOT EXISTS (
                    SELECT 1 FROM blocks b
                    WHERE (b.blocker_id = replies.author_id AND b.blocked_id = $3)
                       OR (b.blocker_id = $3 AND b.blocked_id = replies.author_id)
               )
             FOR SHARE",
        )
        .bind(parent_id)
        .bind(&reply.spot_id)
        .bind(&user.0)
        .fetch_optional(&mut *transaction)
        .await
        .map_err(ApiError::internal)?;
        match parent_parent_id {
            Some(None) => {}
            Some(Some(_)) => {
                return Err(ApiError::BadRequest(
                    "Odpowiadaj w głównym wątku komentarza.".into(),
                ));
            }
            None => return Err(ApiError::NotFound("Nie znaleziono komentarza.".into())),
        }
    }

    if let Some(existing) = find_recent_duplicate_reply(
        &mut *transaction,
        &user.0,
        &reply.spot_id,
        reply.parent_reply_id.as_deref(),
        &reply.body,
        received_at,
    )
    .await?
    {
        drop(transaction);
        return Ok(existing_reply_response(&state, existing));
    }

    sqlx::query(
        "INSERT INTO replies (id, spot_id, parent_reply_id, author_id, author_name, body, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)"
    )
    .bind(&reply.id)
    .bind(&reply.spot_id)
    .bind(&reply.parent_reply_id)
    .bind(&reply.author_id)
    .bind(&reply.author_name)
    .bind(&reply.body)
    .bind(reply.created_at)
    .execute(&mut *transaction)
    .await
    .map_err(map_account_write_error)?;
    link_alert_cases(&mut transaction, &alerts.ids(), &reply.id).await?;
    store_mentions(
        &mut transaction,
        &reply.spot_id,
        Some(&reply.id),
        &reply.mentions,
    )
    .await?;
    let replied_to = notify_reply(
        &mut transaction,
        &reply.spot_id,
        &user.0,
        reply.parent_reply_id.as_deref(),
        reply.created_at,
    )
    .await?;
    let mentioned: Vec<String> = reply
        .mentions
        .iter()
        .map(|m| m.user_id.clone())
        .filter(|id| !replied_to.contains(id))
        .collect();
    notify_mentioned(
        &mut transaction,
        &reply.spot_id,
        &user.0,
        false,
        &mentioned,
        reply.created_at,
    )
    .await?;
    transaction.commit().await.map_err(ApiError::internal)?;
    alerts.published();
    if !mentioned.is_empty() || !replied_to.is_empty() {
        state.push.wake();
    }
    forget_spot_card(&state, &reply.spot_id).await;
    clear_user_response_cache(&state, &user.0).await;
    sign_reply_media(&state, &mut reply);

    Ok((StatusCode::CREATED, Json(reply)))
}

fn existing_reply_response(state: &AppState, mut reply: Reply) -> (StatusCode, Json<Reply>) {
    sign_reply_media(state, &mut reply);
    (StatusCode::OK, Json(reply))
}

pub(crate) async fn toggle_reply_like(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(id): Path<String>,
) -> Result<Json<Value>, ApiError> {
    require_account_unrestricted(&state.db, &user.0).await?;
    let reply: Option<(String, String)> = sqlx::query_as(
        "SELECT r.spot_id, r.author_id
         FROM replies r
         LEFT JOIN replies root ON root.id = r.parent_reply_id
         WHERE r.id = $1
           AND r.moderation_hidden_at IS NULL
           AND r.author_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
           AND (
                root.id IS NULL
                OR (root.moderation_hidden_at IS NULL
                    AND root.author_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts))
           )",
    )
    .bind(&id)
    .fetch_optional(&state.db)
    .await
    .map_err(ApiError::internal)?;
    let (spot_id, author_id) =
        reply.ok_or_else(|| ApiError::NotFound("Nie znaleziono komentarza.".into()))?;
    ensure_spot_visible_to_user(&state.db, &spot_id, &user.0).await?;
    if author_id == user.0 {
        return Err(ApiError::Conflict(
            "Nie możesz podziękować za własny komentarz.".into(),
        ));
    }
    ensure_users_not_blocked(&state.db, &user.0, &author_id).await?;
    ensure_reply_visible_to_user(&state.db, &id, &user.0).await?;

    let liked = {
        let exists: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM reply_likes WHERE reply_id = $1 AND user_id = $2",
        )
        .bind(&id)
        .bind(&user.0)
        .fetch_one(&state.db)
        .await
        .map_err(ApiError::internal)?;
        exists == 0
    };

    if liked {
        sqlx::query(
            "INSERT INTO reply_likes (reply_id, user_id, created_at)
             VALUES ($1, $2, $3) ON CONFLICT DO NOTHING",
        )
        .bind(&id)
        .bind(&user.0)
        .bind(Utc::now())
        .execute(&state.db)
        .await
        .map_err(map_account_write_error)?;
    } else {
        sqlx::query("DELETE FROM reply_likes WHERE reply_id = $1 AND user_id = $2")
            .bind(&id)
            .bind(&user.0)
            .execute(&state.db)
            .await
            .map_err(map_account_write_error)?;
    }

    clear_user_response_cache(&state, &user.0).await;

    let count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM reply_likes WHERE reply_id = $1
         AND user_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)",
    )
    .bind(&id)
    .fetch_one(&state.db)
    .await
    .map_err(ApiError::internal)?;
    Ok(Json(
        serde_json::json!({ "liked": liked, "likesCount": count }),
    ))
}
