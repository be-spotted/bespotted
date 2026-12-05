//! The operator's moderation lab: a dry run of the publish path, the eval set
//! run against the live pipeline, watch cases and judge notes.

mod audit;
mod decision;
mod dry_run;
mod eval_cases;
mod eval_run;
mod eval_store;
mod image;
mod notes_store;
mod trace_view;
mod watch_store;

pub(crate) use audit::{list_lab_audit, record_lab_audit};
pub(crate) use decision::{Decision, EvalStatus};
pub(crate) use dry_run::{DryRunInput, SubmissionKind, dry_run_submission};
pub(crate) use eval_cases::{EvalCase, fixture_cases};
pub(crate) use eval_run::{EvalOptions, cancel_eval_run, start_eval_run};
pub(crate) use eval_store::{eval_run_detail, list_eval_runs};
pub(crate) use image::{IMAGE_CHECKS_PER_MINUTE, ImageLabGate, dry_run_image, image_view};
#[cfg(test)]
pub(crate) use notes_store::clean_note_lines;
pub(crate) use notes_store::{
    Activation, activate_draft, discard_draft, lab_settings, list_notes_versions,
    notes_with_status, refresh_active_notes, restore_previous_notes, save_draft, update_settings,
};
pub(crate) use trace_view::submission_view;
pub(crate) use watch_store::{
    WatchCase, WatchCaseInput, create_watch_case, delete_watch_case, list_watch_cases,
    update_watch_case, watch_cases_jsonl,
};

use crate::*;

const NOTES_REFRESH_INTERVAL: StdDuration = StdDuration::from_secs(30);

/// The state the lab checks with: the same providers, judge, cooldowns and
/// limits as publishing, but its own answer cache and metrics, so a lab run
/// neither evicts real cached answers nor shows up in production metrics.
pub(crate) fn lab_state(state: &AppState) -> AppState {
    let mut lab = state.clone();
    lab.moderation_cache = Arc::default();
    lab.moderation_metrics = Arc::default();
    lab
}

/// Keeps the judge's notes in step with the database, so a change made by
/// another instance or before a restart applies within the refresh interval.
pub(crate) fn spawn_moderation_lab(state: AppState) {
    tokio::spawn(async move {
        eval_store::interrupt_stale_runs(&state.db).await;
        let mut interval = tokio::time::interval(NOTES_REFRESH_INTERVAL);
        loop {
            interval.tick().await;
            if let Err(error) = refresh_active_notes(&state).await {
                tracing::warn!(?error, "Could not refresh the judge notes");
            }
        }
    });
}
