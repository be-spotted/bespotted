use crate::*;
use sha2::{Digest, Sha256};

const COMPLETED_DELETION_TOMBSTONE_HOURS: i64 = 24;
const DELETION_RETRY_INTERVAL_SECONDS: u64 = 30;
const MAX_RETRY_DELAY_SECONDS: i64 = 60 * 60;

#[derive(Debug)]
pub(crate) struct AccountDeletionResult {
    pub(crate) data_deleted: bool,
    pub(crate) identity_deletion_pending: bool,
    pub(crate) identity_deletion_required_on_device: bool,
}

pub(crate) async fn start_account_deletion(
    state: &AppState,
    user_id: &str,
) -> Result<AccountDeletionResult, ApiError> {
    if state.clerk_secret_key.is_none() {
        delete_bespotted_user_data(state, user_id, None).await?;
        return Ok(AccountDeletionResult {
            data_deleted: true,
            identity_deletion_pending: false,
            identity_deletion_required_on_device: true,
        });
    }

    sqlx::query(
        "INSERT INTO account_deletion_requests (user_id)
         VALUES ($1)
         ON CONFLICT (user_id) DO UPDATE SET
            next_attempt_at = LEAST(account_deletion_requests.next_attempt_at, NOW()),
            updated_at = NOW()",
    )
    .bind(user_id)
    .execute(&state.db)
    .await
    .map_err(ApiError::internal)?;

    process_account_deletion(state, user_id).await?;
    let identity_deleted: bool = sqlx::query_scalar(
        "SELECT identity_deleted_at IS NOT NULL
         FROM account_deletion_requests WHERE user_id = $1",
    )
    .bind(user_id)
    .fetch_one(&state.db)
    .await
    .map_err(ApiError::internal)?;

    Ok(AccountDeletionResult {
        data_deleted: true,
        identity_deletion_pending: !identity_deleted,
        identity_deletion_required_on_device: false,
    })
}

async fn process_account_deletion(state: &AppState, user_id: &str) -> Result<(), ApiError> {
    let data_deleted: bool = sqlx::query_scalar(
        "SELECT data_deleted_at IS NOT NULL
         FROM account_deletion_requests WHERE user_id = $1",
    )
    .bind(user_id)
    .fetch_one(&state.db)
    .await
    .map_err(ApiError::internal)?;
    if !data_deleted {
        delete_bespotted_user_data(state, user_id, Some(user_id)).await?;
    }

    match delete_clerk_identity(state, user_id).await {
        Ok(()) => {
            sqlx::query(
                "UPDATE account_deletion_requests
                 SET identity_deleted_at = COALESCE(identity_deleted_at, NOW()),
                     last_error_code = NULL, updated_at = NOW()
                 WHERE user_id = $1",
            )
            .bind(user_id)
            .execute(&state.db)
            .await
            .map_err(ApiError::internal)?;
        }
        Err(error_code) => {
            let attempts: i32 = sqlx::query_scalar(
                "UPDATE account_deletion_requests
                 SET attempts = attempts + 1, last_error_code = $2, updated_at = NOW()
                 WHERE user_id = $1
                 RETURNING attempts",
            )
            .bind(user_id)
            .bind(&error_code)
            .fetch_one(&state.db)
            .await
            .map_err(ApiError::internal)?;
            let delay_seconds = (30_i64
                .saturating_mul(2_i64.saturating_pow(attempts.min(7) as u32)))
            .min(MAX_RETRY_DELAY_SECONDS);
            sqlx::query(
                "UPDATE account_deletion_requests
                 SET next_attempt_at = NOW() + make_interval(secs => $2), updated_at = NOW()
                 WHERE user_id = $1",
            )
            .bind(user_id)
            .bind(delay_seconds as f64)
            .execute(&state.db)
            .await
            .map_err(ApiError::internal)?;
            tracing::warn!(error_code, "Clerk identity deletion queued for retry");
        }
    }
    Ok(())
}

async fn delete_clerk_identity(state: &AppState, user_id: &str) -> Result<(), String> {
    let Some(secret_key) = state.clerk_secret_key.as_deref() else {
        return Err("clerk_not_configured".into());
    };
    let mut url = reqwest::Url::parse(&state.clerk_api_base_url)
        .map_err(|_| "clerk_url_invalid".to_string())?;
    url.path_segments_mut()
        .map_err(|_| "clerk_url_invalid".to_string())?
        .push("users")
        .push(user_id);
    let response = state
        .http_client
        .delete(url)
        .bearer_auth(secret_key)
        .send()
        .await
        .map_err(|_| "clerk_network".to_string())?;
    if response.status().is_success() || response.status() == StatusCode::NOT_FOUND {
        Ok(())
    } else {
        Err(format!("clerk_status_{}", response.status().as_u16()))
    }
}

async fn delete_bespotted_user_data(
    state: &AppState,
    user_id: &str,
    deletion_request_user_id: Option<&str>,
) -> Result<(), ApiError> {
    let uploaded_urls: Vec<String> = sqlx::query_scalar(&format!(
        "SELECT image_url FROM spots WHERE author_id = $1 AND image_url LIKE '/uploads/%'
         UNION SELECT media_url FROM spots WHERE author_id = $1 AND media_url LIKE '/uploads/%'
         UNION SELECT image_url FROM scheduled_spots WHERE author_id = $1 AND image_url LIKE '/uploads/%'
         UNION SELECT media_url FROM scheduled_spots WHERE author_id = $1 AND media_url LIKE '/uploads/%'
         UNION {}
         UNION {}
         UNION SELECT avatar_url FROM user_profiles WHERE user_id = $1 AND avatar_url LIKE '/uploads/%'
         UNION SELECT cover_url FROM user_profiles WHERE user_id = $1 AND cover_url LIKE '/uploads/%'",
        extra_picture_urls_sql("spots", "spots.author_id = $1"),
        extra_picture_urls_sql("scheduled_spots", "scheduled_spots.author_id = $1"),
    ))
    .bind(user_id)
    .fetch_all(&state.db)
    .await
    .map_err(ApiError::internal)?;
    let mut transaction = state.db.begin().await.map_err(ApiError::internal)?;
    allow_restricted_account_cleanup(&mut transaction).await?;
    lock_account_moderation_state(&mut transaction, user_id).await?;
    if let Some(request_user_id) = deletion_request_user_id {
        let already_deleted: bool = sqlx::query_scalar(
            "SELECT data_deleted_at IS NOT NULL
             FROM account_deletion_requests WHERE user_id = $1 FOR UPDATE",
        )
        .bind(request_user_id)
        .fetch_one(&mut *transaction)
        .await
        .map_err(ApiError::internal)?;
        if already_deleted {
            transaction.commit().await.map_err(ApiError::internal)?;
            return Ok(());
        }
    }

    // Deleting every post at once must not tell the live map which places were one author's.
    sqlx::query("SELECT set_config('bespotted.live_quiet', 'on', TRUE)")
        .execute(&mut *transaction)
        .await
        .map_err(ApiError::internal)?;
    for statement in [
        // A report belongs to the safety queue, not only to its author: leaving
        // must not erase a complaint or an open case. These keep no id of the
        // person. No approved policy allows keeping the content, so it still goes.
        // Free text could name the reporter or the reported person, so only the app's
        // fixed reasons stay.
        "UPDATE reports SET reporter_user_id = 'deleted-reporter:' || id, reason = CASE WHEN reason IN ('Bezpieczeństwo dziecka lub wykorzystywanie seksualne', 'Child safety or sexual exploitation', 'Spam', 'Treść obraźliwa lub nękanie', 'Abusive content or harassment', 'Fałszywe informacje', 'False information', 'Naruszenie prywatności', 'Privacy violation', 'Inne', 'Other', 'Treść nielegalna', 'Illegal content') THEN reason ELSE 'Inne' END, details = NULL, updated_at = NOW() WHERE reporter_user_id = $1",
        "UPDATE reports SET reason = CASE WHEN reason IN ('Bezpieczeństwo dziecka lub wykorzystywanie seksualne', 'Child safety or sexual exploitation', 'Spam', 'Treść obraźliwa lub nękanie', 'Abusive content or harassment', 'Fałszywe informacje', 'False information', 'Naruszenie prywatności', 'Privacy violation', 'Inne', 'Other', 'Treść nielegalna', 'Illegal content') THEN reason ELSE 'Inne' END, details = NULL, evidence = NULL, reviewer_note = NULL, updated_at = NOW() WHERE status IN ('pending', 'reviewing') AND ((target_type = 'user' AND target_id = $1) OR (target_type = 'spot' AND target_id IN (SELECT id FROM spots WHERE author_id = $1)) OR (target_type = 'reply' AND target_id IN (SELECT id FROM replies WHERE author_id = $1)))",
        "UPDATE reports SET target_id = 'deleted-account:' || id, updated_at = NOW() WHERE target_type = 'user' AND target_id = $1 AND status IN ('pending', 'reviewing')",
        // A closed report about content that goes away takes its outcome notice with it.
        "DELETE FROM notifications WHERE kind = 'report_outcome' AND target_type = 'report' AND target_id IN (SELECT id FROM reports WHERE status NOT IN ('pending', 'reviewing') AND ((target_type = 'user' AND target_id = $1) OR (target_type = 'spot' AND target_id IN (SELECT id FROM spots WHERE author_id = $1)) OR (target_type = 'reply' AND target_id IN (SELECT id FROM replies WHERE author_id = $1))))",
        "DELETE FROM reports WHERE status NOT IN ('pending', 'reviewing') AND ((target_type = 'user' AND target_id = $1) OR (target_type = 'spot' AND target_id IN (SELECT id FROM spots WHERE author_id = $1)) OR (target_type = 'reply' AND target_id IN (SELECT id FROM replies WHERE author_id = $1)))",
        "DELETE FROM push_subscriptions WHERE user_id = $1",
        "DELETE FROM notifications WHERE user_id = $1 OR actor_id = $1 OR spot_id IN (SELECT id FROM spots WHERE author_id = $1)",
        "DELETE FROM content_mentions WHERE mentioned_user_id = $1",
        "DELETE FROM reply_likes WHERE user_id = $1 OR reply_id IN (SELECT id FROM replies WHERE author_id = $1)",
        "DELETE FROM likes WHERE user_id = $1",
        "DELETE FROM spot_views WHERE viewer_key = 'u:' || $1",
        "DELETE FROM spot_saves WHERE user_id = $1",
        "DELETE FROM saved_event_reminders WHERE user_id = $1",
        "DELETE FROM follows WHERE follower_id = $1 OR following_id = $1",
        "DELETE FROM blocks WHERE blocker_id = $1 OR blocked_id = $1",
        "DELETE FROM direct_message_reactions WHERE user_id = $1",
        "DELETE FROM direct_conversations WHERE requester_id = $1 OR recipient_id = $1",
        "DELETE FROM replies WHERE author_id = $1",
        "DELETE FROM spots WHERE author_id = $1",
        "DELETE FROM scheduled_spots WHERE author_id = $1",
        "DELETE FROM user_profiles WHERE user_id = $1",
        "DELETE FROM legal_acceptances WHERE user_id = $1",
        "DELETE FROM rate_limit_events WHERE user_id = $1",
        // A held post or a possible crisis or self-harm alert already alerted a person, who must
        // still be able to see and close it. Like a report, the case keeps no id
        // of the author and none of the content.
        "UPDATE moderation_cases SET actor_user_id = 'deleted-account:' || id, subject_id = NULL, target_id = NULL, content = 'Treść usunięta razem z kontem.', content_hash = repeat('0', 64), reviewer_note = NULL, updated_at = NOW() WHERE actor_user_id = $1 AND status IN ('pending', 'reviewing') AND source IN ('held_for_review', 'crisis_held', 'self_harm_alert')",
        "DELETE FROM moderation_cases WHERE actor_user_id = $1",
        "DELETE FROM moderation_judge_backlog WHERE actor_user_id = $1",
        "DELETE FROM feedback_items WHERE user_id = $1",
    ] {
        sqlx::query(statement)
            .bind(user_id)
            .execute(&mut *transaction)
            .await
            .map_err(ApiError::internal)?;
    }
    if let Some(request_user_id) = deletion_request_user_id {
        sqlx::query(
            "UPDATE account_deletion_requests
             SET data_deleted_at = COALESCE(data_deleted_at, NOW()), updated_at = NOW()
             WHERE user_id = $1",
        )
        .bind(request_user_id)
        .execute(&mut *transaction)
        .await
        .map_err(ApiError::internal)?;
    }
    transaction.commit().await.map_err(ApiError::internal)?;
    for url in uploaded_urls {
        remove_uploaded_file(Some(&url)).await;
    }
    clear_all_response_caches(state).await;
    Ok(())
}

pub(crate) fn spawn_account_deletion_worker(state: AppState) {
    if state.clerk_secret_key.is_none() {
        return;
    }
    tokio::spawn(async move {
        let mut interval =
            tokio::time::interval(StdDuration::from_secs(DELETION_RETRY_INTERVAL_SECONDS));
        loop {
            interval.tick().await;
            match process_pending_deletions(&state).await {
                Ok(0) => {}
                Ok(failed_count) => {
                    tracing::error!(
                        failed_count,
                        "Account deletion retry batch completed with failures"
                    );
                }
                Err(error) => {
                    tracing::error!(?error, "Account deletion retry worker failed");
                }
            }
        }
    });
}

pub(crate) async fn process_pending_deletions(state: &AppState) -> Result<usize, ApiError> {
    let user_ids: Vec<String> = sqlx::query_scalar(
        "SELECT user_id FROM account_deletion_requests
         WHERE identity_deleted_at IS NULL AND next_attempt_at <= NOW()
         ORDER BY requested_at ASC LIMIT 20",
    )
    .fetch_all(&state.db)
    .await
    .map_err(ApiError::internal)?;
    let mut failed_count = 0;
    for user_id in user_ids {
        if let Err(error) = process_account_deletion(state, &user_id).await {
            failed_count += 1;
            let deletion_request_hash = hex::encode(Sha256::digest(user_id.as_bytes()));
            tracing::error!(
                ?error,
                %deletion_request_hash,
                "Account deletion retry failed; continuing with remaining requests"
            );
        }
    }
    sqlx::query(
        "DELETE FROM account_deletion_requests
         WHERE identity_deleted_at < NOW() - make_interval(hours => $1)",
    )
    .bind(COMPLETED_DELETION_TOMBSTONE_HOURS as i32)
    .execute(&state.db)
    .await
    .map_err(ApiError::internal)?;
    Ok(failed_count)
}
