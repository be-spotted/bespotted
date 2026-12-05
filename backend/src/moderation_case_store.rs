use crate::*;
use sha2::{Digest, Sha256};

pub(crate) const APPROVED_OVERRIDE_DAYS: i64 = 7;

pub(crate) struct ModerationAuditContext<'a> {
    pub(crate) actor_user_id: &'a str,
    pub(crate) subject_type: &'static str,
    pub(crate) subject_id: Option<&'a str>,
}

pub(crate) async fn check_user_text_content(
    state: &AppState,
    context: ModerationAuditContext<'_>,
    text: &str,
    field: Option<ModeratedField>,
) -> Result<(), ApiError> {
    check_published_text(state, context, text, field)
        .await
        .map(|_| ())
}

/// An alert case a published text opened or joined. `opened_at` is set only
/// when this request opened a new model alert, which is the only kind removed
/// again if the post is never stored.
pub(crate) struct AlertCase {
    pub(crate) id: String,
    pub(crate) opened_at: Option<DateTime<Utc>>,
}

/// Like `check_user_text_content`, but returns the id of the alert case a
/// published text opened, so the caller can link it to the stored spot or reply.
pub(crate) async fn check_published_text(
    state: &AppState,
    context: ModerationAuditContext<'_>,
    text: &str,
    field: Option<ModeratedField>,
) -> Result<Option<AlertCase>, ApiError> {
    check_text(state, context, text, field, JudgeMiss::Queue)
        .await
        .map(|checked| checked.alert)
}

/// A text that passed, with the alert case it opened.
pub(crate) struct CheckedText {
    pub(crate) alert: Option<AlertCase>,
    /// The judge is configured but did not answer about this text.
    pub(crate) judge_missed: bool,
}

/// Like `check_published_text`, but a text the judge did not read is reported
/// instead of queued: the caller holds the whole post for the judge.
pub(crate) async fn check_text_for_hold(
    state: &AppState,
    context: ModerationAuditContext<'_>,
    text: &str,
    field: Option<ModeratedField>,
) -> Result<CheckedText, ApiError> {
    check_text(state, context, text, field, JudgeMiss::Report).await
}

#[derive(Clone, Copy, Eq, PartialEq)]
enum JudgeMiss {
    Queue,
    Report,
}

async fn check_text(
    state: &AppState,
    context: ModerationAuditContext<'_>,
    text: &str,
    field: Option<ModeratedField>,
    judge_miss: JudgeMiss,
) -> Result<CheckedText, ApiError> {
    let text = text.trim();
    let passed = |alert| CheckedText {
        alert,
        judge_missed: false,
    };
    if text.is_empty() {
        return Ok(passed(None));
    }
    let content_hash = moderation_content_hash(text);
    if has_approved_override(state, &context, field, &content_hash).await {
        return Ok(passed(None));
    }

    let result = moderate_text(state, text, field).await;
    let judge_missed = matches!(&result, Ok(attention) if attention.judge_missed);
    if judge_missed && judge_miss == JudgeMiss::Queue {
        queue_for_judge(state, &context, field, text, &content_hash).await;
    }
    let source = match &result {
        // Published, but a person should look: possible self-harm.
        Ok(attention) if attention.possible_self_harm => Some("self_harm_alert"),
        Err(ApiError::ModerationBlocked(_) | ApiError::ModerationSelfHarmBlocked(_)) => {
            Some("automatic_block")
        }
        Err(ApiError::ModerationHeld(_)) => Some("held_for_review"),
        Err(ApiError::ModerationCrisisHeld(_)) => Some("crisis_held"),
        // An outage is not a decision about the text: the author retries and
        // the metrics count it, so no case would ever need a person.
        _ => None,
    };
    let self_harm_block = matches!(result, Err(ApiError::ModerationSelfHarmBlocked(_)));
    let mut alert_case_id = None;
    if let Some(source) = source {
        let recorded =
            record_moderation_case(state, &context, field, text, &content_hash, source).await;
        if let Ok((case_id, opened, updated_at)) = &recorded
            && matches!(source, "self_harm_alert" | "model_alert")
        {
            alert_case_id = Some(AlertCase {
                id: case_id.clone(),
                opened_at: (*opened && source == "model_alert").then_some(*updated_at),
            });
        }
        match recorded.map(|(_, alert, _)| alert) {
            // A held post waits for a person, and a possible crisis needs one, so
            // a person has to hear about both, a crisis without waiting. The same
            // text sent again joins its open case and alerts no one twice.
            // A held post waits for a person, so an unread model alert must not
            // swallow its push. A plain block needs no one, but one with a
            // self-harm flag may be a person in trouble.
            Ok(true) if source == "crisis_held" => {
                notify_operators_now(state, OPERATOR_HELD_KIND, context.actor_user_id).await;
            }
            Ok(true)
                if self_harm_block || matches!(source, "self_harm_alert" | "held_for_review") =>
            {
                notify_operators_soon(state, OPERATOR_HELD_KIND, context.actor_user_id).await;
            }
            Ok(true) if source == "model_alert" => {
                notify_operators(state, OPERATOR_HELD_KIND, context.actor_user_id).await;
            }
            Ok(_) => {}
            Err(error) => {
                tracing::error!(
                    error = ?error,
                    subject_type = context.subject_type,
                    source,
                    "Could not record moderation case"
                );
                // Without the case nobody would ever see the post: a held one would
                // wait forever and a possible crisis would publish unseen.
                if matches!(
                    source,
                    "held_for_review" | "crisis_held" | "self_harm_alert" | "model_alert"
                ) {
                    return Err(ApiError::ModerationUnavailable);
                }
            }
        }
    }
    result.map(|_| CheckedText {
        alert: alert_case_id,
        judge_missed,
    })
}

/// Alert cases a text opened before its post was stored. A model alert this
/// request opened would point at nothing if the post is never stored, so it is
/// removed when this is dropped, also when the request is cancelled. A case
/// another request joined since then is kept, and so is a possible self-harm
/// case: the operator already heard about that person.
pub(crate) struct PendingAlertCases {
    db: PgPool,
    cases: Vec<AlertCase>,
}

impl PendingAlertCases {
    pub(crate) fn new(db: &PgPool) -> Self {
        Self {
            db: db.clone(),
            cases: Vec::new(),
        }
    }

    pub(crate) fn add(&mut self, case: Option<AlertCase>) {
        self.cases.extend(case);
    }

    pub(crate) fn ids(&self) -> Vec<String> {
        self.cases.iter().map(|case| case.id.clone()).collect()
    }

    /// The model alerts this request opened, with the time each was opened.
    pub(crate) fn opened(&self) -> (Vec<String>, Vec<DateTime<Utc>>) {
        self.cases
            .iter()
            .filter_map(|case| case.opened_at.map(|at| (case.id.clone(), at)))
            .unzip()
    }

    pub(crate) fn published(mut self) {
        self.cases.clear();
    }
}

/// Removes model alerts of a post that will never be stored. Only a case nobody
/// touched since it was opened goes: the same text sent again joins the case
/// and moves its `updated_at`, and that other post still needs it.
pub(crate) async fn remove_unjoined_model_alerts(
    db: &PgPool,
    ids: &[String],
    opened_at: &[DateTime<Utc>],
) {
    if ids.is_empty() {
        return;
    }
    let result = sqlx::query(
        "DELETE FROM moderation_cases c
         USING UNNEST($1::text[], $2::timestamptz[]) AS mine(id, updated_at)
         WHERE c.id = mine.id AND c.updated_at = mine.updated_at
           AND c.target_id IS NULL AND c.status = 'pending'
           AND c.source = 'model_alert'",
    )
    .bind(ids)
    .bind(opened_at)
    .execute(db)
    .await;
    if let Err(error) = result {
        tracing::warn!(
            ?error,
            "Could not remove alert cases of an unpublished post"
        );
    }
}

impl Drop for PendingAlertCases {
    fn drop(&mut self) {
        let (ids, opened_at) = self.opened();
        self.cases.clear();
        if ids.is_empty() {
            return;
        }
        let Ok(runtime) = tokio::runtime::Handle::try_current() else {
            return;
        };
        let db = self.db.clone();
        runtime.spawn(async move {
            remove_unjoined_model_alerts(&db, &ids, &opened_at).await;
        });
    }
}

/// Links the alert cases a published text opened to the stored spot or reply,
/// inside the transaction that stores it. A repeat of the same text joins the
/// first open case, which keeps pointing at the first post.
pub(crate) async fn link_alert_cases(
    transaction: &mut sqlx::Transaction<'_, Postgres>,
    case_ids: &[String],
    target_id: &str,
) -> Result<(), ApiError> {
    if case_ids.is_empty() {
        return Ok(());
    }
    sqlx::query(
        "UPDATE moderation_cases
         SET target_id = $2, updated_at = NOW()
         WHERE id = ANY($1) AND target_id IS NULL
           AND subject_type IN ('spot', 'reply')
           AND status IN ('pending', 'reviewing')",
    )
    .bind(case_ids)
    .bind(target_id)
    .execute(&mut **transaction)
    .await
    .map_err(ApiError::internal)?;
    Ok(())
}

pub(crate) fn moderation_content_hash(text: &str) -> String {
    let normalized = text.split_whitespace().collect::<Vec<_>>().join(" ");
    hex::encode(Sha256::digest(normalized.as_bytes()))
}

pub(crate) async fn has_approved_override(
    state: &AppState,
    context: &ModerationAuditContext<'_>,
    field: Option<ModeratedField>,
    content_hash: &str,
) -> bool {
    if matches!(field, Some(ModeratedField::Media)) {
        return false;
    }
    let field = field.map(moderated_field_label);
    sqlx::query_scalar::<_, bool>(
        "SELECT EXISTS(
            SELECT 1 FROM moderation_cases
            WHERE actor_user_id = $1
              AND subject_type = $2
              AND COALESCE(subject_id, '') = COALESCE($3, '')
              AND COALESCE(field, '') = COALESCE($4, '')
              AND content_hash = $5
              AND status = 'approved'
              AND reviewed_at >= NOW() - make_interval(days => $6::int)
        )",
    )
    .bind(context.actor_user_id)
    .bind(context.subject_type)
    .bind(context.subject_id)
    .bind(field)
    .bind(content_hash)
    .bind(APPROVED_OVERRIDE_DAYS)
    .fetch_one(&state.db)
    .await
    .unwrap_or(false)
}

pub(crate) async fn record_moderation_case(
    state: &AppState,
    context: &ModerationAuditContext<'_>,
    field: Option<ModeratedField>,
    content: &str,
    content_hash: &str,
    source: &str,
) -> Result<(String, bool, DateTime<Utc>), ApiError> {
    let content = mask_national_ids(content)
        .chars()
        .take(2000)
        .collect::<String>();
    // A case already open as a published alert becomes the stronger hold or
    // block when the same text is stopped later, and that change alerts again.
    sqlx::query_as::<_, (String, bool, DateTime<Utc>)>(
        "WITH previous AS (
            SELECT source FROM moderation_cases
            WHERE actor_user_id = $2
              AND subject_type = $3
              AND COALESCE(subject_id, '') = COALESCE($4, '')
              AND COALESCE(field, '') = COALESCE($5, '')
              AND content_hash = $7
              AND status IN ('pending', 'reviewing')
         )
         INSERT INTO moderation_cases
            (id, actor_user_id, subject_type, subject_id, field, content,
             content_hash, source, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW(), NOW())
         ON CONFLICT (
            actor_user_id,
            subject_type,
            (COALESCE(subject_id, '')),
            (COALESCE(field, '')),
            content_hash
         ) WHERE status IN ('pending', 'reviewing')
         DO UPDATE SET
            updated_at = NOW(),
            source = CASE
                WHEN moderation_cases.source IN ('model_alert', 'self_harm_alert')
                 AND EXCLUDED.source IN ('held_for_review', 'crisis_held', 'automatic_block')
                THEN EXCLUDED.source
                ELSE moderation_cases.source
            END
         RETURNING id, xmax = 0
            OR moderation_cases.source IS DISTINCT FROM (SELECT source FROM previous),
            updated_at",
    )
    .bind(Uuid::new_v4().to_string())
    .bind(context.actor_user_id)
    .bind(context.subject_type)
    .bind(context.subject_id)
    .bind(field.map(moderated_field_label))
    .bind(content)
    .bind(content_hash)
    .bind(source)
    .fetch_one(&state.db)
    .await
    .map_err(ApiError::internal)
}

pub(crate) const fn moderated_field_label(field: ModeratedField) -> &'static str {
    match field {
        ModeratedField::Caption => "caption",
        ModeratedField::Topics => "topics",
        ModeratedField::MeetupAt => "meetup_at",
        ModeratedField::Profile => "profile",
        ModeratedField::Media => "media",
    }
}
