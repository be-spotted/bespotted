use super::eval_cases::case_texts;
use super::{EvalStatus, list_watch_cases};
use crate::*;

const KEPT_RUNS: i64 = 40;
// The runner writes progress every few seconds; a run silent for this long
// belongs to a process that stopped.
const STALE_RUN_SECONDS: i64 = 90;

/// One case of a stored run. The text is not stored: it is looked up again
/// when the run is read.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct CaseResult {
    pub(crate) id: String,
    pub(crate) source: String,
    pub(crate) category: String,
    pub(crate) expect: String,
    pub(crate) decision: super::Decision,
    pub(crate) decided_by: String,
    pub(crate) judge: Option<String>,
    pub(crate) status: EvalStatus,
    /// For a draft run: the same case with the active notes.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) baseline: Option<Box<CaseResult>>,
}

#[derive(Debug, FromRow)]
struct RunRow {
    id: String,
    status: String,
    started_by: String,
    started_at: DateTime<Utc>,
    finished_at: Option<DateTime<Utc>>,
    notes_id: Option<i64>,
    draft_notes_id: Option<i64>,
    versions: Value,
    total: i32,
    done: i32,
    summary: Option<Value>,
    results: Option<sqlx::types::Json<Vec<CaseResult>>>,
    error: Option<String>,
}

const SUMMARY_COLUMNS: &str = "id, status, started_by, started_at, finished_at, notes_id, draft_notes_id, versions, total, done, summary, NULL::jsonb AS results, error";

impl RunRow {
    fn summary_view(&self) -> Value {
        serde_json::json!({
            "id": self.id,
            "status": self.status,
            "startedBy": self.started_by,
            "startedAt": self.started_at,
            "finishedAt": self.finished_at,
            "notesId": self.notes_id,
            "draftNotesId": self.draft_notes_id,
            "versions": self.versions,
            "total": self.total,
            "done": self.done,
            "summary": self.summary,
            "error": self.error,
        })
    }
}

pub(crate) async fn interrupt_stale_runs(db: &PgPool) {
    let result = sqlx::query(
        "UPDATE moderation_eval_runs
         SET status = 'interrupted', finished_at = NOW()
         WHERE status = 'running' AND heartbeat_at < NOW() - make_interval(secs => $1)",
    )
    .bind(STALE_RUN_SECONDS as f64)
    .execute(db)
    .await;
    if let Err(error) = result {
        tracing::warn!(?error, "Could not close stale moderation eval runs");
    }
}

pub(crate) struct NewRun<'a> {
    pub(crate) id: &'a str,
    pub(crate) actor: &'a str,
    pub(crate) notes_id: Option<i64>,
    pub(crate) draft_notes_id: Option<i64>,
    pub(crate) versions: Value,
    pub(crate) total: usize,
}

/// Starts a run, or refuses while another one runs: one at a time.
pub(crate) async fn insert_run(db: &PgPool, run: NewRun<'_>) -> Result<(), ApiError> {
    interrupt_stale_runs(db).await;
    let inserted = sqlx::query(
        "INSERT INTO moderation_eval_runs
            (id, status, started_by, notes_id, draft_notes_id, versions, total)
         VALUES ($1, 'running', $2, $3, $4, $5, $6)
         ON CONFLICT DO NOTHING",
    )
    .bind(run.id)
    .bind(run.actor)
    .bind(run.notes_id)
    .bind(run.draft_notes_id)
    .bind(&run.versions)
    .bind(i32::try_from(run.total).unwrap_or(i32::MAX))
    .execute(db)
    .await
    .map_err(ApiError::internal)?;
    if inserted.rows_affected() == 0 {
        return Err(ApiError::Conflict(
            "Ewaluacja już trwa. Poczekaj na jej koniec albo ją przerwij.".into(),
        ));
    }
    sqlx::query(
        "DELETE FROM moderation_eval_runs
         WHERE status <> 'running' AND id NOT IN (
            SELECT id FROM moderation_eval_runs ORDER BY started_at DESC LIMIT $1
         )
         AND id NOT IN (SELECT eval_run_id FROM moderation_judge_notes WHERE eval_run_id IS NOT NULL)",
    )
    .bind(KEPT_RUNS)
    .execute(db)
    .await
    .map_err(ApiError::internal)?;
    Ok(())
}

/// Records progress; says whether the operator asked to stop.
pub(crate) async fn heartbeat(db: &PgPool, id: &str, done: usize) -> Result<bool, ApiError> {
    sqlx::query_scalar(
        "UPDATE moderation_eval_runs SET done = $2, heartbeat_at = NOW()
         WHERE id = $1 RETURNING cancel_requested",
    )
    .bind(id)
    .bind(i32::try_from(done).unwrap_or(i32::MAX))
    .fetch_optional(db)
    .await
    .map_err(ApiError::internal)
    .map(|cancel| cancel.unwrap_or(true))
}

pub(crate) async fn finish_run(
    db: &PgPool,
    id: &str,
    status: &str,
    summary: Option<Value>,
    results: Option<&[CaseResult]>,
    error: Option<&str>,
) -> Result<(), ApiError> {
    sqlx::query(
        "UPDATE moderation_eval_runs
         SET status = $2, summary = $3, results = $4, error = $5,
             finished_at = NOW(), heartbeat_at = NOW()
         WHERE id = $1",
    )
    .bind(id)
    .bind(status)
    .bind(summary)
    .bind(results.map(sqlx::types::Json))
    .bind(error)
    .execute(db)
    .await
    .map_err(ApiError::internal)?;
    Ok(())
}

pub(crate) async fn request_cancel(db: &PgPool, id: &str) -> Result<bool, ApiError> {
    let updated = sqlx::query(
        "UPDATE moderation_eval_runs SET cancel_requested = TRUE
         WHERE id = $1 AND status = 'running'",
    )
    .bind(id)
    .execute(db)
    .await
    .map_err(ApiError::internal)?;
    Ok(updated.rows_affected() > 0)
}

pub(crate) async fn list_eval_runs(db: &PgPool) -> Result<Vec<Value>, ApiError> {
    interrupt_stale_runs(db).await;
    let rows: Vec<RunRow> = sqlx::query_as(&format!(
        "SELECT {SUMMARY_COLUMNS} FROM moderation_eval_runs ORDER BY started_at DESC LIMIT $1"
    ))
    .bind(KEPT_RUNS)
    .fetch_all(db)
    .await
    .map_err(ApiError::internal)?;
    Ok(rows.iter().map(RunRow::summary_view).collect())
}

async fn run_with_results(db: &PgPool, id: &str) -> Result<Option<RunRow>, ApiError> {
    sqlx::query_as(
        "SELECT id, status, started_by, started_at, finished_at, notes_id, draft_notes_id,
                versions, total, done, summary, results, error
         FROM moderation_eval_runs WHERE id = $1",
    )
    .bind(id)
    .fetch_optional(db)
    .await
    .map_err(ApiError::internal)
}

/// A run with its non-passing cases and their texts, and what changed since
/// the previous finished run.
pub(crate) async fn eval_run_detail(db: &PgPool, id: &str) -> Result<Value, ApiError> {
    let run = run_with_results(db, id)
        .await?
        .ok_or_else(|| ApiError::NotFound("Nie ma takiej ewaluacji.".into()))?;
    let previous_id: Option<String> = sqlx::query_scalar(
        "SELECT id FROM moderation_eval_runs
         WHERE status = 'done' AND started_at < $1
         ORDER BY started_at DESC LIMIT 1",
    )
    .bind(run.started_at)
    .fetch_optional(db)
    .await
    .map_err(ApiError::internal)?;
    let previous = match &previous_id {
        Some(previous_id) => run_with_results(db, previous_id).await?,
        None => None,
    };
    let texts = case_texts(&list_watch_cases(db).await?);
    let results = run
        .results
        .as_ref()
        .map(|json| json.0.as_slice())
        .unwrap_or_default();
    let with_text = |case: &CaseResult| {
        let mut value = serde_json::to_value(case).unwrap_or(Value::Null);
        value["text"] = texts
            .get(&case.id)
            .map_or(Value::Null, |text| text.clone().into());
        value
    };
    let not_passing = results
        .iter()
        .filter(|case| case.status != EvalStatus::Pass)
        .map(with_text)
        .collect::<Vec<_>>();
    let diff = previous.as_ref().and_then(|previous| {
        let before: HashMap<&str, EvalStatus> = previous
            .results
            .as_ref()?
            .0
            .iter()
            .map(|case| (case.id.as_str(), case.status))
            .collect();
        let changed = |from: EvalStatus, to: EvalStatus| {
            results
                .iter()
                .filter(|case| case.status == to && before.get(case.id.as_str()) == Some(&from))
                .map(with_text)
                .collect::<Vec<_>>()
        };
        Some(serde_json::json!({
            "previousRunId": previous.id,
            "newlyFailing": changed(EvalStatus::Pass, EvalStatus::Fail),
            "newlyPassing": changed(EvalStatus::Fail, EvalStatus::Pass),
        }))
    });
    let regressions = results
        .iter()
        .filter(|case| is_regression(case))
        .map(with_text)
        .collect::<Vec<_>>();
    let mut view = run.summary_view();
    view["notPassing"] = not_passing.into();
    view["diff"] = diff.unwrap_or(Value::Null);
    view["draftRegressions"] = regressions.into();
    Ok(view)
}

fn is_regression(case: &CaseResult) -> bool {
    case.status == EvalStatus::Fail
        && case
            .baseline
            .as_ref()
            .is_some_and(|baseline| baseline.status == EvalStatus::Pass)
}

/// What activating a draft would need confirmed, from a finished run of exactly
/// this draft: cases passing with the active notes and failing with the draft,
/// and how many cases the judge did not answer with the draft.
pub(crate) struct DraftCheck {
    pub(crate) regressions: Vec<Value>,
    pub(crate) unjudged: usize,
}

pub(crate) async fn draft_check(
    db: &PgPool,
    run_id: &str,
    draft_id: i64,
) -> Result<DraftCheck, ApiError> {
    let run = run_with_results(db, run_id)
        .await?
        .filter(|run| run.status == "done" && run.draft_notes_id == Some(draft_id))
        .ok_or_else(|| {
            ApiError::Conflict(
                "Najpierw uruchom pełną ewaluację tego szkicu i poczekaj na wynik.".into(),
            )
        })?;
    let texts = case_texts(&list_watch_cases(db).await?);
    let results = run.results.map(|json| json.0).unwrap_or_default();
    let regressions = results
        .iter()
        .filter(|case| is_regression(case))
        .map(|case| {
            serde_json::json!({
                "id": case.id,
                "source": case.source,
                "expect": case.expect,
                "decision": case.decision,
                "text": texts.get(&case.id),
            })
        })
        .collect();
    let unjudged = results
        .iter()
        .filter(|case| case.status == EvalStatus::Unjudged)
        .count();
    Ok(DraftCheck {
        regressions,
        unjudged,
    })
}
