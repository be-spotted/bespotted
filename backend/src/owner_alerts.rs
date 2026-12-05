use crate::*;

pub(crate) const OPERATOR_REPORT_KIND: &str = "operator_report";
pub(crate) const OPERATOR_FEEDBACK_KIND: &str = "operator_feedback";
/// A post a person must look at: held by the rules, the judge or OpenAI, or
/// published with possible self-harm or a model alert.
pub(crate) const OPERATOR_HELD_KIND: &str = "operator_held";
pub(crate) const OPERATOR_KINDS: [&str; 3] = [
    OPERATOR_REPORT_KIND,
    OPERATOR_FEEDBACK_KIND,
    OPERATOR_HELD_KIND,
];
const OPERATOR_ACTOR: &str = "system";
const OPERATOR_ALERT_COLLAPSE_MINUTES: i32 = 15;
const IMMEDIATE_ALERT_ACTION: &str = "operator_alert_immediate";
const IMMEDIATE_ALERTS_PER_HOUR: i64 = 3;

const OPERATOR_ALERT_TIMEOUT: StdDuration = StdDuration::from_secs(3);
const OPERATOR_ALERT_RETENTION_DAYS: i32 = 30;
const NOT_DELETED: &str =
    "NOT EXISTS (SELECT 1 FROM account_deletion_requests gone WHERE gone.user_id = admin.user_id)";

/// Best-effort: runs after the report or feedback is committed, and a failure
/// is only logged, so it can never fail the request that triggered it, which
/// waits for it at most `OPERATOR_ALERT_TIMEOUT`. While an admin still has an unread alert of this kind from the last 15
/// minutes, a new one is not created. A report skipped that way, or because
/// another request held the lock, is picked up by `catch_up_operator_alerts`.
pub(crate) async fn notify_operators(state: &AppState, kind: &'static str, source_user_id: &str) {
    notify(state, kind, source_user_id, OPERATOR_ALERT_COLLAPSE_MINUTES).await;
}

/// A possible crisis: alerts and pushes even while an earlier alert is unread.
pub(crate) async fn notify_operators_now(
    state: &AppState,
    kind: &'static str,
    source_user_id: &str,
) {
    notify(state, kind, source_user_id, 0).await;
}

/// Alerts at once for the first few cases one person opens in an hour. After
/// that their alerts collapse like reports, so an account that keeps varying a
/// held text cannot flood the operator's phone.
pub(crate) async fn notify_operators_soon(
    state: &AppState,
    kind: &'static str,
    source_user_id: &str,
) {
    let immediate = enforce_action_rate_limit(
        &state.db,
        source_user_id,
        IMMEDIATE_ALERT_ACTION,
        IMMEDIATE_ALERTS_PER_HOUR,
        ChronoDuration::hours(1),
    )
    .await
    .is_ok();
    let collapse = if immediate {
        0
    } else {
        OPERATOR_ALERT_COLLAPSE_MINUTES
    };
    notify(state, kind, source_user_id, collapse).await;
}

async fn notify(state: &AppState, kind: &'static str, source_user_id: &str, collapse_minutes: i32) {
    let recipients: Vec<String> = state
        .admin_user_ids
        .iter()
        .filter(|admin| admin.as_str() != source_user_id)
        .cloned()
        .collect();
    if recipients.is_empty() {
        return;
    }
    let created = tokio::time::timeout(
        OPERATOR_ALERT_TIMEOUT,
        insert_operator_alerts(&state.db, kind, &recipients, collapse_minutes),
    )
    .await;
    match created {
        Ok(Ok(0)) => {}
        Ok(Ok(_)) => state.push.wake(),
        Ok(Err(error)) => tracing::warn!(?error, kind, "Could not create operator alerts"),
        Err(_) => tracing::warn!(kind, "Creating operator alerts timed out"),
    }
}

async fn insert_operator_alerts(
    db: &PgPool,
    kind: &str,
    recipients: &[String],
    collapse_minutes: i32,
) -> Result<u64, sqlx::Error> {
    let mut transaction = db.begin().await?;
    // The lock only guards the collapse check, so an alert that never collapses
    // does not need it and is never skipped.
    let locked: bool = collapse_minutes == 0
        || sqlx::query_scalar("SELECT pg_try_advisory_xact_lock(hashtextextended($1, 0))")
            .bind(format!("operator_alert:{kind}"))
            .fetch_one(&mut *transaction)
            .await?;
    if !locked {
        return Ok(0);
    }
    let inserted = sqlx::query(&format!(
        "INSERT INTO notifications (id, user_id, actor_id, spot_id, kind, created_at)
         SELECT $1 || ':' || admin.user_id, admin.user_id, $2, NULL, $3, NOW()
         FROM UNNEST($4::text[]) AS admin(user_id)
         WHERE {NOT_DELETED}
           AND NOT EXISTS (
             SELECT 1 FROM notifications recent
             WHERE recent.user_id = admin.user_id
               AND recent.kind = $3
               AND recent.read_at IS NULL
               AND recent.created_at > NOW() - make_interval(mins => $5)
         )"
    ))
    .bind(Uuid::new_v4().to_string())
    .bind(OPERATOR_ACTOR)
    .bind(kind)
    .bind(recipients)
    .bind(collapse_minutes)
    .execute(&mut *transaction)
    .await?
    .rows_affected();
    transaction.commit().await?;
    Ok(inserted)
}

/// Loading an inbox tab counts as seeing its alerts, so the next report alerts
/// again. Failures are ignored: reading the inbox must never fail on this.
pub(crate) async fn mark_operator_alerts_read(db: &PgPool, user_id: &str, kind: &str) {
    let result = sqlx::query(
        "UPDATE notifications SET read_at = NOW()
         WHERE user_id = $1 AND kind = $2 AND spot_id IS NULL AND read_at IS NULL",
    )
    .bind(user_id)
    .bind(kind)
    .execute(db)
    .await;
    if let Err(error) = result {
        tracing::warn!(?error, kind, "Could not mark operator alerts read");
    }
}

const PENDING_REPORT_FROM_OTHERS: &str = "SELECT 1 FROM reports item
    WHERE item.status = 'pending' AND item.reporter_user_id <> admin.user_id";
const PENDING_FEEDBACK_FROM_OTHERS: &str = "SELECT 1 FROM feedback_items item
    WHERE item.status = 'pending' AND item.user_id <> admin.user_id";
// Model alerts are already published and frequent, so a collapsed one waits in
// the queue instead of pushing again.
const PENDING_HELD_FROM_OTHERS: &str = "SELECT 1 FROM moderation_cases item
    WHERE item.source IN ('held_for_review', 'crisis_held', 'self_harm_alert')
      AND item.status = 'pending'
      AND item.actor_user_id <> admin.user_id";

/// Worker tick. An admin whose newest alert of a kind is over 15 minutes old
/// gets one more when a pending item of that kind is newer than that alert.
/// The new alert is newer than every item that existed, so one batch of
/// collapsed items produces one catch-up. An item still pending when its read
/// alert is pruned can alert once more. Also removes read alerts older than 30 days.
pub(crate) async fn run_operator_alert_maintenance(state: &AppState) -> Result<(), sqlx::Error> {
    let admins: Vec<String> = state.admin_user_ids.iter().cloned().collect();
    if !admins.is_empty() {
        for (kind, pending) in [
            (OPERATOR_REPORT_KIND, PENDING_REPORT_FROM_OTHERS),
            (OPERATOR_FEEDBACK_KIND, PENDING_FEEDBACK_FROM_OTHERS),
            (OPERATOR_HELD_KIND, PENDING_HELD_FROM_OTHERS),
        ] {
            if catch_up_operator_alerts(&state.db, kind, pending, &admins).await? > 0 {
                state.push.wake();
            }
        }
    }
    sqlx::query(
        "DELETE FROM notifications
         WHERE spot_id IS NULL AND kind = ANY($1)
           AND read_at < NOW() - make_interval(days => $2)",
    )
    .bind(OPERATOR_KINDS.map(String::from).to_vec())
    .bind(OPERATOR_ALERT_RETENTION_DAYS)
    .execute(&state.db)
    .await?;
    Ok(())
}

async fn catch_up_operator_alerts(
    db: &PgPool,
    kind: &str,
    pending_item: &str,
    admins: &[String],
) -> Result<u64, sqlx::Error> {
    let mut transaction = db.begin().await?;
    let locked: bool =
        sqlx::query_scalar("SELECT pg_try_advisory_xact_lock(hashtextextended($1, 0))")
            .bind(format!("operator_alert:{kind}"))
            .fetch_one(&mut *transaction)
            .await?;
    if !locked {
        return Ok(0);
    }
    let inserted = sqlx::query(&format!(
        "INSERT INTO notifications (id, user_id, actor_id, spot_id, kind, created_at)
         SELECT $1 || ':' || admin.user_id, admin.user_id, $2, NULL, $3, NOW()
         FROM UNNEST($4::text[]) AS admin(user_id)
         WHERE {NOT_DELETED}
           AND NOT EXISTS (
             SELECT 1 FROM notifications recent
             WHERE recent.user_id = admin.user_id AND recent.kind = $3
               AND recent.created_at > NOW() - make_interval(mins => $5)
         )
           AND EXISTS (
             {pending_item}
               AND item.created_at > COALESCE(
                 (SELECT MAX(last.created_at) FROM notifications last
                  WHERE last.user_id = admin.user_id AND last.kind = $3),
                 '-infinity'::timestamptz)
         )"
    ))
    .bind(Uuid::new_v4().to_string())
    .bind(OPERATOR_ACTOR)
    .bind(kind)
    .bind(admins)
    .bind(OPERATOR_ALERT_COLLAPSE_MINUTES)
    .execute(&mut *transaction)
    .await?
    .rows_affected();
    transaction.commit().await?;
    Ok(inserted)
}

pub(crate) async fn list_operator_notifications(
    db: &PgPool,
    user_id: &str,
    limit: i64,
    unread_only: bool,
) -> Result<Vec<NotificationItem>, ApiError> {
    // An alert only says "the queue has work". Once that queue is empty, the
    // alert is stale even though its row stays until the 30 day prune.
    let rows =
        sqlx::query_as::<_, (String, String, DateTime<Utc>, Option<DateTime<Utc>>)>(&format!(
            "SELECT n.id, n.kind, n.created_at, n.read_at
             FROM notifications n CROSS JOIN (SELECT $1::text AS user_id) admin
             WHERE n.user_id = $1 AND n.spot_id IS NULL AND n.dismissed_at IS NULL
               AND (NOT $2 OR n.read_at IS NULL)
               AND ((n.kind = $4 AND EXISTS ({PENDING_REPORT_FROM_OTHERS}))
                 OR (n.kind = $5 AND EXISTS ({PENDING_FEEDBACK_FROM_OTHERS}))
                 OR (n.kind = $6 AND EXISTS ({PENDING_HELD_FROM_OTHERS})))
             ORDER BY n.created_at DESC LIMIT $3"
        ))
        .bind(user_id)
        .bind(unread_only)
        .bind(limit)
        .bind(OPERATOR_REPORT_KIND)
        .bind(OPERATOR_FEEDBACK_KIND)
        .bind(OPERATOR_HELD_KIND)
        .fetch_all(db)
        .await
        .map_err(ApiError::internal)?;
    Ok(rows
        .into_iter()
        .map(|(id, kind, created_at, read_at)| NotificationItem {
            id,
            kind,
            actor_id: OPERATOR_ACTOR.into(),
            actor_name: "Bespotted".into(),
            actor_avatar: None,
            actor_avatar_small_url: None,
            spot_id: None,
            created_at,
            read_at,
            spot: None,
            reply_preview: None,
            moderation: None,
        })
        .collect())
}
