use crate::*;

pub(crate) const FOLLOW_ACTION: &str = "follow";
pub(crate) const BLOCK_ACTION: &str = "block";
pub(crate) const UNFOLLOW_ACTION: &str = "unfollow";
pub(crate) const UNBLOCK_ACTION: &str = "unblock";
pub(crate) const RELATION_CHANGE_LIMIT: i64 = 30;
pub(crate) const RELATION_REMOVAL_LIMIT: i64 = 60;
pub(crate) const REPORT_ACTION: &str = "report";
pub(crate) const AVATAR_UPLOAD_ACTION: &str = "avatar_upload";
pub(crate) const PROFILE_HANDLE_CHANGE_ACTION: &str = "profile_handle_change";
pub(crate) const PROFILE_UPDATE_ACTION: &str = "profile_update";
pub(crate) const SPOT_CREATE_ACTION: &str = "spot_create";
pub(crate) const SPOT_UPDATE_ACTION: &str = "spot_update";
pub(crate) const PROFILE_HANDLE_CHANGE_LIMIT: i64 = 3;
pub(crate) const PROFILE_UPDATE_LIMIT: i64 = 20;
pub(crate) const REPLY_CREATE_ACTION: &str = "reply_create";
pub(crate) const REPLY_UPDATE_ACTION: &str = "reply_update";
pub(crate) const MESSAGE_SEND_ACTION: &str = "message_send";
pub(crate) const MESSAGE_REQUEST_ACTION: &str = "message_request";
pub(crate) const MESSAGE_REACTION_ACTION: &str = "message_reaction";
pub(crate) const RATE_LIMIT_BYPASS_USER_IDS_ENV: &str = "RATE_LIMIT_BYPASS_USER_IDS";

pub(crate) fn rate_limit_bypass_user_ids(raw: &str) -> HashSet<String> {
    raw.split(',')
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_owned)
        .collect()
}

pub(crate) const OFFICIAL_PUBLISHER_USER_IDS_ENV: &str = "OFFICIAL_PUBLISHER_USER_IDS";
pub(crate) const MAX_OFFICIAL_PUBLISHERS: usize = 2;

/// How many spots one account may create. Every spot still passes text and
/// image moderation and the duplicate check, whatever the quota.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) struct SpotQuota {
    pub(crate) per_ten_minutes: i64,
    pub(crate) attempts_per_ten_minutes: i64,
    pub(crate) per_day: i64,
}

pub(crate) const PERSONAL_SPOT_QUOTA: SpotQuota = SpotQuota {
    per_ten_minutes: 5,
    attempts_per_ten_minutes: 15,
    per_day: 40,
};

/// The project's own account posts event and place listings in batches, so it
/// gets a higher but still bounded quota. Unlike RATE_LIMIT_BYPASS_USER_IDS
/// this is allowed in production: it lifts no check, only the counts.
pub(crate) const OFFICIAL_SPOT_QUOTA: SpotQuota = SpotQuota {
    per_ten_minutes: 30,
    attempts_per_ten_minutes: 90,
    per_day: 400,
};

pub(crate) fn official_publisher_ids() -> HashSet<String> {
    rate_limit_bypass_user_ids(&env::var(OFFICIAL_PUBLISHER_USER_IDS_ENV).unwrap_or_default())
}

pub(crate) fn spot_quota_for(user_id: &str) -> SpotQuota {
    if official_publisher_ids().contains(user_id) {
        OFFICIAL_SPOT_QUOTA
    } else {
        PERSONAL_SPOT_QUOTA
    }
}

pub(crate) fn rate_limit_bypassed(user_id: &str) -> bool {
    env::var(RATE_LIMIT_BYPASS_USER_IDS_ENV)
        .ok()
        .is_some_and(|raw| rate_limit_bypass_user_ids(&raw).contains(user_id))
}

#[cfg(test)]
pub(crate) async fn ensure_rate_limit_schema(db: &PgPool) -> Result<()> {
    sqlx::query(
        "CREATE TABLE IF NOT EXISTS rate_limit_events (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            action TEXT NOT NULL,
            created_at TIMESTAMPTZ NOT NULL
        )",
    )
    .execute(db)
    .await?;
    sqlx::query(
        "CREATE INDEX IF NOT EXISTS idx_rate_limit_events_user_action_created
         ON rate_limit_events (user_id, action, created_at DESC)",
    )
    .execute(db)
    .await?;
    sqlx::query(
        "CREATE INDEX IF NOT EXISTS idx_rate_limit_events_created
         ON rate_limit_events (created_at)",
    )
    .execute(db)
    .await?;
    Ok(())
}

pub(crate) fn rate_limit_exceeded_error() -> ApiError {
    ApiError::TooManyRequests(
        "Zbyt wiele działań w krótkim czasie. Spróbuj ponownie później.".into(),
    )
}

pub(crate) async fn action_rate_limited(
    db: &PgPool,
    user_id: &str,
    action: &str,
    limit: i64,
    window: ChronoDuration,
) -> Result<bool, ApiError> {
    if rate_limit_bypassed(user_id) {
        return Ok(false);
    }
    let recent_count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM rate_limit_events
         WHERE user_id = $1 AND action = $2 AND created_at >= $3",
    )
    .bind(user_id)
    .bind(action)
    .bind(Utc::now() - window)
    .fetch_one(db)
    .await
    .map_err(ApiError::internal)?;
    Ok(recent_count >= limit)
}

pub(crate) async fn enforce_action_rate_limit(
    db: &PgPool,
    user_id: &str,
    action: &str,
    limit: i64,
    window: ChronoDuration,
) -> Result<(), ApiError> {
    if rate_limit_bypassed(user_id) {
        return Ok(());
    }
    let mut transaction = db.begin().await.map_err(ApiError::internal)?;
    let lock_key = format!("{user_id}:{action}");
    sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))")
        .bind(lock_key)
        .execute(&mut *transaction)
        .await
        .map_err(ApiError::internal)?;

    let cutoff = Utc::now() - window;
    let recent_count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM rate_limit_events
         WHERE user_id = $1 AND action = $2 AND created_at >= $3",
    )
    .bind(user_id)
    .bind(action)
    .bind(cutoff)
    .fetch_one(&mut *transaction)
    .await
    .map_err(ApiError::internal)?;

    if recent_count >= limit {
        return Err(rate_limit_exceeded_error());
    }

    sqlx::query(
        "INSERT INTO rate_limit_events (id, user_id, action, created_at)
         VALUES ($1, $2, $3, $4)",
    )
    .bind(Uuid::new_v4().to_string())
    .bind(user_id)
    .bind(action)
    .bind(Utc::now())
    .execute(&mut *transaction)
    .await
    .map_err(ApiError::internal)?;
    sqlx::query("DELETE FROM rate_limit_events WHERE created_at < $1")
        .bind(Utc::now() - ChronoDuration::days(7))
        .execute(&mut *transaction)
        .await
        .map_err(ApiError::internal)?;
    transaction.commit().await.map_err(ApiError::internal)
}
