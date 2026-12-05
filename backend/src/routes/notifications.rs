use crate::*;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct NotificationQuery {
    pub(crate) limit: Option<i64>,
    pub(crate) unread_only: Option<bool>,
    pub(crate) include_operator: Option<bool>,
    pub(crate) include_moderation: Option<bool>,
    pub(crate) include_account: Option<bool>,
    pub(crate) include_mentions: Option<bool>,
    pub(crate) include_replies: Option<bool>,
    pub(crate) include_likes: Option<bool>,
    pub(crate) include_event_reminders: Option<bool>,
}

#[derive(Debug, FromRow)]
struct NotificationRow {
    id: String,
    kind: String,
    actor_id: String,
    actor_name: String,
    actor_avatar: Option<String>,
    spot_id: String,
    created_at: DateTime<Utc>,
    read_at: Option<DateTime<Utc>>,
    mine: bool,
    reply_preview: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct NotificationItem {
    pub(crate) id: String,
    pub(crate) kind: String,
    pub(crate) actor_id: String,
    pub(crate) actor_name: String,
    pub(crate) actor_avatar: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) actor_avatar_small_url: Option<String>,
    pub(crate) spot_id: Option<String>,
    pub(crate) created_at: DateTime<Utc>,
    pub(crate) read_at: Option<DateTime<Utc>>,
    pub(crate) spot: Option<Spot>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) reply_preview: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) moderation: Option<ModerationNoticeInfo>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct MarkReadQuery {
    pub(crate) include_moderation: Option<bool>,
    pub(crate) include_account: Option<bool>,
    pub(crate) spot_id: Option<String>,
    pub(crate) id: Option<String>,
}

pub(crate) async fn list_notifications(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Query(query): Query<NotificationQuery>,
) -> Result<Json<Vec<NotificationItem>>, ApiError> {
    let user_id = user.0;
    let limit = query.limit.unwrap_or(40).clamp(1, 80);
    let now = Utc::now();

    let mut qb = QueryBuilder::<Postgres>::new(
        "SELECT
            n.id,
            n.kind,
            n.actor_id,
            CASE WHEN n.kind = 'event_reminder' OR (s.is_anonymous AND n.kind = 'followed_spot') OR n.actor_id = '' THEN NULL WHEN n.kind IN ('mention', 'reply', 'like') THEN actor_profile.avatar_url ELSE COALESCE(actor_profile.avatar_url, up.avatar_url, s.author_avatar) END AS actor_avatar,
            CASE WHEN n.kind = 'event_reminder' THEN '' WHEN (s.is_anonymous AND n.kind = 'followed_spot') OR n.actor_id = '' THEN 'Anonimowy wpis' WHEN n.kind IN ('mention', 'reply', 'like') THEN COALESCE(actor_profile.display_name, '') ELSE COALESCE(actor_profile.display_name, up.display_name, s.author_name) END AS actor_name,
            n.spot_id,
            n.created_at,
            n.read_at,
            (SELECT r.body FROM replies r
             WHERE n.kind = 'reply' AND r.spot_id = n.spot_id
               AND r.author_id = n.actor_id AND r.created_at = n.created_at
               AND r.moderation_hidden_at IS NULL
             ORDER BY r.created_at DESC, r.id DESC LIMIT 1) AS reply_preview,
            (s.author_id = ",
    );
    qb.push_bind(&user_id);
    qb.push(
        ") AS mine
         FROM notifications n
         JOIN spots s ON s.id = n.spot_id
         LEFT JOIN user_profiles up ON up.user_id = s.author_id
         LEFT JOIN user_profiles actor_profile ON actor_profile.user_id = n.actor_id",
    );
    qb.push(" WHERE n.user_id = ");
    qb.push_bind(&user_id);
    // A block against an anonymous author must not hide the item: blocking
    // someone and watching an item vanish would name the author.
    qb.push(" AND (s.is_anonymous OR (s.author_id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = ");
    qb.push_bind(&user_id);
    qb.push(") AND s.author_id NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = ");
    qb.push_bind(&user_id);
    qb.push("))) AND n.actor_id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = ");
    qb.push_bind(&user_id);
    qb.push(") AND n.actor_id NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = ");
    qb.push_bind(&user_id);
    qb.push(") AND n.actor_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)");
    push_shadow_filter(&mut qb, "n.actor_id", &user_id);
    qb.push(" AND NOT (s.is_anonymous AND n.kind = 'followed_spot')");
    // Older clients would show a mention as a new post from someone they follow.
    let include_mentions = query.include_mentions.unwrap_or(false);
    if !include_mentions {
        qb.push(" AND n.kind <> 'mention'");
    }
    // Same for replies: an older client would show one as a new post.
    let include_replies = query.include_replies.unwrap_or(false);
    if !include_replies {
        qb.push(" AND n.kind <> 'reply'");
    }
    let include_likes = query.include_likes.unwrap_or(false);
    if !include_likes {
        qb.push(" AND n.kind <> 'like'");
    }
    let include_event_reminders = query.include_event_reminders.unwrap_or(false);
    if !include_event_reminders {
        qb.push(" AND n.kind <> 'event_reminder'");
    }
    push_active_visible_spot_filter(&mut qb, &user_id, now);
    if query.unread_only.unwrap_or(false) {
        qb.push(" AND n.read_at IS NULL");
    }
    qb.push(" ORDER BY n.created_at DESC LIMIT ");
    qb.push_bind(limit);

    let unread_only = query.unread_only.unwrap_or(false);
    // The total is in the key so a dismissed notification leaves the cached list.
    let (newest, unread, total): (Option<DateTime<Utc>>, i64, i64) = sqlx::query_as(
        "SELECT (SELECT MAX(created_at) FROM notifications WHERE user_id = $1),
                (SELECT COUNT(*) FROM notifications WHERE user_id = $1 AND read_at IS NULL),
                (SELECT COUNT(*) FROM notifications WHERE user_id = $1)",
    )
    .bind(&user_id)
    .fetch_one(&state.db)
    .await
    .map_err(ApiError::internal)?;
    let cache_key = format!(
        "notifications:v6:{user_id}:{limit}:{unread_only}:{include_mentions}:{include_replies}:{include_likes}:{include_event_reminders}:{}:{unread}:{total}",
        newest.map_or(0, |at| at.timestamp_micros()),
    );
    let loader_state = state.clone();
    let viewer_id = user_id.clone();
    let mut items = cached_json_payload(
        &state,
        cache_key,
        NOTIFICATION_RESPONSE_CACHE_TTL,
        move || async move {
            let rows = qb
                .build_query_as::<NotificationRow>()
                .fetch_all(&loader_state.db)
                .await
                .map_err(ApiError::internal)?;
            let picks: Vec<(String, bool)> = rows
                .iter()
                .map(|row| (row.spot_id.clone(), row.mine))
                .collect();
            let cards = spot_cards_for_viewer(&loader_state, &viewer_id, &picks).await?;
            Ok(rows
                .into_iter()
                .filter_map(|row| {
                    let spot = cards.get(&row.spot_id).cloned()?;
                    Some(notification_row_to_item(row, spot))
                })
                .collect::<Vec<NotificationItem>>())
        },
    )
    .await?;
    // The list can be cached for minutes and its key has no time in it.
    items.retain(|item| item.spot.as_ref().is_none_or(|spot| spot.expires_at > now));
    for item in &mut items {
        sign_notification_media(&state, item);
    }
    let include_operator =
        query.include_operator.unwrap_or(false) && state.admin_user_ids.contains(&user_id);
    let include_moderation = query.include_moderation.unwrap_or(false);
    if include_operator {
        items.extend(list_operator_notifications(&state.db, &user_id, limit, unread_only).await?);
    }
    if include_moderation {
        items.extend(
            list_moderation_notifications(
                &state.db,
                &user_id,
                MODERATION_NOTICE_WINDOW,
                unread_only,
                query.include_account.unwrap_or(false),
            )
            .await?,
        );
    }
    if include_operator || include_moderation {
        items.sort_by_key(|item| std::cmp::Reverse(item.created_at));
        keep_unread_moderation_notices(&mut items, limit as usize);
    }
    Ok(Json(items))
}

/// Truncates to `limit`, but an unread moderation notice always stays, so a
/// hide notice and its appeal reference cannot be pushed out of the list by
/// newer activity before the person has seen it.
fn keep_unread_moderation_notices(items: &mut Vec<NotificationItem>, limit: usize) {
    if items.len() <= limit {
        return;
    }
    let overflow = items.split_off(limit);
    items.extend(overflow.into_iter().filter(|item| {
        item.read_at.is_none() && moderation_notice_kinds(true).contains(&item.kind)
    }));
}

pub(crate) async fn mark_notifications_read(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Query(query): Query<MarkReadQuery>,
) -> Result<StatusCode, ApiError> {
    let restricted: bool = sqlx::query_scalar("SELECT bespotted_account_is_restricted($1)")
        .bind(&user.0)
        .fetch_one(&state.db)
        .await
        .map_err(ApiError::internal)?;
    let include_moderation = query.include_moderation.unwrap_or(false);
    if restricted && !include_moderation {
        require_account_unrestricted(&state.db, &user.0).await?;
    }
    // A restricted account may only mark its moderation notices read, so the
    // notice that explains the restriction does not stay unread forever. Only
    // the newest MODERATION_NOTICE_WINDOW moderation notices are marked, which
    // are exactly the ones the list returns, so no notice is marked unseen.
    sqlx::query(
        "UPDATE notifications
         SET read_at = COALESCE(read_at, NOW())
         WHERE user_id = $1 AND read_at IS NULL
           AND ($3 OR kind <> ALL($2))
           AND (NOT $4 OR kind = ANY($2))
           AND (kind <> ALL($2) OR id IN (
               SELECT recent.id FROM notifications recent
               WHERE recent.user_id = $1 AND recent.kind = ANY($2) AND recent.spot_id IS NULL
                 AND recent.dismissed_at IS NULL
               ORDER BY recent.created_at DESC LIMIT $5
           ))
           AND ($6::text IS NULL OR spot_id = $6)
           AND ($7::text IS NULL OR id = $7)",
    )
    .bind(&user.0)
    .bind(moderation_notice_kinds(
        query.include_account.unwrap_or(false),
    ))
    .bind(include_moderation)
    .bind(restricted)
    .bind(MODERATION_NOTICE_WINDOW)
    .bind(query.spot_id.as_deref())
    .bind(query.id.as_deref())
    .execute(&state.db)
    .await
    .map_err(map_account_write_error)?;

    Ok(StatusCode::NO_CONTENT)
}

pub(crate) fn notification_dismiss_router() -> Router<AppState> {
    Router::new()
        .route(
            "/api/notifications",
            axum::routing::delete(clear_notifications),
        )
        .route(
            "/api/notifications/{id}",
            axum::routing::delete(dismiss_notification),
        )
}

pub(crate) async fn dismiss_notification(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(id): Path<String>,
) -> Result<StatusCode, ApiError> {
    if remove_notifications(&state.db, &user.0, Some(&id)).await? == 0 {
        return Err(ApiError::NotFound("Nie znaleziono powiadomienia.".into()));
    }
    Ok(StatusCode::NO_CONTENT)
}

pub(crate) async fn clear_notifications(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
) -> Result<StatusCode, ApiError> {
    remove_notifications(&state.db, &user.0, None).await?;
    Ok(StatusCode::NO_CONTENT)
}

/// Deletes the user's notifications, `id` alone when given. Operator alerts
/// are only hidden: the catch-up worker alerts again for queue items newer
/// than the newest alert, so a deleted alert would come straight back.
/// Moderation notices are only hidden too: the hidden tab shows the operator
/// whether the author was told, and the notice is the record of that.
async fn remove_notifications(
    db: &PgPool,
    user_id: &str,
    id: Option<&str>,
) -> Result<i64, ApiError> {
    sqlx::query_scalar(
        "WITH hidden AS (
             UPDATE notifications
             SET dismissed_at = NOW(), read_at = COALESCE(read_at, NOW())
             WHERE user_id = $1 AND ($2::text IS NULL OR id = $2)
               AND spot_id IS NULL AND kind = ANY($3) AND dismissed_at IS NULL
             RETURNING 1
         ), deleted AS (
             DELETE FROM notifications
             WHERE user_id = $1 AND ($2::text IS NULL OR id = $2)
               AND NOT (spot_id IS NULL AND kind = ANY($3))
             RETURNING 1
         )
         SELECT (SELECT COUNT(*) FROM hidden) + (SELECT COUNT(*) FROM deleted)",
    )
    .bind(user_id)
    .bind(id)
    .bind(
        OPERATOR_KINDS
            .iter()
            .chain(MODERATION_KINDS.iter())
            .chain(ACCOUNT_NOTICE_KINDS.iter())
            .map(|kind| kind.to_string())
            .collect::<Vec<_>>(),
    )
    .fetch_one(db)
    .await
    .map_err(ApiError::internal)
}

fn notification_row_to_item(row: NotificationRow, spot: Spot) -> NotificationItem {
    NotificationItem {
        id: row.id,
        kind: row.kind,
        actor_id: row.actor_id,
        actor_name: row.actor_name,
        actor_avatar: row.actor_avatar,
        actor_avatar_small_url: None,
        spot_id: Some(row.spot_id),
        created_at: row.created_at,
        read_at: row.read_at,
        spot: Some(spot),
        reply_preview: row.reply_preview,
        moderation: None,
    }
}
