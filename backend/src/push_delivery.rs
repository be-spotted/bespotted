use crate::push_messages::{
    ELIGIBLE_PUSH_SQL, EligiblePush, MODERATION_PUSH_SQL, OPERATOR_PUSH_SQL,
};
use crate::routes::event_reminders::{EVENT_REMINDER_PUSH_SQL, create_due_event_reminders};
use crate::routes::like_notifications::LIKE_PUSH_SQL;
use crate::routes::mentions::MENTION_PUSH_SQL;
use crate::routes::reply_notifications::REPLY_PUSH_SQL;
use crate::*;
use tokio::task::JoinSet;

const PUSH_BATCH_SIZE: i64 = 100;
const PUSH_EXPO_CHUNK: usize = 100;
const PUSH_WEB_CONCURRENCY: usize = 8;
const PUSH_MAX_ATTEMPTS: i32 = 4;
const PUSH_LEASE_SECONDS: f64 = 300.0;
const PUSH_SUBSCRIPTION_IDLE_DAYS: i32 = 90;
const PUSH_POLL_INTERVAL: StdDuration = StdDuration::from_secs(10);
const PUSH_RECEIPT_INTERVAL: StdDuration = StdDuration::from_secs(60);

#[derive(Debug, FromRow)]
struct ClaimedPush {
    notification_id: String,
    subscription_id: String,
    attempts: i32,
}

pub(crate) fn spawn_push_worker(state: AppState) {
    tokio::spawn(async move {
        let mut last_receipt_check = Instant::now();
        loop {
            tokio::select! {
                _ = tokio::time::sleep(PUSH_POLL_INTERVAL) => {}
                _ = state.push.woken() => {}
            }
            loop {
                match process_push_outbox(&state).await {
                    Ok(claimed) if claimed as i64 >= PUSH_BATCH_SIZE => continue,
                    Ok(_) => break,
                    Err(error) => {
                        tracing::error!(?error, "Push delivery batch failed");
                        break;
                    }
                }
            }
            if last_receipt_check.elapsed() >= PUSH_RECEIPT_INTERVAL {
                last_receipt_check = Instant::now();
                if let Err(error) = process_expo_receipts(&state).await {
                    tracing::error!(?error, "Expo push receipt check failed");
                }
                if let Err(error) = run_operator_alert_maintenance(&state).await {
                    tracing::error!(?error, "Operator alert maintenance failed");
                }
                if let Err(error) = create_due_event_reminders(&state).await {
                    tracing::error!(?error, "Saved event reminders failed");
                }
            }
        }
    });
}

pub(crate) async fn process_push_outbox(state: &AppState) -> Result<usize, sqlx::Error> {
    if !state.push.config.delivery_enabled {
        sqlx::query("DELETE FROM push_outbox")
            .execute(&state.db)
            .await?;
        return Ok(0);
    }
    let claimed: Vec<ClaimedPush> = sqlx::query_as(
        "UPDATE push_outbox o
         SET attempts = o.attempts + 1,
             next_attempt_at = NOW() + make_interval(secs => $1)
         WHERE (o.notification_id, o.subscription_id) IN (
             SELECT notification_id, subscription_id FROM push_outbox
             WHERE next_attempt_at <= NOW()
             ORDER BY next_attempt_at
             LIMIT $2
             FOR UPDATE SKIP LOCKED
         )
         RETURNING o.notification_id, o.subscription_id, o.attempts",
    )
    .bind(PUSH_LEASE_SECONDS)
    .bind(PUSH_BATCH_SIZE)
    .fetch_all(&state.db)
    .await?;
    if claimed.is_empty() {
        return Ok(0);
    }
    let notification_ids: Vec<&str> = claimed.iter().map(|c| c.notification_id.as_str()).collect();
    let subscription_ids: Vec<&str> = claimed.iter().map(|c| c.subscription_id.as_str()).collect();
    let mut eligible: Vec<EligiblePush> = sqlx::query_as(ELIGIBLE_PUSH_SQL)
        .bind(&notification_ids)
        .bind(&subscription_ids)
        .bind(state.push.config.max_per_user_per_hour)
        .fetch_all(&state.db)
        .await?;
    for kind_sql in [
        MENTION_PUSH_SQL,
        REPLY_PUSH_SQL,
        LIKE_PUSH_SQL,
        EVENT_REMINDER_PUSH_SQL,
    ] {
        eligible.extend(
            sqlx::query_as::<_, EligiblePush>(kind_sql)
                .bind(&notification_ids)
                .bind(&subscription_ids)
                .bind(state.push.config.max_per_user_per_hour)
                .fetch_all(&state.db)
                .await?,
        );
    }
    let operator_kinds: Vec<&str> = OPERATOR_KINDS.to_vec();
    let admin_ids: Vec<&str> = state.admin_user_ids.iter().map(String::as_str).collect();
    eligible.extend(
        sqlx::query_as::<_, EligiblePush>(OPERATOR_PUSH_SQL)
            .bind(&notification_ids)
            .bind(&subscription_ids)
            .bind(&operator_kinds)
            .bind(&admin_ids)
            .fetch_all(&state.db)
            .await?,
    );

    let moderation_kinds = moderation_notice_kinds(true);
    eligible.extend(
        sqlx::query_as::<_, EligiblePush>(MODERATION_PUSH_SQL)
            .bind(&notification_ids)
            .bind(&subscription_ids)
            .bind(&moderation_kinds)
            .fetch_all(&state.db)
            .await?,
    );

    let eligible_keys: HashSet<(&str, &str)> = eligible
        .iter()
        .map(|e| (e.notification_id.as_str(), e.subscription_id.as_str()))
        .collect();
    for item in &claimed {
        let key = (item.notification_id.as_str(), item.subscription_id.as_str());
        if !eligible_keys.contains(&key) {
            delete_outbox_row(&state.db, key.0, key.1).await?;
        }
    }

    let mut outcomes = Vec::with_capacity(eligible.len());
    let (expo, web): (Vec<_>, Vec<_>) = eligible.iter().partition(|e| e.platform != "web");
    for chunk in expo.chunks(PUSH_EXPO_CHUNK) {
        let messages: Vec<PushMessage> = chunk.iter().map(|e| e.message()).collect();
        let items: Vec<(&str, &PushMessage)> = chunk
            .iter()
            .zip(&messages)
            .map(|(e, message)| (e.token.as_str(), message))
            .collect();
        let results = send_expo_batch(&state.push, &items).await;
        outcomes.extend(chunk.iter().copied().zip(results));
    }
    outcomes.extend(send_web_batch(state, &web).await);

    let attempts: HashMap<(&str, &str), i32> = claimed
        .iter()
        .map(|c| {
            (
                (c.notification_id.as_str(), c.subscription_id.as_str()),
                c.attempts,
            )
        })
        .collect();
    for (push, outcome) in outcomes {
        let key = (push.notification_id.as_str(), push.subscription_id.as_str());
        let attempts = attempts.get(&key).copied().unwrap_or(PUSH_MAX_ATTEMPTS);
        if let Err(error) = apply_outcome(&state.db, push, attempts, outcome).await {
            tracing::error!(?error, "Could not record a push delivery outcome");
        }
    }
    Ok(claimed.len())
}

async fn send_web_batch<'a>(
    state: &AppState,
    pushes: &[&'a EligiblePush],
) -> Vec<(&'a EligiblePush, DeliveryOutcome)> {
    let semaphore = Arc::new(Semaphore::new(PUSH_WEB_CONCURRENCY));
    let mut tasks = JoinSet::new();
    for (index, push) in pushes.iter().enumerate() {
        let (Some(p256dh), Some(auth)) = (push.p256dh.clone(), push.auth.clone()) else {
            continue;
        };
        let service = state.push.clone();
        let semaphore = semaphore.clone();
        let endpoint = push.token.clone();
        let message = push.message();
        tasks.spawn(async move {
            let _permit = semaphore.acquire_owned().await;
            let outcome = send_web_push(&service, &endpoint, &p256dh, &auth, &message).await;
            (index, outcome)
        });
    }
    let mut results: Vec<(&EligiblePush, DeliveryOutcome)> = pushes
        .iter()
        .map(|push| (*push, DeliveryOutcome::Drop))
        .collect();
    while let Some(joined) = tasks.join_next().await {
        match joined {
            Ok((index, outcome)) => results[index].1 = outcome,
            Err(error) => tracing::error!(?error, "Web push task failed"),
        }
    }
    results
}

async fn apply_outcome(
    db: &PgPool,
    push: &EligiblePush,
    attempts: i32,
    outcome: DeliveryOutcome,
) -> Result<(), sqlx::Error> {
    match outcome {
        DeliveryOutcome::Sent { ticket_id } => {
            delete_outbox_row(db, &push.notification_id, &push.subscription_id).await?;
            if let Some(ticket_id) = ticket_id {
                sqlx::query(
                    "INSERT INTO push_receipts (ticket_id, subscription_id)
                     VALUES ($1, $2) ON CONFLICT DO NOTHING",
                )
                .bind(ticket_id)
                .bind(&push.subscription_id)
                .execute(db)
                .await?;
            }
        }
        DeliveryOutcome::InvalidSubscription => {
            sqlx::query("DELETE FROM push_subscriptions WHERE id = $1")
                .bind(&push.subscription_id)
                .execute(db)
                .await?;
        }
        DeliveryOutcome::Retry if attempts < PUSH_MAX_ATTEMPTS => {
            let delay_seconds = 30_f64 * 2_f64.powi(attempts);
            sqlx::query(
                "UPDATE push_outbox SET next_attempt_at = NOW() + make_interval(secs => $3)
                 WHERE notification_id = $1 AND subscription_id = $2",
            )
            .bind(&push.notification_id)
            .bind(&push.subscription_id)
            .bind(delay_seconds)
            .execute(db)
            .await?;
        }
        DeliveryOutcome::Retry | DeliveryOutcome::Drop => {
            delete_outbox_row(db, &push.notification_id, &push.subscription_id).await?;
        }
    }
    Ok(())
}

async fn delete_outbox_row(
    db: &PgPool,
    notification_id: &str,
    subscription_id: &str,
) -> Result<(), sqlx::Error> {
    sqlx::query("DELETE FROM push_outbox WHERE notification_id = $1 AND subscription_id = $2")
        .bind(notification_id)
        .bind(subscription_id)
        .execute(db)
        .await?;
    Ok(())
}

pub(crate) async fn process_expo_receipts(state: &AppState) -> Result<(), sqlx::Error> {
    let rows: Vec<(String, String)> = sqlx::query_as(
        "UPDATE push_receipts SET checked_at = NOW()
         WHERE ticket_id IN (
             SELECT ticket_id FROM push_receipts
             WHERE created_at < NOW() - INTERVAL '15 minutes'
             ORDER BY checked_at NULLS FIRST, created_at
             LIMIT 300
         )
         RETURNING ticket_id, subscription_id",
    )
    .fetch_all(&state.db)
    .await?;
    if !rows.is_empty() {
        let ticket_ids: Vec<String> = rows.iter().map(|(ticket, _)| ticket.clone()).collect();
        if let Some(receipts) = fetch_expo_receipts(&state.push, &ticket_ids).await {
            for (ticket_id, subscription_id) in &rows {
                let Some(receipt) = receipts.get(ticket_id) else {
                    continue;
                };
                if expo_error_code(receipt) == Some("DeviceNotRegistered") {
                    sqlx::query("DELETE FROM push_subscriptions WHERE id = $1")
                        .bind(subscription_id)
                        .execute(&state.db)
                        .await?;
                }
                sqlx::query("DELETE FROM push_receipts WHERE ticket_id = $1")
                    .bind(ticket_id)
                    .execute(&state.db)
                    .await?;
            }
        }
    }
    sqlx::query("DELETE FROM push_receipts WHERE created_at < NOW() - INTERVAL '24 hours'")
        .execute(&state.db)
        .await?;
    sqlx::query(
        "DELETE FROM push_subscriptions WHERE last_seen_at < NOW() - make_interval(days => $1)",
    )
    .bind(PUSH_SUBSCRIPTION_IDLE_DAYS)
    .execute(&state.db)
    .await?;
    Ok(())
}
