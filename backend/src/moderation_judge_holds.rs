use crate::routes::event_start::EVENT_VISIBLE_AFTER_START_HOURS;
use crate::routes::scheduled_spots::ScheduledLeftovers;
use crate::*;

/// How long an anonymous post may wait for the judge before an operator is
/// asked to decide it by hand.
pub(crate) const HELD_ALERT_AFTER_SECONDS: i64 = 2 * 60 * 60;
const HOLD_INTERVAL: StdDuration = StdDuration::from_secs(60);
const HOLD_BATCH: i64 = 50;
const MAX_FAILED_IN_A_ROW: usize = 3;
const SYSTEM_REVIEWER: &str = "system";
const JUDGE_CLEARED_NOTE: &str =
    "Sędzia moderacji nie znalazł problemu, wpis opublikowany automatycznie.";

#[derive(FromRow)]
struct HeldSpot {
    id: String,
    author_id: String,
    caption: String,
    topics: String,
    meetup_at: Option<String>,
    review_case_id: Option<String>,
}

impl HeldSpot {
    fn texts(&self) -> [(ModeratedField, Option<&str>); 3] {
        [
            (ModeratedField::Caption, Some(self.caption.as_str())),
            (ModeratedField::Topics, Some(self.topics.as_str())),
            (ModeratedField::MeetupAt, self.meetup_at.as_deref()),
        ]
    }

    fn context(&self) -> ModerationAuditContext<'_> {
        ModerationAuditContext {
            actor_user_id: &self.author_id,
            subject_type: "spot",
            subject_id: Some(&self.id),
        }
    }
}

/// Runs even without a judge: a hold made while one was configured still
/// needs an operator, and a dead hold still has to go.
pub(crate) fn spawn_held_spot_worker(state: AppState) {
    tokio::spawn(async move {
        let mut interval = tokio::time::interval(HOLD_INTERVAL);
        loop {
            interval.tick().await;
            if let Err(error) = run_held_spot_round(&state, HELD_ALERT_AFTER_SECONDS).await {
                tracing::error!(?error, "Held spot worker failed");
            }
        }
    });
}

pub(crate) async fn run_held_spot_round(
    state: &AppState,
    alert_after_seconds: i64,
) -> Result<usize, ApiError> {
    drop_dead_holds(&state.db).await?;
    let judged = judge_held_spots(state).await?;
    escalate_overdue_holds(state, alert_after_seconds).await?;
    Ok(judged)
}

/// Held posts that can never go live: the author is restricted, or the post's
/// lifetime ended while it waited. A deleted account takes its rows with it.
async fn drop_dead_holds(db: &PgPool) -> Result<(), ApiError> {
    let dropped = sqlx::query_as::<_, ScheduledLeftovers>(
        "DELETE FROM scheduled_spots
         WHERE hold_state IN ('awaiting_judge', 'awaiting_person')
           AND (bespotted_account_is_restricted(author_id)
             OR CASE WHEN meetup_starts_at IS NULL
                     THEN publish_at + make_interval(hours => ttl_hours::int)
                     ELSE LEAST(meetup_starts_at + make_interval(hours => $1::int),
                                publish_at + make_interval(days => $2::int))
                END <= NOW())
         RETURNING image_url, media_url, extra_pictures, opened_alert_case_ids,
                   opened_alert_cases_at",
    )
    .bind(EVENT_VISIBLE_AFTER_START_HOURS)
    .bind(MAX_SPOT_TTL_DAYS)
    .fetch_all(db)
    .await
    .map_err(ApiError::internal)?;
    if !dropped.is_empty() {
        tracing::info!(
            dropped = dropped.len(),
            "Dropped held spots that can no longer go live"
        );
    }
    for leftovers in dropped {
        leftovers.discard(db).await;
    }
    Ok(())
}

/// Asks the judge about held posts, oldest first, one text at a time, until
/// none is left or the judge stops answering.
pub(crate) async fn judge_held_spots(state: &AppState) -> Result<usize, ApiError> {
    let Some(judge) = state.moderation_judge.as_ref() else {
        return Ok(0);
    };
    let mut judged = 0;
    let mut failed_in_a_row = 0;
    let mut skipped: Vec<String> = Vec::new();
    loop {
        let held = sqlx::query_as::<_, HeldSpot>(
            "SELECT id, author_id, caption, topics, meetup_at, review_case_id
             FROM scheduled_spots
             WHERE hold_state = 'awaiting_judge' AND id <> ALL($1)
             ORDER BY held_since ASC, id ASC
             LIMIT $2",
        )
        .bind(&skipped)
        .bind(HOLD_BATCH)
        .fetch_all(&state.db)
        .await
        .map_err(ApiError::internal)?;
        if held.is_empty() {
            return Ok(judged);
        }
        for spot in held {
            match judge_spot(state, judge, &spot).await {
                Ok(verdict) => {
                    apply_verdict(state, &spot, verdict).await?;
                    judged += 1;
                    failed_in_a_row = 0;
                }
                Err(outcome) => {
                    failed_in_a_row += 1;
                    let away = matches!(
                        outcome,
                        JudgeOutcome::Unreachable
                            | JudgeOutcome::Timeout
                            | JudgeOutcome::NetworkError
                            | JudgeOutcome::Busy
                    );
                    if away || failed_in_a_row >= MAX_FAILED_IN_A_ROW {
                        return Ok(judged);
                    }
                    skipped.push(spot.id);
                }
            }
        }
    }
}

/// The strongest verdict over the post's texts, with the text it was about.
struct Verdict<'a> {
    category: JudgeCategory,
    field: ModeratedField,
    text: &'a str,
}

const fn severity(category: JudgeCategory) -> u8 {
    match category {
        _ if category.holds() => 3,
        JudgeCategory::SelfHarmAcute => 2,
        JudgeCategory::SelfHarm => 1,
        _ => 0,
    }
}

async fn judge_spot<'a>(
    state: &AppState,
    judge: &ModerationJudge,
    spot: &'a HeldSpot,
) -> Result<Option<Verdict<'a>>, JudgeOutcome> {
    let mut verdict: Option<Verdict<'a>> = None;
    for (field, text) in spot.texts() {
        let Some(text) = text.map(str::trim).filter(|text| !text.is_empty()) else {
            continue;
        };
        let started = Instant::now();
        let category = judge.classify_patiently(strip_evasion(text).trim()).await?;
        state.moderation_metrics.observe_judge(
            JudgeOutcome::Category(category),
            Some(started.elapsed().as_secs_f64()),
        );
        if severity(category) > verdict.as_ref().map_or(0, |v| severity(v.category)) {
            verdict = Some(Verdict {
                category,
                field,
                text,
            });
        }
        if category.holds() {
            break;
        }
    }
    Ok(verdict)
}

async fn apply_verdict(
    state: &AppState,
    spot: &HeldSpot,
    verdict: Option<Verdict<'_>>,
) -> Result<(), ApiError> {
    let Some(verdict) = verdict else {
        return release_after_judge(state, spot).await;
    };
    let hash = moderation_content_hash(verdict.text);
    if verdict.category.holds() {
        let (case_id, alert) = match &spot.review_case_id {
            Some(case_id) => (case_id.clone(), false),
            None => {
                let (case_id, alert, _) = record_moderation_case(
                    state,
                    &spot.context(),
                    Some(verdict.field),
                    verdict.text,
                    &hash,
                    "held_for_review",
                )
                .await?;
                (case_id, alert)
            }
        };
        let mut transaction = state.db.begin().await.map_err(ApiError::internal)?;
        link_alert_cases(&mut transaction, std::slice::from_ref(&case_id), &spot.id).await?;
        sqlx::query(
            "UPDATE scheduled_spots SET hold_state = 'awaiting_person', review_case_id = $2
             WHERE id = $1 AND hold_state = 'awaiting_judge'",
        )
        .bind(&spot.id)
        .bind(&case_id)
        .execute(&mut *transaction)
        .await
        .map_err(ApiError::internal)?;
        transaction.commit().await.map_err(ApiError::internal)?;
        tracing::info!(
            category = verdict.category.label(),
            "Moderation judge held an anonymous spot that waited for it"
        );
        if alert {
            notify_operators_soon(state, OPERATOR_HELD_KIND, &spot.author_id).await;
        }
        return Ok(());
    }
    // Self-harm publishes so people can answer, and a person is alerted.
    let (case_id, alert, _) = record_moderation_case(
        state,
        &spot.context(),
        Some(verdict.field),
        verdict.text,
        &hash,
        "self_harm_alert",
    )
    .await?;
    sqlx::query(
        "UPDATE scheduled_spots SET alert_case_ids = array_append(alert_case_ids, $2)
         WHERE id = $1 AND NOT ($2 = ANY(alert_case_ids))",
    )
    .bind(&spot.id)
    .bind(&case_id)
    .execute(&state.db)
    .await
    .map_err(ApiError::internal)?;
    // The crisis words may have opened this case as a quieter alert while
    // the judge was away: an acute answer still reaches a person at once.
    // After the release: a release that fails is tried again next round, and
    // must not push again each time.
    release_after_judge(state, spot).await?;
    match verdict.category {
        JudgeCategory::SelfHarmAcute => {
            notify_operators_now(state, OPERATOR_HELD_KIND, &spot.author_id).await;
        }
        _ if alert => notify_operators_soon(state, OPERATOR_HELD_KIND, &spot.author_id).await,
        _ => {}
    }
    Ok(())
}

/// Lets the publisher take a post the judge cleared. An operator asked about it
/// meanwhile is answered by the judge, unless they are already reviewing it.
async fn release_after_judge(state: &AppState, spot: &HeldSpot) -> Result<(), ApiError> {
    let mut transaction = state.db.begin().await.map_err(ApiError::internal)?;
    let reviewing = match &spot.review_case_id {
        Some(case_id) => {
            let status: Option<String> =
                sqlx::query_scalar("SELECT status FROM moderation_cases WHERE id = $1 FOR UPDATE")
                    .bind(case_id)
                    .fetch_optional(&mut *transaction)
                    .await
                    .map_err(ApiError::internal)?;
            if status.as_deref() == Some("pending") {
                sqlx::query(
                    "UPDATE moderation_cases
                     SET status = 'approved', reviewer_user_id = $2, reviewer_note = $3,
                         reviewed_at = NOW(), updated_at = NOW()
                     WHERE id = $1",
                )
                .bind(case_id)
                .bind(SYSTEM_REVIEWER)
                .bind(JUDGE_CLEARED_NOTE)
                .execute(&mut *transaction)
                .await
                .map_err(ApiError::internal)?;
            }
            status.as_deref() == Some("reviewing")
        }
        None => false,
    };
    sqlx::query(
        "UPDATE scheduled_spots SET hold_state = $2
         WHERE id = $1 AND hold_state = 'awaiting_judge'",
    )
    .bind(&spot.id)
    .bind(if reviewing {
        "awaiting_person"
    } else {
        "released"
    })
    .execute(&mut *transaction)
    .await
    .map_err(ApiError::internal)?;
    transaction.commit().await.map_err(ApiError::internal)
}

/// Opens a held-for-review case for each post that waited for the judge past
/// the threshold, so it shows in the operator inbox, and alerts the operators.
pub(crate) async fn escalate_overdue_holds(
    state: &AppState,
    alert_after_seconds: i64,
) -> Result<usize, ApiError> {
    let overdue = sqlx::query_as::<_, HeldSpot>(
        "SELECT id, author_id, caption, topics, meetup_at, review_case_id
         FROM scheduled_spots
         WHERE hold_state = 'awaiting_judge' AND review_case_id IS NULL
           AND GREATEST(held_since, publish_at)
               <= NOW() - make_interval(secs => $1::double precision)
         ORDER BY held_since ASC, id ASC
         LIMIT $2",
    )
    .bind(alert_after_seconds as f64)
    .bind(HOLD_BATCH)
    .fetch_all(&state.db)
    .await
    .map_err(ApiError::internal)?;
    let mut alerted_for = None;
    for spot in &overdue {
        let hash = moderation_content_hash(&spot.caption);
        let (case_id, alert, _) = record_moderation_case(
            state,
            &spot.context(),
            Some(ModeratedField::Caption),
            &spot.caption,
            &hash,
            "held_for_review",
        )
        .await?;
        let mut transaction = state.db.begin().await.map_err(ApiError::internal)?;
        link_alert_cases(&mut transaction, std::slice::from_ref(&case_id), &spot.id).await?;
        sqlx::query(
            "UPDATE scheduled_spots SET review_case_id = $2
             WHERE id = $1 AND review_case_id IS NULL",
        )
        .bind(&spot.id)
        .bind(&case_id)
        .execute(&mut *transaction)
        .await
        .map_err(ApiError::internal)?;
        transaction.commit().await.map_err(ApiError::internal)?;
        if alert {
            alerted_for = Some(spot.author_id.as_str());
        }
    }
    // One collapsing alert for the whole batch: a PC off overnight must not
    // ring the operator's phone once per post.
    if let Some(author_id) = alerted_for {
        tracing::warn!(
            overdue = overdue.len(),
            "Anonymous spots waited for the moderation judge past the alert threshold"
        );
        notify_operators(state, OPERATOR_HELD_KIND, author_id).await;
    }
    Ok(overdue.len())
}

/// An operator approved the case a held post waits in: the publisher takes it.
pub(crate) async fn release_held_spot_for_case(
    transaction: &mut sqlx::Transaction<'_, Postgres>,
    case_id: &str,
) -> Result<bool, ApiError> {
    let released = sqlx::query(
        "UPDATE scheduled_spots SET hold_state = 'released'
         WHERE review_case_id = $1 AND hold_state IN ('awaiting_judge', 'awaiting_person')",
    )
    .bind(case_id)
    .execute(&mut **transaction)
    .await
    .map_err(ApiError::internal)?
    .rows_affected();
    Ok(released > 0)
}

/// An operator confirmed the case a held post waits in: it is never published.
/// The files go after the commit.
pub(crate) async fn drop_held_spot_for_case(
    transaction: &mut sqlx::Transaction<'_, Postgres>,
    case_id: &str,
) -> Result<Vec<ScheduledLeftovers>, ApiError> {
    sqlx::query_as::<_, ScheduledLeftovers>(
        "DELETE FROM scheduled_spots
         WHERE review_case_id = $1 AND hold_state IN ('awaiting_judge', 'awaiting_person')
         RETURNING image_url, media_url, extra_pictures, opened_alert_case_ids,
                   opened_alert_cases_at",
    )
    .bind(case_id)
    .fetch_all(&mut **transaction)
    .await
    .map_err(ApiError::internal)
}
