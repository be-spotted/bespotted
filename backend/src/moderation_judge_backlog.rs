use crate::*;

// A post the judge missed is public until this worker asks about it, so it
// looks often. Until 2026-11-19 it looked once a minute and only at texts ten
// minutes old, which left every missed post public for at least that long.
const BACKLOG_INTERVAL: StdDuration = StdDuration::from_secs(15);
const BACKLOG_BATCH: i64 = 50;
// A row is written before its post is stored, and storing can wait on media.
// A younger row whose post is not there yet waits; an older one is orphaned.
pub(crate) const BACKLOG_GRACE_SECONDS: i64 = 600;
// A text the judge keeps failing on must not be asked about forever.
const BACKLOG_MAX_AGE_DAYS: i32 = 14;
const MAX_FAILED_IN_A_ROW: usize = 3;

#[derive(Debug, FromRow)]
struct BacklogRow {
    id: String,
    actor_user_id: String,
    subject_type: String,
    subject_id: Option<String>,
    field: Option<String>,
    content: String,
    content_hash: String,
    queued_at: DateTime<Utc>,
    /// Queued within the grace: its post may not be stored yet.
    young: bool,
}

#[derive(Debug, Eq, PartialEq)]
enum Recheck {
    Done,
    /// The text belongs to a scheduled post that is not published yet.
    Waiting,
    Failed(JudgeOutcome),
}

#[derive(Clone, Copy)]
enum Urgency {
    Now,
    Soon,
}

/// Remembers a published text the judge did not see. Best effort: a failure
/// here must not stop the post, which the other checks already passed.
pub(crate) async fn queue_for_judge(
    state: &AppState,
    context: &ModerationAuditContext<'_>,
    field: Option<ModeratedField>,
    text: &str,
    content_hash: &str,
) {
    if !matches!(context.subject_type, "spot" | "reply")
        || matches!(field, Some(ModeratedField::Profile | ModeratedField::Media))
    {
        return;
    }
    let result = sqlx::query(
        "INSERT INTO moderation_judge_backlog
            (id, actor_user_id, subject_type, subject_id, field, content, content_hash)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT DO NOTHING",
    )
    .bind(Uuid::new_v4().to_string())
    .bind(context.actor_user_id)
    .bind(context.subject_type)
    .bind(context.subject_id)
    .bind(field.map(moderated_field_label))
    .bind(text)
    .bind(content_hash)
    .execute(&state.db)
    .await;
    if let Err(error) = result {
        tracing::error!(?error, "Could not queue a text for the moderation judge");
    }
}

pub(crate) fn spawn_judge_backlog_worker(state: AppState) {
    spawn_held_spot_worker(state.clone());
    if state.moderation_judge.is_none() {
        return;
    }
    tokio::spawn(async move {
        let mut interval = tokio::time::interval(BACKLOG_INTERVAL);
        loop {
            interval.tick().await;
            if let Err(error) = drain_judge_backlog(&state, BACKLOG_GRACE_SECONDS).await {
                tracing::error!(?error, "Moderation judge backlog worker failed");
            }
        }
    });
}

/// Asks the judge about queued texts, oldest first, until the queue is empty or
/// the judge stops answering. One text at a time, so a person publishing now
/// waits behind at most one of these.
pub(crate) async fn drain_judge_backlog(
    state: &AppState,
    grace_seconds: i64,
) -> Result<usize, ApiError> {
    let Some(judge) = state.moderation_judge.as_ref() else {
        return Ok(0);
    };
    drop_expired(&state.db).await?;
    let mut checked = 0;
    let mut failed_in_a_row = 0;
    let mut waiting: Vec<String> = Vec::new();
    loop {
        let rows = sqlx::query_as::<_, BacklogRow>(
            "SELECT id, actor_user_id, subject_type, subject_id, field, content, content_hash,
                    queued_at, queued_at > NOW() - make_interval(secs => $1::double precision) AS young
             FROM moderation_judge_backlog
             WHERE id <> ALL($2)
             ORDER BY queued_at ASC, id ASC
             LIMIT $3",
        )
        .bind(grace_seconds)
        .bind(&waiting)
        .bind(BACKLOG_BATCH)
        .fetch_all(&state.db)
        .await
        .map_err(ApiError::internal)?;
        if rows.is_empty() {
            break;
        }
        for row in rows {
            match recheck(state, judge, &row).await? {
                Recheck::Done => {
                    checked += 1;
                    failed_in_a_row = 0;
                }
                Recheck::Waiting => waiting.push(row.id),
                // A PC that is off ends the round. A bad answer may belong to
                // this one text, so the next texts still get their turn.
                Recheck::Failed(outcome) => {
                    failed_in_a_row += 1;
                    let away = matches!(
                        outcome,
                        JudgeOutcome::Unreachable
                            | JudgeOutcome::Timeout
                            | JudgeOutcome::NetworkError
                            | JudgeOutcome::Busy
                    );
                    if away || failed_in_a_row >= MAX_FAILED_IN_A_ROW {
                        tracing::debug!(
                            outcome = outcome.label(),
                            "Moderation judge is not answering, backlog waits"
                        );
                        return Ok(checked);
                    }
                    waiting.push(row.id);
                }
            }
        }
    }
    if checked > 0 {
        tracing::info!(checked, "Moderation judge caught up on the backlog");
    }
    Ok(checked)
}

async fn recheck(
    state: &AppState,
    judge: &ModerationJudge,
    row: &BacklogRow,
) -> Result<Recheck, ApiError> {
    // An older post with the same text must not stand in for a new one that
    // is still being stored: its verdict would be applied and the row dropped,
    // and the new post would then go public unjudged.
    if row.young && is_new_spot(row) && !new_spot_is_stored(&state.db, row).await? {
        return Ok(Recheck::Waiting);
    }
    let targets = live_targets(&state.db, row).await?;
    let Some(target_id) = targets.first() else {
        if row.young || awaits_scheduled_publish(&state.db, row).await? {
            return Ok(Recheck::Waiting);
        }
        // Never stored, edited, deleted or hidden since: nothing left to judge.
        remove(&state.db, &row.id).await?;
        return Ok(Recheck::Done);
    };
    let text = strip_evasion(&row.content);
    let started = Instant::now();
    let category = match judge.classify_patiently(text.trim()).await {
        Ok(category) => category,
        Err(outcome) => return Ok(Recheck::Failed(outcome)),
    };
    state.moderation_metrics.observe_judge(
        JudgeOutcome::Category(category),
        Some(started.elapsed().as_secs_f64()),
    );
    let Some((source, urgency)) = alert_for(category) else {
        remove(&state.db, &row.id).await?;
        return Ok(Recheck::Done);
    };
    let context = ModerationAuditContext {
        actor_user_id: &row.actor_user_id,
        subject_type: subject_type(row),
        subject_id: row.subject_id.as_deref(),
    };
    let field = row.field.as_deref().and_then(parse_field);
    // A person approved this very text since it was queued.
    if category.holds() && has_approved_override(state, &context, field, &row.content_hash).await {
        remove(&state.db, &row.id).await?;
        return Ok(Recheck::Done);
    }
    let (case_id, alert, _) = record_moderation_case(
        state,
        &context,
        field,
        &row.content,
        &row.content_hash,
        source,
    )
    .await?;
    let mut transaction = state.db.begin().await.map_err(ApiError::internal)?;
    link_alert_cases(&mut transaction, std::slice::from_ref(&case_id), target_id).await?;
    if category.holds() {
        let subject = context.subject_type;
        hide_judged_targets(&mut transaction, &case_id, subject, &targets, category).await?;
    }
    sqlx::query("DELETE FROM moderation_judge_backlog WHERE id = $1")
        .bind(&row.id)
        .execute(&mut *transaction)
        .await
        .map_err(ApiError::internal)?;
    transaction.commit().await.map_err(ApiError::internal)?;
    if category.holds() {
        clear_all_response_caches(state).await;
    }
    tracing::info!(
        category = category.label(),
        subject_type = %row.subject_type,
        "Moderation judge flagged a text it missed at publication"
    );
    // The crisis words may have opened this case as a quieter alert while
    // the judge was away: an acute answer still reaches a person at once.
    if alert || matches!(urgency, Urgency::Now) {
        let author = row.actor_user_id.as_str();
        match urgency {
            Urgency::Now => notify_operators_now(state, OPERATOR_HELD_KIND, author).await,
            Urgency::Soon => notify_operators_soon(state, OPERATOR_HELD_KIND, author).await,
        }
    }
    Ok(Recheck::Done)
}

/// A self-harm post stays public so people can answer, and alerts a person.
/// What would have waited for a person at publication is hidden until one
/// decides, like a held post.
const fn alert_for(category: JudgeCategory) -> Option<(&'static str, Urgency)> {
    match category {
        JudgeCategory::SelfHarmAcute => Some(("self_harm_alert", Urgency::Now)),
        JudgeCategory::SelfHarm => Some(("self_harm_alert", Urgency::Soon)),
        _ if category.holds() => Some(("held_for_review", Urgency::Soon)),
        _ => None,
    }
}

fn subject_type(row: &BacklogRow) -> &'static str {
    if row.subject_type == "reply" {
        "reply"
    } else {
        "spot"
    }
}

fn parse_field(label: &str) -> Option<ModeratedField> {
    match label {
        "caption" => Some(ModeratedField::Caption),
        "topics" => Some(ModeratedField::Topics),
        "meetup_at" => Some(ModeratedField::MeetupAt),
        _ => None,
    }
}

fn spot_column(row: &BacklogRow) -> &'static str {
    match row.field.as_deref() {
        Some("topics") => "topics",
        Some("meetup_at") => "meetup_at",
        _ => "caption",
    }
}

/// A new post's row has no subject; an edit names the post it changed.
fn is_new_spot(row: &BacklogRow) -> bool {
    row.subject_type == "spot" && row.subject_id.is_none()
}

/// Whether the post this row was queued for is in the table: one by this
/// author with this text, stored since the row was queued. Storing a new post
/// can wait on its media for minutes; replies and edits are stored at once.
async fn new_spot_is_stored(db: &PgPool, row: &BacklogRow) -> Result<bool, ApiError> {
    sqlx::query_scalar(&format!(
        "SELECT EXISTS (SELECT 1 FROM spots
             WHERE author_id = $1 AND {} = $2 AND created_at >= $3 - INTERVAL '5 seconds')",
        spot_column(row)
    ))
    .bind(&row.actor_user_id)
    .bind(&row.content)
    .bind(row.queued_at)
    .fetch_one(db)
    .await
    .map_err(ApiError::internal)
}

/// Visible posts by this author that still carry exactly the queued text.
async fn live_targets(db: &PgPool, row: &BacklogRow) -> Result<Vec<String>, ApiError> {
    let query = if row.subject_type == "reply" {
        "SELECT id FROM replies
         WHERE author_id = $1 AND body = $2 AND moderation_hidden_at IS NULL
         ORDER BY created_at ASC, id ASC"
            .to_owned()
    } else {
        format!(
            "SELECT id FROM spots
             WHERE author_id = $1 AND {} = $2 AND moderation_hidden_at IS NULL
             ORDER BY created_at ASC, id ASC",
            spot_column(row)
        )
    };
    sqlx::query_scalar(&query)
        .bind(&row.actor_user_id)
        .bind(&row.content)
        .fetch_all(db)
        .await
        .map_err(ApiError::internal)
}

async fn awaits_scheduled_publish(db: &PgPool, row: &BacklogRow) -> Result<bool, ApiError> {
    if row.subject_type != "spot" {
        return Ok(false);
    }
    sqlx::query_scalar(&format!(
        "SELECT EXISTS(SELECT 1 FROM scheduled_spots WHERE author_id = $1 AND {} = $2)",
        spot_column(row)
    ))
    .bind(&row.actor_user_id)
    .bind(&row.content)
    .fetch_one(db)
    .await
    .map_err(ApiError::internal)
}

async fn drop_expired(db: &PgPool) -> Result<(), ApiError> {
    let dropped = sqlx::query(
        "DELETE FROM moderation_judge_backlog
         WHERE queued_at < NOW() - make_interval(days => $1)",
    )
    .bind(BACKLOG_MAX_AGE_DAYS)
    .execute(db)
    .await
    .map_err(ApiError::internal)?
    .rows_affected();
    if dropped > 0 {
        tracing::warn!(dropped, "Dropped texts the moderation judge never got to");
    }
    Ok(())
}

async fn remove(db: &PgPool, id: &str) -> Result<(), ApiError> {
    sqlx::query("DELETE FROM moderation_judge_backlog WHERE id = $1")
        .bind(id)
        .execute(db)
        .await
        .map_err(ApiError::internal)?;
    Ok(())
}
