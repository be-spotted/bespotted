use crate::*;

pub(crate) const MENTION_KIND: &str = "mention";
pub(crate) const MAX_MENTIONS: usize = 5;
const HANDLE_LENGTH: std::ops::RangeInclusive<usize> = 3..=20;

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ContentMention {
    pub(crate) handle: String,
    pub(crate) user_id: String,
}

pub(crate) type MentionList = sqlx::types::Json<Vec<ContentMention>>;

fn joins_handle(value: char) -> bool {
    value.is_alphanumeric() || value == '_' || value == '@'
}

/// Every `@handle` in the text that fits the profile handle grammar, lowercased,
/// distinct and in order. `ala@example.com` and `@ab` are not mentions.
pub(crate) fn mention_handles(text: &str) -> Vec<String> {
    let chars: Vec<char> = text.chars().collect();
    let mut handles: Vec<String> = Vec::new();
    let mut index = 0;
    while index < chars.len() {
        if chars[index] != '@' || (index > 0 && joins_handle(chars[index - 1])) {
            index += 1;
            continue;
        }
        let start = index + 1;
        let mut end = start;
        while end < chars.len() && (chars[end].is_ascii_alphanumeric() || chars[end] == '_') {
            end += 1;
        }
        let closed = chars.get(end).is_none_or(|next| !joins_handle(*next));
        if closed && HANDLE_LENGTH.contains(&(end - start)) && chars[start].is_ascii_alphabetic() {
            let handle = chars[start..end]
                .iter()
                .collect::<String>()
                .to_ascii_lowercase();
            if !handles.contains(&handle) {
                handles.push(handle);
            }
        }
        index = end.max(start);
    }
    handles
}

/// The first `MAX_MENTIONS` handles in the text that name a profile the author
/// may mention: it exists, is not restricted, and neither side blocked the
/// other. Everything else stays plain text.
pub(crate) async fn resolve_mentions(
    db: &PgPool,
    author_id: &str,
    text: &str,
) -> Result<Vec<ContentMention>, ApiError> {
    let handles = mention_handles(text);
    if handles.is_empty() {
        return Ok(Vec::new());
    }
    let found: HashMap<String, String> = sqlx::query_as::<_, (String, String)>(
        "SELECT lower(up.handle), up.user_id
         FROM user_profiles up
         WHERE lower(up.handle) = ANY($1)
           AND up.user_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
           AND NOT EXISTS (
               SELECT 1 FROM blocks b
               WHERE (b.blocker_id = $2 AND b.blocked_id = up.user_id)
                  OR (b.blocker_id = up.user_id AND b.blocked_id = $2)
           )",
    )
    .bind(&handles)
    .bind(author_id)
    .fetch_all(db)
    .await
    .map_err(ApiError::internal)?
    .into_iter()
    .collect();
    Ok(handles
        .into_iter()
        .filter_map(|handle| {
            let user_id = found.get(&handle)?.clone();
            Some(ContentMention { handle, user_id })
        })
        .take(MAX_MENTIONS)
        .collect())
}

/// The mentions of a post caption. An anonymous caption mentions nobody: a
/// mention is resolved against blocks, so whether it links or notifies would
/// tell the mentioned person whether they blocked the author, and a blocked
/// person could ping their blocker without a name.
pub(crate) async fn resolve_caption_mentions(
    db: &PgPool,
    author_id: &str,
    caption: &str,
    is_anonymous: bool,
) -> Result<Vec<ContentMention>, ApiError> {
    if is_anonymous {
        return Ok(Vec::new());
    }
    resolve_mentions(db, author_id, caption).await
}

/// Stores the mentions of a caption (`reply_id` is `None`) or a reply.
pub(crate) async fn store_mentions(
    transaction: &mut sqlx::Transaction<'_, Postgres>,
    spot_id: &str,
    reply_id: Option<&str>,
    mentions: &[ContentMention],
) -> Result<(), ApiError> {
    if mentions.is_empty() {
        return Ok(());
    }
    let user_ids: Vec<&str> = mentions.iter().map(|m| m.user_id.as_str()).collect();
    let handles: Vec<&str> = mentions.iter().map(|m| m.handle.as_str()).collect();
    sqlx::query(
        "INSERT INTO content_mentions (spot_id, reply_id, mentioned_user_id, handle, position)
         SELECT $1, $2, m.user_id, m.handle, (m.ordinal - 1)::smallint
         FROM UNNEST($3::text[], $4::text[]) WITH ORDINALITY AS m(user_id, handle, ordinal)
         ON CONFLICT DO NOTHING",
    )
    .bind(spot_id)
    .bind(reply_id)
    .bind(&user_ids)
    .bind(&handles)
    .execute(&mut **transaction)
    .await
    .map_err(ApiError::internal)?;
    Ok(())
}

/// Replaces the mentions of an edited caption (`reply_id` is `None`) or reply
/// and returns the people who were not mentioned before, the only ones the
/// edit notifies.
pub(crate) async fn replace_mentions(
    transaction: &mut sqlx::Transaction<'_, Postgres>,
    spot_id: &str,
    reply_id: Option<&str>,
    mentions: &[ContentMention],
) -> Result<Vec<String>, ApiError> {
    let previous: Vec<String> = sqlx::query_scalar(
        "DELETE FROM content_mentions
         WHERE spot_id = $1 AND reply_id IS NOT DISTINCT FROM $2::text
         RETURNING mentioned_user_id",
    )
    .bind(spot_id)
    .bind(reply_id)
    .fetch_all(&mut **transaction)
    .await
    .map_err(ApiError::internal)?;
    store_mentions(transaction, spot_id, reply_id, mentions).await?;
    Ok(mentions
        .iter()
        .filter(|mention| !previous.contains(&mention.user_id))
        .map(|mention| mention.user_id.clone())
        .collect())
}

/// One notification per person and spot. `writer_id` wrote the caption or the
/// reply. An anonymous caption stores no actor, so the notification cannot
/// name its author. Only people who can see the spot hear about it, and a
/// shadowbanned writer notifies nobody.
pub(crate) async fn notify_mentioned(
    transaction: &mut sqlx::Transaction<'_, Postgres>,
    spot_id: &str,
    writer_id: &str,
    anonymous_caption: bool,
    user_ids: &[String],
    created_at: DateTime<Utc>,
) -> Result<(), ApiError> {
    if user_ids.is_empty() {
        return Ok(());
    }
    sqlx::query(
        "INSERT INTO notifications (id, user_id, actor_id, spot_id, kind, created_at)
         SELECT s.id || ':' || m.user_id || ':mention', m.user_id, $3, s.id, 'mention', $4
         FROM UNNEST($5::text[]) AS m(user_id)
         JOIN spots s ON s.id = $1
         WHERE m.user_id <> $2
           AND s.moderation_hidden_at IS NULL
           AND NOT bespotted_account_is_restricted(m.user_id)
           AND NOT bespotted_account_is_restricted($2)
           AND NOT bespotted_account_is_restricted(s.author_id)
           AND $2 NOT IN (SELECT user_id FROM bespotted_shadowed_accounts)
           AND s.author_id NOT IN (SELECT user_id FROM bespotted_shadowed_accounts)
           AND NOT EXISTS (
               SELECT 1 FROM blocks b
               WHERE (b.blocker_id = m.user_id AND b.blocked_id = $2)
                  OR (b.blocked_id = m.user_id AND b.blocker_id = $2)
                  OR (NOT s.is_anonymous AND (
                      (b.blocker_id = m.user_id AND b.blocked_id = s.author_id)
                      OR (b.blocked_id = m.user_id AND b.blocker_id = s.author_id)
                  ))
           )
           AND (
               s.visibility = 'public'
               OR s.author_id = m.user_id
               OR (s.visibility = 'followers' AND EXISTS (
                   SELECT 1 FROM follows vf
                   WHERE vf.follower_id = m.user_id AND vf.following_id = s.author_id
               ))
           )
         ON CONFLICT (user_id, spot_id, kind) DO NOTHING",
    )
    .bind(spot_id)
    .bind(writer_id)
    .bind(if anonymous_caption { "" } else { writer_id })
    .bind(created_at)
    .bind(user_ids)
    .execute(&mut **transaction)
    .await
    .map_err(ApiError::internal)?;
    Ok(())
}

/// Spot cards are shared by every viewer, so a mention of someone this viewer
/// blocked, or who blocked them, is dropped here and shows as plain text.
pub(crate) async fn drop_blocked_mentions(
    db: &PgPool,
    viewer_id: &str,
    cards: &mut HashMap<String, Spot>,
) -> Result<(), ApiError> {
    let mentioned: Vec<String> = cards
        .values()
        .flat_map(|card| card.mentions.iter().map(|m| m.user_id.clone()))
        .collect();
    if mentioned.is_empty() {
        return Ok(());
    }
    let blocked: HashSet<String> = sqlx::query_scalar::<_, String>(
        "SELECT blocked_id FROM blocks WHERE blocker_id = $1 AND blocked_id = ANY($2)
         UNION
         SELECT blocker_id FROM blocks WHERE blocked_id = $1 AND blocker_id = ANY($2)",
    )
    .bind(viewer_id)
    .bind(&mentioned)
    .fetch_all(db)
    .await
    .map_err(ApiError::internal)?
    .into_iter()
    .collect();
    if !blocked.is_empty() {
        for card in cards.values_mut() {
            card.mentions.0.retain(|m| !blocked.contains(&m.user_id));
        }
    }
    Ok(())
}

/// Web only: the native app does not list mentions yet. The same guards as the
/// followed-spot push, and an anonymous caption sends no actor name.
pub(crate) const MENTION_PUSH_SQL: &str = "SELECT
        o.notification_id, o.subscription_id, ps.platform, ps.token, ps.p256dh, ps.auth,
        ps.locale, n.kind, n.spot_id,
        CASE WHEN n.actor_id = '' THEN NULL ELSE actor_profile.display_name END AS actor_name
    FROM UNNEST($1::text[], $2::text[]) AS c(notification_id, subscription_id)
    JOIN push_outbox o
      ON o.notification_id = c.notification_id AND o.subscription_id = c.subscription_id
    JOIN push_subscriptions ps ON ps.id = o.subscription_id
    JOIN notifications n ON n.id = o.notification_id AND n.user_id = ps.user_id
    JOIN spots s ON s.id = n.spot_id
    LEFT JOIN user_profiles actor_profile ON actor_profile.user_id = n.actor_id
    WHERE n.kind = 'mention'
      AND ps.platform = 'web'
      AND n.read_at IS NULL
      AND o.created_at > NOW() - INTERVAL '30 minutes'
      AND NOT bespotted_account_is_restricted(n.user_id)
      AND (n.actor_id = '' OR NOT bespotted_account_is_restricted(n.actor_id))
      AND NOT EXISTS (
          SELECT 1 FROM blocks b
          WHERE (b.blocker_id = n.user_id AND b.blocked_id = n.actor_id)
             OR (b.blocked_id = n.user_id AND b.blocker_id = n.actor_id)
             OR (NOT s.is_anonymous AND (
                 (b.blocker_id = n.user_id AND b.blocked_id = s.author_id)
                 OR (b.blocked_id = n.user_id AND b.blocker_id = s.author_id)
             ))
      )
      AND s.moderation_hidden_at IS NULL
      AND NOT bespotted_account_is_restricted(s.author_id)
      AND s.expires_at > NOW()
      AND (
          s.visibility = 'public'
          OR s.author_id = n.user_id
          OR (s.visibility = 'followers' AND EXISTS (
              SELECT 1 FROM follows vf
              WHERE vf.follower_id = n.user_id AND vf.following_id = s.author_id
          ))
      )
      AND (
          SELECT COUNT(*) FROM notifications recent
          WHERE recent.user_id = n.user_id
            AND recent.kind = 'mention'
            AND recent.created_at > n.created_at - INTERVAL '1 hour'
            AND recent.created_at <= n.created_at
      ) <= $3";

pub(crate) fn mention_push_text(english: bool, actor_name: Option<&str>) -> (String, &'static str) {
    match actor_name.filter(|name| !name.is_empty()) {
        Some(name) => (
            name.to_owned(),
            if english {
                "Mentioned you"
            } else {
                "Wspomina o Tobie"
            },
        ),
        None => (
            "Bespotted".to_owned(),
            if english {
                "Someone mentioned you in an anonymous post"
            } else {
                "Ktoś wspomina o Tobie w anonimowym wpisie"
            },
        ),
    }
}
