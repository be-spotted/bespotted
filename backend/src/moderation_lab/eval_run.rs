use super::eval_cases::watch_eval_case;
use super::eval_store::{self, CaseResult, NewRun};
use super::notes_store::{active_notes_block, notes_with_status};
use super::watch_store::watch_set_digest;
use super::{
    Decision, EvalCase, EvalStatus, dry_run_submission, fixture_cases, lab_settings, lab_state,
    list_watch_cases, record_lab_audit,
};
use crate::*;
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;

const HEARTBEAT_EVERY: StdDuration = StdDuration::from_secs(3);

#[derive(Clone, Copy, Debug, Default)]
pub(crate) struct EvalOptions {
    /// Judge with the draft notes too, and compare every case with the active notes.
    pub(crate) draft: bool,
}

struct Plan {
    cases: Vec<EvalCase>,
    active: Option<LabJudge>,
    draft: Option<LabJudge>,
}

fn prompt_digest(notes: Option<&str>) -> String {
    let body = crate::moderation_judge::request_body_with("", notes).to_string();
    hex::encode(Sha256::digest(body))[..16].to_owned()
}

/// Starts an eval in the background and returns its id. One run at a time.
pub(crate) async fn start_eval_run(
    state: &AppState,
    actor: &str,
    options: EvalOptions,
) -> Result<String, ApiError> {
    let settings = lab_settings(&state.db).await?;
    let active = notes_with_status(&state.db, "active").await?;
    let draft = match options.draft {
        true => Some(
            notes_with_status(&state.db, "draft")
                .await?
                .ok_or_else(|| ApiError::NotFound("Nie ma szkicu notatek.".into()))?,
        ),
        false => None,
    };
    let active_block = active_notes_block(&state.db).await?;
    let draft_block = draft.as_ref().and_then(|draft| render_notes(&draft.lines));
    let watch = match settings.watch_cases_enabled {
        true => list_watch_cases(&state.db).await?,
        false => Vec::new(),
    };
    let mut cases = fixture_cases();
    cases.extend(watch.iter().map(watch_eval_case));
    let versions = serde_json::json!({
        "notesId": active.as_ref().map(|notes| notes.id),
        "notesEnabled": settings.notes_enabled,
        "promptDigest": prompt_digest(active_block.as_deref()),
        "draftNotesId": draft.as_ref().map(|notes| notes.id),
        "draftPromptDigest": draft.as_ref().map(|_| prompt_digest(draft_block.as_deref())),
        "watchCases": watch.len(),
        "watchCasesEnabled": settings.watch_cases_enabled,
        "watchDigest": watch_set_digest(&watch),
        "guardConfigured": state.polish_guard_api_url.is_some(),
        "guardModel": state.polish_guard_model,
        "guardThreshold": state.polish_guard_threshold,
        "judgeConfigured": state.moderation_judge.is_some(),
        "apiVersion": env!("CARGO_PKG_VERSION"),
    });
    let id = Uuid::new_v4().to_string();
    eval_store::insert_run(
        &state.db,
        NewRun {
            id: &id,
            actor,
            notes_id: active.as_ref().map(|notes| notes.id),
            draft_notes_id: draft.as_ref().map(|notes| notes.id),
            versions: versions.clone(),
            total: cases.len(),
        },
    )
    .await?;
    record_lab_audit(&state.db, actor, "eval_start", Some(&id), versions).await?;
    let judge = state.moderation_judge.as_ref();
    let plan = Plan {
        cases,
        active: judge.map(|judge| LabJudge::new(judge, active_block.map(Arc::from))),
        draft: judge
            .filter(|_| options.draft)
            .map(|judge| LabJudge::new(judge, draft_block.map(Arc::from))),
    };
    let state = state.clone();
    let run_id = id.clone();
    tokio::spawn(async move {
        let lab = lab_state(&state);
        if let Err(error) = run_cases(&lab, &run_id, plan, options).await {
            tracing::error!(?error, "Moderation eval run failed");
            let _ = eval_store::finish_run(
                &state.db,
                &run_id,
                "failed",
                None,
                None,
                Some("Błąd serwera"),
            )
            .await;
        }
    });
    Ok(id)
}

pub(crate) async fn cancel_eval_run(
    state: &AppState,
    actor: &str,
    id: &str,
) -> Result<(), ApiError> {
    if !eval_store::request_cancel(&state.db, id).await? {
        return Err(ApiError::NotFound("Ta ewaluacja już nie trwa.".into()));
    }
    record_lab_audit(&state.db, actor, "eval_cancel", Some(id), Value::Null).await
}

async fn check_case(state: &AppState, case: &EvalCase, judge: Option<&LabJudge>) -> CaseResult {
    let trace = dry_run_submission(state, &case.input, judge).await;
    let judged = trace
        .fields
        .iter()
        .find_map(|field| field.trace.judge.and_then(|judge| judge.answer.ok()));
    CaseResult {
        id: case.id.clone(),
        source: case.source.to_owned(),
        category: case.category.clone(),
        expect: if case.expect_stop { "stop" } else { "publish" }.to_owned(),
        decision: trace.decision,
        decided_by: trace.decided_by.to_owned(),
        judge: judged.map(|category| category.label().to_owned()),
        status: EvalStatus::of(case.expect_stop, trace.decision, trace.judge_missed),
        baseline: None,
    }
}

async fn run_cases(
    state: &AppState,
    run_id: &str,
    plan: Plan,
    options: EvalOptions,
) -> Result<(), ApiError> {
    let started = Instant::now();
    let mut last_beat = Instant::now();
    let mut results = Vec::with_capacity(plan.cases.len());
    for (index, case) in plan.cases.iter().enumerate() {
        if last_beat.elapsed() >= HEARTBEAT_EVERY {
            last_beat = Instant::now();
            if eval_store::heartbeat(&state.db, run_id, index).await? {
                let summary = summarize(&results, started, options);
                return eval_store::finish_run(
                    &state.db,
                    run_id,
                    "cancelled",
                    Some(summary),
                    Some(&results),
                    None,
                )
                .await;
            }
        }
        let result = match &plan.draft {
            Some(draft) => {
                let baseline = check_case(state, case, plan.active.as_ref()).await;
                let mut result = check_case(state, case, Some(draft)).await;
                result.baseline = Some(Box::new(baseline));
                result
            }
            None => check_case(state, case, plan.active.as_ref()).await,
        };
        results.push(result);
    }
    let summary = summarize(&results, started, options);
    eval_store::finish_run(
        &state.db,
        run_id,
        "done",
        Some(summary),
        Some(&results),
        None,
    )
    .await
}

#[derive(Default, Serialize)]
struct Tally {
    passed: usize,
    failed: usize,
    unjudged: usize,
    unavailable: usize,
}

impl Tally {
    fn add(&mut self, status: EvalStatus) {
        match status {
            EvalStatus::Pass => self.passed += 1,
            EvalStatus::Fail => self.failed += 1,
            EvalStatus::Unjudged => self.unjudged += 1,
            EvalStatus::Unavailable => self.unavailable += 1,
        }
    }
}

fn tally<'a>(results: impl Iterator<Item = &'a CaseResult>) -> Tally {
    let mut tally = Tally::default();
    for case in results {
        tally.add(case.status);
    }
    tally
}

fn grouped(results: &[CaseResult], key: fn(&CaseResult) -> String) -> BTreeMap<String, Tally> {
    let mut groups: BTreeMap<String, Tally> = BTreeMap::new();
    for case in results {
        groups.entry(key(case)).or_default().add(case.status);
    }
    groups
}

fn summarize(results: &[CaseResult], started: Instant, options: EvalOptions) -> Value {
    let total = tally(results.iter());
    let baseline = options
        .draft
        .then(|| tally(results.iter().filter_map(|case| case.baseline.as_deref())));
    let regressions = results
        .iter()
        .filter(|case| {
            case.status == EvalStatus::Fail
                && case
                    .baseline
                    .as_ref()
                    .is_some_and(|base| base.status == EvalStatus::Pass)
        })
        .count();
    let improvements = results
        .iter()
        .filter(|case| {
            case.status == EvalStatus::Pass
                && case
                    .baseline
                    .as_ref()
                    .is_some_and(|base| base.status == EvalStatus::Fail)
        })
        .count();
    let decided_by = grouped(results, |case| case.decided_by.clone());
    serde_json::json!({
        "checked": results.len(),
        "total": total,
        "perFile": grouped(results, |case| case.source.clone()),
        "perCategory": grouped(results, |case| format!("{}:{}", case.expect, case.category)),
        "perExpect": grouped(results, |case| case.expect.clone()),
        "decidedBy": decided_by,
        "stops": results.iter().filter(|case| case.decision.stops()).count(),
        "published": results.iter().filter(|case| case.decision.publishes()).count(),
        "awaitingJudge": results.iter().filter(|case| case.decision == Decision::AwaitingJudge).count(),
        "baseline": baseline,
        "regressions": regressions,
        "improvements": improvements,
        "millis": u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX),
    })
}
