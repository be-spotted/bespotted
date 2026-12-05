//! A person who saved an event with a known start time hears about it
//! once, about an hour before it starts. The push worker runs this every
//! minute; a reminder is due while the start is 45 to 75 minutes away, so a
//! missed tick does not lose it. Someone who saved the event less than an
//! hour before the start gets nothing: they just looked at it.
use super::spot_feed_filter::{SpotFeedFilter, push_feed_filter, push_feed_visibility};
use crate::*;

pub(crate) const EVENT_REMINDER_KIND: &str = "event_reminder";
const REMINDER_BATCH_SIZE: i64 = 500;
const REMINDER_PREVIEW_CHARS: usize = 100;

/// Saves whose event is in the window and that have no reminder yet. The
/// visibility of each one is checked afterwards with the feed's own filter.
const DUE_REMINDERS_SQL: &str = "SELECT due.user_id, due.id, due.starts_at FROM (
    SELECT ss.user_id, ss.created_at AS saved_at, s.id,
           bespotted_event_start(s.is_meetup, s.meetup_starts_at, s.meetup_at) AS starts_at
    FROM spot_saves ss
    JOIN spots s ON s.id = ss.spot_id
    WHERE s.is_meetup
    ) due
    WHERE due.starts_at > NOW() + INTERVAL '45 minutes'
      AND due.starts_at <= NOW() + INTERVAL '75 minutes'
      AND due.saved_at <= due.starts_at - INTERVAL '60 minutes'
      AND NOT EXISTS (
          SELECT 1 FROM saved_event_reminders r
          WHERE r.user_id = due.user_id AND r.spot_id = due.id
      )
      AND NOT bespotted_account_is_restricted(due.user_id)
      AND NOT EXISTS (
          SELECT 1 FROM account_deletion_requests gone WHERE gone.user_id = due.user_id
      )
    ORDER BY due.starts_at, due.user_id
    LIMIT $1";

/// Creates the reminders that are due. Returns how many were created.
pub(crate) async fn create_due_event_reminders(state: &AppState) -> Result<usize, sqlx::Error> {
    let due: Vec<(String, String, DateTime<Utc>)> = sqlx::query_as(DUE_REMINDERS_SQL)
        .bind(REMINDER_BATCH_SIZE)
        .fetch_all(&state.db)
        .await?;
    let mut created = 0;
    for (user_id, spot_id, starts_at) in due {
        if !saved_and_visible(state, &user_id, &spot_id).await? {
            continue;
        }
        let mut transaction = state.db.begin().await?;
        let marked = sqlx::query(
            "INSERT INTO saved_event_reminders (user_id, spot_id, starts_at)
             VALUES ($1, $2, $3) ON CONFLICT DO NOTHING",
        )
        .bind(&user_id)
        .bind(&spot_id)
        .bind(starts_at)
        .execute(&mut *transaction)
        .await?
        .rows_affected();
        if marked == 0 {
            continue;
        }
        // The actor is 'system' for every reminder, so an anonymous author is
        // never named, not even in the stored row.
        sqlx::query(
            "INSERT INTO notifications (id, user_id, actor_id, spot_id, kind, created_at)
             VALUES ('event_reminder:' || md5($1 || ':' || $2), $1, 'system', $2,
                     'event_reminder', NOW())
             ON CONFLICT DO NOTHING",
        )
        .bind(&user_id)
        .bind(&spot_id)
        .execute(&mut *transaction)
        .await?;
        transaction.commit().await?;
        created += 1;
    }
    Ok(created)
}

/// The same check as the saved list: the feed's visibility and saved filters.
async fn saved_and_visible(
    state: &AppState,
    user_id: &str,
    spot_id: &str,
) -> Result<bool, sqlx::Error> {
    let mut qb = QueryBuilder::<Postgres>::new("SELECT s.id FROM spots s");
    push_feed_visibility(&mut qb, state, user_id, Utc::now(), false);
    let filter = SpotFeedFilter {
        saved_only: true,
        ..SpotFeedFilter::default()
    };
    push_feed_filter(&mut qb, user_id, &filter);
    qb.push(" AND s.id = ");
    qb.push_bind(spot_id.to_owned());
    Ok(qb
        .build_query_scalar::<String>()
        .fetch_optional(&state.db)
        .await?
        .is_some())
}

/// Native and web. Checked again at send time: still saved, still upcoming,
/// and still visible to the person under the feed's rules.
pub(crate) const EVENT_REMINDER_PUSH_SQL: &str = "SELECT
        o.notification_id, o.subscription_id, ps.platform, ps.token, ps.p256dh, ps.auth,
        ps.locale, n.kind, n.spot_id, NULL::text AS actor_name,
        CASE WHEN s.is_anonymous
                  OR bespotted_account_is_restricted(s.author_id)
                  OR s.author_id IN (SELECT user_id FROM bespotted_shadowed_accounts)
             THEN NULL ELSE s.caption END AS preview,
        to_char(bespotted_event_start(s.is_meetup, s.meetup_starts_at, s.meetup_at) AT TIME ZONE 'Europe/Warsaw', 'HH24:MI')
            AS start_label
    FROM UNNEST($1::text[], $2::text[]) AS c(notification_id, subscription_id)
    JOIN push_outbox o
      ON o.notification_id = c.notification_id AND o.subscription_id = c.subscription_id
    JOIN push_subscriptions ps ON ps.id = o.subscription_id
    JOIN notifications n ON n.id = o.notification_id AND n.user_id = ps.user_id
    JOIN spots s ON s.id = n.spot_id
    WHERE n.kind = 'event_reminder'
      AND n.read_at IS NULL
      AND o.created_at > NOW() - INTERVAL '30 minutes'
      AND bespotted_event_start(s.is_meetup, s.meetup_starts_at, s.meetup_at) > NOW()
      AND EXISTS (
          SELECT 1 FROM spot_saves ss WHERE ss.spot_id = s.id AND ss.user_id = n.user_id
      )
      AND NOT bespotted_account_is_restricted(n.user_id)
      AND (s.is_anonymous OR s.author_id = n.user_id OR NOT EXISTS (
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
                AND NOT bespotted_account_is_restricted(vf.follower_id)
                AND NOT bespotted_account_is_restricted(vf.following_id)
          ))
      )
      AND (
          SELECT COUNT(*) FROM notifications recent
          WHERE recent.user_id = n.user_id
            AND recent.kind = 'event_reminder'
            AND recent.created_at > n.created_at - INTERVAL '1 hour'
            AND recent.created_at <= n.created_at
      ) <= $3";

pub(crate) fn event_reminder_message(
    notification_id: &str,
    spot_id: Option<&str>,
    english: bool,
    caption: Option<&str>,
    start_label: Option<&str>,
) -> PushMessage {
    let (title, body) = event_reminder_push_text(english, caption, start_label);
    PushMessage {
        notification_id: notification_id.to_owned(),
        spot_id: spot_id.map(str::to_owned),
        path: format!("/spots/{}", spot_id.unwrap_or_default()),
        title,
        body,
    }
}

/// Title `Za godzinę` / `In an hour`, body the first line of the caption. An
/// anonymous post, or one by a banned or shadowbanned author, has no caption
/// here, so a push service never carries its text: the body is then the
/// generic `Zapisane wydarzenie, 18:30`. No author and no place: the server
/// does not know the place hubs. The time is Warsaw time, the campus's zone.
pub(crate) fn event_reminder_push_text(
    english: bool,
    caption: Option<&str>,
    start_label: Option<&str>,
) -> (String, String) {
    let first_line = caption
        .unwrap_or_default()
        .lines()
        .map(str::trim)
        .find(|line| !line.is_empty())
        .unwrap_or_default();
    let mut body: String = first_line.chars().take(REMINDER_PREVIEW_CHARS).collect();
    if first_line.chars().count() > REMINDER_PREVIEW_CHARS {
        body.push('…');
    }
    if body.is_empty() {
        body = if english {
            "Saved event"
        } else {
            "Zapisane wydarzenie"
        }
        .to_owned();
        if let Some(start) = start_label.filter(|start| !start.is_empty()) {
            body = format!("{body}, {start}");
        }
    }
    let title = if english { "In an hour" } else { "Za godzinę" };
    (title.to_owned(), body)
}
