use crate::routes::event_reminders::{EVENT_REMINDER_KIND, event_reminder_message};
use crate::routes::like_notifications::{LIKE_KIND, like_push_text};
use crate::routes::mentions::{MENTION_KIND, mention_push_text};
use crate::routes::reply_notifications::{REPLY_KIND, reply_push_text};
use crate::*;

const PUSH_TITLE_MAX_CHARS: usize = 60;

pub(crate) const ELIGIBLE_PUSH_SQL: &str = "SELECT
        o.notification_id, o.subscription_id, ps.platform, ps.token, ps.p256dh, ps.auth,
        ps.locale, n.kind, n.spot_id,
        COALESCE(actor_profile.display_name, s.author_name) AS actor_name
    FROM UNNEST($1::text[], $2::text[]) AS c(notification_id, subscription_id)
    JOIN push_outbox o
      ON o.notification_id = c.notification_id AND o.subscription_id = c.subscription_id
    JOIN push_subscriptions ps ON ps.id = o.subscription_id
    JOIN notifications n ON n.id = o.notification_id AND n.user_id = ps.user_id
    JOIN spots s ON s.id = n.spot_id
    LEFT JOIN user_profiles actor_profile ON actor_profile.user_id = n.actor_id
    WHERE n.kind = 'followed_spot'
      AND n.read_at IS NULL
      AND n.actor_id = s.author_id
      AND s.is_anonymous IS FALSE
      AND o.created_at > NOW() - INTERVAL '30 minutes'
      AND NOT bespotted_account_is_restricted(n.user_id)
      AND NOT bespotted_account_is_restricted(n.actor_id)
      AND EXISTS (
          SELECT 1 FROM follows f
          WHERE f.follower_id = n.user_id AND f.following_id = n.actor_id
      )
      AND NOT EXISTS (
          SELECT 1 FROM blocks b
          WHERE (b.blocker_id = n.user_id AND b.blocked_id IN (s.author_id, n.actor_id))
             OR (b.blocked_id = n.user_id AND b.blocker_id IN (s.author_id, n.actor_id))
      )
      AND s.moderation_hidden_at IS NULL
      AND NOT bespotted_account_is_restricted(s.author_id)
      AND s.author_id NOT IN (SELECT user_id FROM bespotted_shadowed_accounts)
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
            AND recent.kind = 'followed_spot'
            AND recent.created_at > n.created_at - INTERVAL '1 hour'
            AND recent.created_at <= n.created_at
      ) <= $3";

// Operator alerts skip the follow, spot and per-user cap guards: they have no
// spot or author, and a busy followed feed must not use up the owner's budget.
// Volume is bounded where they are created (see owner_alerts.rs).
pub(crate) const OPERATOR_PUSH_SQL: &str = "SELECT
        o.notification_id, o.subscription_id, ps.platform, ps.token, ps.p256dh, ps.auth,
        ps.locale, n.kind, NULL::text AS spot_id, NULL::text AS actor_name
    FROM UNNEST($1::text[], $2::text[]) AS c(notification_id, subscription_id)
    JOIN push_outbox o
      ON o.notification_id = c.notification_id AND o.subscription_id = c.subscription_id
    JOIN push_subscriptions ps ON ps.id = o.subscription_id
    JOIN notifications n ON n.id = o.notification_id AND n.user_id = ps.user_id
    WHERE n.kind = ANY($3::text[])
      AND n.spot_id IS NULL
      AND n.read_at IS NULL
      AND o.created_at > NOW() - INTERVAL '30 minutes'
      AND n.user_id = ANY($4::text[])
      AND NOT bespotted_account_is_restricted(n.user_id)";

// Moderation notices are about the recipient's own content and have no spot or
// author. They skip the follow, spot and hourly cap guards, and are sent even
// to a restricted account, since an author must learn why content was hidden.
// A deleted or deleting account gets nothing. The text is the same for every
// kind, so a lock screen or a push provider never learns what happened.
pub(crate) const MODERATION_PUSH_SQL: &str = "SELECT
        o.notification_id, o.subscription_id, ps.platform, ps.token, ps.p256dh, ps.auth,
        ps.locale, n.kind, NULL::text AS spot_id, NULL::text AS actor_name
    FROM UNNEST($1::text[], $2::text[]) AS c(notification_id, subscription_id)
    JOIN push_outbox o
      ON o.notification_id = c.notification_id AND o.subscription_id = c.subscription_id
    JOIN push_subscriptions ps ON ps.id = o.subscription_id
    JOIN notifications n ON n.id = o.notification_id AND n.user_id = ps.user_id
    WHERE n.kind = ANY($3::text[])
      AND n.spot_id IS NULL
      AND n.read_at IS NULL
      AND o.created_at > NOW() - INTERVAL '30 minutes'
      AND NOT EXISTS (
          SELECT 1 FROM account_deletion_requests gone WHERE gone.user_id = n.user_id
      )";

#[derive(Debug, FromRow)]
pub(crate) struct EligiblePush {
    pub(crate) notification_id: String,
    pub(crate) subscription_id: String,
    pub(crate) platform: String,
    pub(crate) token: String,
    pub(crate) p256dh: Option<String>,
    pub(crate) auth: Option<String>,
    pub(crate) locale: String,
    pub(crate) kind: String,
    pub(crate) spot_id: Option<String>,
    pub(crate) actor_name: Option<String>,
    #[sqlx(default)]
    pub(crate) preview: Option<String>,
    #[sqlx(default)]
    pub(crate) start_label: Option<String>,
}

impl EligiblePush {
    pub(crate) fn message(&self) -> PushMessage {
        let english = self.locale == "en";
        if self.kind == EVENT_REMINDER_KIND {
            let (id, spot) = (&self.notification_id, self.spot_id.as_deref());
            let (preview, start) = (self.preview.as_deref(), self.start_label.as_deref());
            return event_reminder_message(id, spot, english, preview, start);
        }
        let (title, body, path) = match (self.kind.as_str(), &self.spot_id) {
            (OPERATOR_REPORT_KIND, _) => (
                "Bespotted".to_owned(),
                if english {
                    "New report"
                } else {
                    "Nowe zgłoszenie"
                },
                "/admin/reports".to_owned(),
            ),
            (OPERATOR_HELD_KIND, _) => (
                "Bespotted".to_owned(),
                if english {
                    "A post needs review"
                } else {
                    "Wpis wymaga oceny"
                },
                "/admin/automated".to_owned(),
            ),
            (OPERATOR_FEEDBACK_KIND, _) => (
                "Bespotted".to_owned(),
                if english {
                    "New feedback"
                } else {
                    "Nowy feedback"
                },
                "/admin/feedback".to_owned(),
            ),
            (
                MODERATION_HIDDEN_KIND
                | MODERATION_RESTORED_KIND
                | MODERATION_APPROVED_KIND
                | REPORT_OUTCOME_KIND
                | ACCOUNT_RESTRICTED_KIND
                | ACCOUNT_RESTORED_KIND,
                _,
            ) => (
                "Bespotted".to_owned(),
                if english {
                    "You have a new message in Bespotted"
                } else {
                    "Masz nową wiadomość w Bespotted"
                },
                "/notifications".to_owned(),
            ),
            (MENTION_KIND, spot_id) => {
                let (title, body) = mention_push_text(english, self.actor_name.as_deref());
                let path = format!("/spots/{}", spot_id.as_deref().unwrap_or_default());
                (title, body, path)
            }
            (REPLY_KIND, spot_id) => {
                let (title, body) = reply_push_text(english, self.actor_name.as_deref());
                let path = format!("/spots/{}", spot_id.as_deref().unwrap_or_default());
                (title, body, path)
            }
            (LIKE_KIND, spot_id) => {
                let (title, body) = like_push_text(english, self.actor_name.as_deref());
                let path = format!("/spots/{}", spot_id.as_deref().unwrap_or_default());
                (title, body, path)
            }
            (_, spot_id) => (
                self.actor_name
                    .as_deref()
                    .unwrap_or_default()
                    .chars()
                    .take(PUSH_TITLE_MAX_CHARS)
                    .collect(),
                if english { "New post" } else { "Nowy wpis" },
                format!("/spots/{}", spot_id.as_deref().unwrap_or_default()),
            ),
        };
        PushMessage {
            notification_id: self.notification_id.clone(),
            spot_id: self.spot_id.clone(),
            path,
            title,
            body: body.to_owned(),
        }
    }
}
