use crate::*;
use sha2::{Digest, Sha256};

pub(crate) const DUPLICATE_SUBMIT_WINDOW_SECONDS: i64 = 60;

pub(crate) fn duplicate_submit_cutoff(received_at: DateTime<Utc>) -> DateTime<Utc> {
    received_at - ChronoDuration::seconds(DUPLICATE_SUBMIT_WINDOW_SECONDS)
}

pub(crate) struct SubmitFingerprint(Sha256);

impl SubmitFingerprint {
    pub(crate) fn new(kind: &str) -> Self {
        Self(Sha256::new()).field(kind.as_bytes())
    }

    pub(crate) fn field(mut self, value: &[u8]) -> Self {
        self.0.update((value.len() as u64).to_le_bytes());
        self.0.update(value);
        self
    }

    pub(crate) fn text(self, value: &str) -> Self {
        self.field(value.as_bytes())
    }

    pub(crate) fn finish(self) -> String {
        self.0
            .finalize()
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect()
    }
}

pub(crate) fn reply_submit_scope(
    spot_id: &str,
    parent_reply_id: Option<&str>,
    body: &str,
) -> String {
    SubmitFingerprint::new("reply")
        .text(spot_id)
        .text(parent_reply_id.unwrap_or_default())
        .text(body)
        .finish()
}

pub(crate) struct SpotSubmission<'a> {
    pub(crate) latitude: f64,
    pub(crate) longitude: f64,
    pub(crate) caption: &'a str,
    pub(crate) topics: &'a str,
    pub(crate) is_meetup: bool,
    pub(crate) meetup_at: Option<&'a str>,
    pub(crate) is_anonymous: bool,
    pub(crate) ttl_hours: i64,
    pub(crate) visibility: &'a str,
    pub(crate) media_digest: &'a str,
}

impl SpotSubmission<'_> {
    pub(crate) fn fingerprint(&self) -> String {
        SubmitFingerprint::new("spot")
            .field(&self.latitude.to_bits().to_le_bytes())
            .field(&self.longitude.to_bits().to_le_bytes())
            .text(self.caption)
            .text(self.topics)
            .field(&[self.is_meetup as u8, self.is_anonymous as u8])
            .text(self.meetup_at.unwrap_or_default())
            .field(&self.ttl_hours.to_le_bytes())
            .text(self.visibility)
            .text(self.media_digest)
            .finish()
    }
}

pub(crate) async fn lock_duplicate_submit(
    transaction: &mut sqlx::Transaction<'_, Postgres>,
    user_id: &str,
    scope: &str,
) -> Result<(), ApiError> {
    sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))")
        .bind(format!("bespotted-submit:{user_id}:{scope}"))
        .execute(&mut **transaction)
        .await
        .map_err(ApiError::internal)?;
    Ok(())
}

pub(crate) async fn find_recent_duplicate_spot_id(
    executor: impl sqlx::PgExecutor<'_>,
    user_id: &str,
    fingerprint: &str,
    received_at: DateTime<Utc>,
) -> Result<Option<String>, ApiError> {
    sqlx::query_scalar(
        "SELECT id FROM spots
         WHERE author_id = $1
           AND submit_fingerprint = $2
           AND created_at >= $3
           AND expires_at > $4
           AND moderation_hidden_at IS NULL
         ORDER BY created_at DESC, id DESC
         LIMIT 1",
    )
    .bind(user_id)
    .bind(fingerprint)
    .bind(duplicate_submit_cutoff(received_at))
    .bind(Utc::now())
    .fetch_optional(executor)
    .await
    .map_err(ApiError::internal)
}

pub(crate) async fn has_recent_spot(
    db: &PgPool,
    user_id: &str,
    received_at: DateTime<Utc>,
) -> Result<bool, ApiError> {
    sqlx::query_scalar(
        "SELECT EXISTS(
            SELECT 1 FROM spots
            WHERE author_id = $1
              AND created_at >= $2
              AND expires_at > $3
              AND moderation_hidden_at IS NULL
        )",
    )
    .bind(user_id)
    .bind(duplicate_submit_cutoff(received_at))
    .bind(Utc::now())
    .fetch_one(db)
    .await
    .map_err(ApiError::internal)
}

pub(crate) async fn find_recent_duplicate_reply(
    executor: impl sqlx::PgExecutor<'_>,
    user_id: &str,
    spot_id: &str,
    parent_reply_id: Option<&str>,
    body: &str,
    received_at: DateTime<Utc>,
) -> Result<Option<Reply>, ApiError> {
    sqlx::query_as::<_, Reply>(
        "SELECT
            r.id,
            r.spot_id,
            r.parent_reply_id,
            r.author_id,
            COALESCE(up.display_name, r.author_name) AS author_name,
            up.avatar_url AS author_avatar,
            r.body,
            r.created_at,
            (SELECT COUNT(*) FROM reply_likes rl
             WHERE rl.reply_id = r.id
               AND rl.user_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)) AS likes_count,
            FALSE AS liked,
            FALSE AS author_shadowed,
            bespotted_mentions_json(r.id, r.author_id) AS mentions
         FROM replies r
         LEFT JOIN user_profiles up ON up.user_id = r.author_id
         LEFT JOIN replies parent ON parent.id = r.parent_reply_id
         WHERE r.author_id = $1
           AND r.spot_id = $2
           AND r.parent_reply_id IS NOT DISTINCT FROM $3::text
           AND r.body = $4
           AND r.created_at >= $5
           AND r.moderation_hidden_at IS NULL
           AND (
                r.parent_reply_id IS NULL
                OR (parent.moderation_hidden_at IS NULL
                    AND parent.author_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts))
           )
         ORDER BY r.created_at DESC, r.id DESC
         LIMIT 1",
    )
    .bind(user_id)
    .bind(spot_id)
    .bind(parent_reply_id)
    .bind(body)
    .bind(duplicate_submit_cutoff(received_at))
    .fetch_optional(executor)
    .await
    .map_err(ApiError::internal)
}
