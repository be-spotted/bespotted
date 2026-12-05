//! A reply tells the post's author, and the author of the comment it answers,
//! that someone wrote back. One notification per person and post: a new reply
//! refreshes an unread one without a second push, and replaces a read one,
//! which pushes again.
use crate::*;

pub(crate) const REPLY_KIND: &str = "reply";

/// People who hear about a new reply: the post's author and the author of the
/// parent comment, but not the writer, and only those who may see the post: a block
/// with a named post's author hides the post. A restricted or shadowbanned
/// writer, or a block with the writer, notifies nobody. An anonymous post
/// ignores its author's blocks, like every other read of it.
const REPLY_RECIPIENTS_SQL: &str = "SELECT DISTINCT candidate.user_id
    FROM (
        SELECT s.author_id AS user_id FROM spots s WHERE s.id = $1
        UNION
        SELECT r.author_id FROM replies r WHERE r.id = $3 AND r.spot_id = $1
    ) candidate
    JOIN spots s ON s.id = $1
    WHERE candidate.user_id <> $2
      AND candidate.user_id <> ''
      AND s.moderation_hidden_at IS NULL
      AND NOT bespotted_account_is_restricted(candidate.user_id)
      AND NOT bespotted_account_is_restricted($2)
      AND $2 NOT IN (SELECT user_id FROM bespotted_shadowed_accounts)
      AND NOT EXISTS (
          SELECT 1 FROM blocks b
          WHERE (b.blocker_id = candidate.user_id AND b.blocked_id = $2)
             OR (b.blocked_id = candidate.user_id AND b.blocker_id = $2)
      )
      AND (s.is_anonymous OR candidate.user_id = s.author_id OR NOT EXISTS (
          SELECT 1 FROM blocks b
          WHERE (b.blocker_id = candidate.user_id AND b.blocked_id = s.author_id)
             OR (b.blocked_id = candidate.user_id AND b.blocker_id = s.author_id)
      ))
      AND (
          s.visibility = 'public'
          OR s.author_id = candidate.user_id
          OR (s.visibility = 'followers' AND EXISTS (
              SELECT 1 FROM follows vf
              WHERE vf.follower_id = candidate.user_id AND vf.following_id = s.author_id
          ))
      )
    ORDER BY candidate.user_id";

/// Tells the recipients and returns them. Run it before the mentions, so a
/// recipient the reply also mentions gets one item, the reply, which every
/// client lists and pushes.
pub(crate) async fn notify_reply(
    transaction: &mut sqlx::Transaction<'_, Postgres>,
    spot_id: &str,
    writer_id: &str,
    parent_reply_id: Option<&str>,
    created_at: DateTime<Utc>,
) -> Result<Vec<String>, ApiError> {
    let recipients: Vec<String> = sqlx::query_scalar(REPLY_RECIPIENTS_SQL)
        .bind(spot_id)
        .bind(writer_id)
        .bind(parent_reply_id)
        .fetch_all(&mut **transaction)
        .await
        .map_err(ApiError::internal)?;
    if recipients.is_empty() {
        return Ok(recipients);
    }
    // A read notification is replaced, so the new insert pushes again.
    sqlx::query(
        "DELETE FROM notifications
         WHERE spot_id = $1 AND kind = 'reply' AND read_at IS NOT NULL
           AND user_id = ANY($2::text[])",
    )
    .bind(spot_id)
    .bind(&recipients)
    .execute(&mut **transaction)
    .await
    .map_err(ApiError::internal)?;
    sqlx::query(
        "INSERT INTO notifications (id, user_id, actor_id, spot_id, kind, created_at)
         SELECT $1 || ':' || r.user_id || ':reply:' || md5(random()::text), r.user_id, $2, $1,
                'reply', $3
         FROM UNNEST($4::text[]) AS r(user_id)
         ON CONFLICT (user_id, spot_id, kind)
         DO UPDATE SET actor_id = EXCLUDED.actor_id, created_at = EXCLUDED.created_at,
                       read_at = NULL",
    )
    .bind(spot_id)
    .bind(writer_id)
    .bind(created_at)
    .bind(&recipients)
    .execute(&mut **transaction)
    .await
    .map_err(ApiError::internal)?;
    Ok(recipients)
}

/// Native and web. The same guards as the mention push, and a block in either
/// direction between the reader and the writer stops it.
pub(crate) const REPLY_PUSH_SQL: &str = "SELECT
        o.notification_id, o.subscription_id, ps.platform, ps.token, ps.p256dh, ps.auth,
        ps.locale, n.kind, n.spot_id, actor_profile.display_name AS actor_name
    FROM UNNEST($1::text[], $2::text[]) AS c(notification_id, subscription_id)
    JOIN push_outbox o
      ON o.notification_id = c.notification_id AND o.subscription_id = c.subscription_id
    JOIN push_subscriptions ps ON ps.id = o.subscription_id
    JOIN notifications n ON n.id = o.notification_id AND n.user_id = ps.user_id
    JOIN spots s ON s.id = n.spot_id
    LEFT JOIN user_profiles actor_profile ON actor_profile.user_id = n.actor_id
    WHERE n.kind = 'reply'
      AND n.read_at IS NULL
      AND o.created_at > NOW() - INTERVAL '30 minutes'
      AND NOT bespotted_account_is_restricted(n.user_id)
      AND NOT bespotted_account_is_restricted(n.actor_id)
      AND n.actor_id NOT IN (SELECT user_id FROM bespotted_shadowed_accounts)
      AND NOT EXISTS (
          SELECT 1 FROM blocks b
          WHERE (b.blocker_id = n.user_id AND b.blocked_id = n.actor_id)
             OR (b.blocked_id = n.user_id AND b.blocker_id = n.actor_id)
      )
      AND (s.is_anonymous OR n.user_id = s.author_id OR NOT EXISTS (
          SELECT 1 FROM blocks b
          WHERE (b.blocker_id = n.user_id AND b.blocked_id = s.author_id)
             OR (b.blocked_id = n.user_id AND b.blocker_id = s.author_id)
      ))
      AND s.moderation_hidden_at IS NULL
      AND NOT bespotted_account_is_restricted(s.author_id)
      AND (s.author_id = n.user_id
           OR s.author_id NOT IN (SELECT user_id FROM bespotted_shadowed_accounts))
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
            AND recent.kind = 'reply'
            AND recent.created_at > n.created_at - INTERVAL '1 hour'
            AND recent.created_at <= n.created_at
      ) <= $3";

pub(crate) fn reply_push_text(english: bool, actor_name: Option<&str>) -> (String, &'static str) {
    let title = actor_name
        .filter(|name| !name.is_empty())
        .unwrap_or("Bespotted")
        .chars()
        .take(60)
        .collect();
    (
        title,
        if english {
            "New reply"
        } else {
            "Nowa odpowiedź"
        },
    )
}
