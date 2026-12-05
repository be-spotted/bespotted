//! A thanks on a post tells the post's author who thanked them. One row per
//! recipient and post: a new thanks refreshes an unread row without a second
//! push, and replaces a read row, which pushes again.
use crate::*;

pub(crate) const LIKE_KIND: &str = "like";

/// The post's author when they may hear about a thanks from `liker_id`: not
/// the author themselves, not restricted or shadowbanned, not blocked in either
/// direction, and only on active visible posts.
const LIKE_RECIPIENT_SQL: &str = "SELECT s.author_id
    FROM spots s
    WHERE s.id = $1
      AND s.author_id <> $2
      AND s.author_id <> ''
      AND s.moderation_hidden_at IS NULL
      AND s.expires_at > NOW()
      AND NOT bespotted_account_is_restricted(s.author_id)
      AND NOT bespotted_account_is_restricted($2)
      AND $2 NOT IN (SELECT user_id FROM bespotted_shadowed_accounts)
      AND NOT EXISTS (
          SELECT 1 FROM blocks b
          WHERE (b.blocker_id = s.author_id AND b.blocked_id = $2)
             OR (b.blocked_id = s.author_id AND b.blocker_id = $2)
      )
      AND (
          s.visibility = 'public'
          OR (s.visibility = 'followers' AND EXISTS (
              SELECT 1 FROM follows vf
              WHERE vf.follower_id = $2 AND vf.following_id = s.author_id
          ))
      )";

/// Notifies the post's author of a new thanks, returning true when a row was
/// written (so the push worker should wake).
pub(crate) async fn notify_like(
    db: &PgPool,
    spot_id: &str,
    liker_id: &str,
    created_at: DateTime<Utc>,
) -> Result<bool, ApiError> {
    let Some(recipient): Option<String> = sqlx::query_scalar(LIKE_RECIPIENT_SQL)
        .bind(spot_id)
        .bind(liker_id)
        .fetch_optional(db)
        .await
        .map_err(ApiError::internal)?
    else {
        return Ok(false);
    };

    // A read notification is replaced, so the new insert pushes again.
    sqlx::query(
        "DELETE FROM notifications
         WHERE spot_id = $1 AND kind = 'like' AND read_at IS NOT NULL AND user_id = $2",
    )
    .bind(spot_id)
    .bind(&recipient)
    .execute(db)
    .await
    .map_err(ApiError::internal)?;

    sqlx::query(
        "INSERT INTO notifications (id, user_id, actor_id, spot_id, kind, created_at)
         VALUES ($1 || ':' || $2 || ':like:' || md5(random()::text), $2, $3, $1, 'like', $4)
         ON CONFLICT (user_id, spot_id, kind)
         DO UPDATE SET actor_id = EXCLUDED.actor_id, created_at = EXCLUDED.created_at,
                       read_at = NULL",
    )
    .bind(spot_id)
    .bind(&recipient)
    .bind(liker_id)
    .bind(created_at)
    .execute(db)
    .await
    .map_err(ApiError::internal)?;
    Ok(true)
}

/// Drops an unread like notification if the liker takes their thanks back
/// before the author reads it.
pub(crate) async fn clear_unread_like_notification(
    db: &PgPool,
    spot_id: &str,
    liker_id: &str,
) -> Result<(), ApiError> {
    sqlx::query(
        "DELETE FROM notifications
         WHERE spot_id = $1 AND kind = 'like' AND actor_id = $2 AND read_at IS NULL",
    )
    .bind(spot_id)
    .bind(liker_id)
    .execute(db)
    .await
    .map_err(ApiError::internal)?;
    Ok(())
}

/// Native and web. Matches `REPLY_PUSH_SQL`, plus verifying the thanks row
/// still exists and the recipient is the post's author.
pub(crate) const LIKE_PUSH_SQL: &str = "SELECT
        o.notification_id, o.subscription_id, ps.platform, ps.token, ps.p256dh, ps.auth,
        ps.locale, n.kind, n.spot_id, actor_profile.display_name AS actor_name
    FROM UNNEST($1::text[], $2::text[]) AS c(notification_id, subscription_id)
    JOIN push_outbox o
      ON o.notification_id = c.notification_id AND o.subscription_id = c.subscription_id
    JOIN push_subscriptions ps ON ps.id = o.subscription_id
    JOIN notifications n ON n.id = o.notification_id AND n.user_id = ps.user_id
    JOIN spots s ON s.id = n.spot_id
    LEFT JOIN user_profiles actor_profile ON actor_profile.user_id = n.actor_id
    WHERE n.kind = 'like'
      AND n.read_at IS NULL
      AND n.user_id = s.author_id
      AND o.created_at > NOW() - INTERVAL '30 minutes'
      AND EXISTS (
          SELECT 1 FROM likes l
          WHERE l.spot_id = n.spot_id AND l.user_id = n.actor_id
      )
      AND NOT bespotted_account_is_restricted(n.user_id)
      AND NOT bespotted_account_is_restricted(n.actor_id)
      AND n.actor_id NOT IN (SELECT user_id FROM bespotted_shadowed_accounts)
      AND NOT EXISTS (
          SELECT 1 FROM blocks b
          WHERE (b.blocker_id = n.user_id AND b.blocked_id = n.actor_id)
             OR (b.blocked_id = n.user_id AND b.blocker_id = n.actor_id)
      )
      AND s.moderation_hidden_at IS NULL
      AND s.expires_at > NOW()
      AND (
          s.visibility = 'public'
          OR (s.visibility = 'followers' AND EXISTS (
              SELECT 1 FROM follows vf
              WHERE vf.follower_id = n.actor_id AND vf.following_id = s.author_id
          ))
      )
      AND (
          SELECT COUNT(*) FROM notifications recent
          WHERE recent.user_id = n.user_id
            AND recent.kind = 'like'
            AND recent.created_at > n.created_at - INTERVAL '1 hour'
            AND recent.created_at <= n.created_at
      ) <= $3";

pub(crate) fn like_push_text(english: bool, actor_name: Option<&str>) -> (String, &'static str) {
    let title = actor_name
        .filter(|name| !name.is_empty())
        .unwrap_or("Bespotted")
        .chars()
        .take(60)
        .collect();
    (
        title,
        if english {
            "Thanked your post"
        } else {
            "Dziękuje za Twój wpis"
        },
    )
}
