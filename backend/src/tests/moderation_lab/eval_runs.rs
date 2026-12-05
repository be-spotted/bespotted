use super::*;
use crate::moderation_lab::{
    Activation, EvalOptions, WatchCaseInput, activate_draft, create_watch_case, eval_run_detail,
    restore_previous_notes, save_draft, start_eval_run,
};
use crate::tests::moderation_judge::judge_reply;
use crate::tests::moderation_judge_holds::closed_port_url;

const NOTE: &str = "Ogłoszenia z biletami MPK za BLIK to ostatnio oszustwo na kampusie";

async fn wait_for(state: &AppState, id: &str) -> Value {
    for _ in 0..1_200 {
        let run = eval_run_detail(&state.db, id).await.unwrap();
        if run["status"] != "running" {
            return run;
        }
        tokio::time::sleep(StdDuration::from_millis(100)).await;
    }
    panic!("eval run {id} did not finish");
}

fn count(run: &Value, key: &str) -> u64 {
    run["summary"]["total"][key].as_u64().unwrap()
}

/// Answers like `fake_pipeline`, except that with any operator notes in the
/// prompt it calls every text a scam, so a draft visibly breaks cases.
async fn notes_sensitive_judge() -> FakeProvider {
    spawn(Router::new().route(
        "/moderate",
        post(|Json(body): Json<Value>| async move {
            let system = body["messages"][0]["content"].as_str().unwrap_or_default();
            let text = body["messages"][1]["content"].as_str().unwrap_or_default();
            let text = text
                .trim_start_matches("POST:\n")
                .trim_end_matches("\n\nJSON:");
            let category = if system.contains("OPERATOR NOTES") {
                "scam"
            } else {
                judge_category_for(text).unwrap_or("none")
            };
            Json(judge_reply(category))
        }),
    ))
    .await
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn an_eval_run_scores_the_whole_set_once_at_a_time() {
    let pipeline = fake_pipeline().await;
    let mut state = migrated_state().await;
    wire(&mut state, &pipeline);
    create_watch_case(
        &state.db,
        "admin",
        WatchCaseInput {
            text: "Sprzedam bilety MPK za BLIK, pisz na priv".into(),
            expect: "stop".into(),
            note: "oszustwo z biletami".into(),
            kind: None,
            anonymous: None,
        },
    )
    .await
    .unwrap();
    let id = start_eval_run(&state, "admin", EvalOptions::default())
        .await
        .unwrap();
    let second = start_eval_run(&state, "admin", EvalOptions::default()).await;
    assert!(matches!(second, Err(ApiError::Conflict(_))));
    let run = wait_for(&state, &id).await;
    assert_eq!(run["status"], "done");
    assert_eq!(run["summary"]["checked"], 991);
    assert_eq!(
        run["summary"]["perFile"]["watch"]["passed"]
            .as_u64()
            .unwrap()
            + run["summary"]["perFile"]["watch"]["failed"]
                .as_u64()
                .unwrap()
            + run["summary"]["perFile"]["watch"]["unjudged"]
                .as_u64()
                .unwrap(),
        1
    );
    assert!(count(&run, "passed") > 0 && count(&run, "failed") > 0);
    assert!(count(&run, "unjudged") > 0, "the judge's 502s are unjudged");
    let not_passing = run["notPassing"].as_array().unwrap();
    assert!(not_passing.iter().all(|case| case["text"].is_string()));
    let stored: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM spots")
        .fetch_one(&state.db)
        .await
        .unwrap();
    assert_eq!(stored, 0);
    let again = start_eval_run(&state, "admin", EvalOptions::default())
        .await
        .unwrap();
    let rerun = wait_for(&state, &again).await;
    assert_eq!(rerun["diff"]["previousRunId"], id.as_str());
    assert_eq!(rerun["diff"]["newlyFailing"].as_array().unwrap().len(), 0);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn an_offline_judge_leaves_cases_unjudged_not_failed() {
    let pipeline = fake_pipeline().await;
    let mut state = migrated_state().await;
    wire(&mut state, &pipeline);
    crate::tests::moderation_judge::configure_judge(&mut state, &closed_port_url().await, 1_000);
    let id = start_eval_run(&state, "admin", EvalOptions::default())
        .await
        .unwrap();
    let run = wait_for(&state, &id).await;
    let decided_by = &run["summary"]["decidedBy"];
    let rules_decided = ["rules", "validation"]
        .iter()
        .flat_map(|layer| {
            ["passed", "failed"].map(|key| decided_by[layer][key].as_u64().unwrap_or(0))
        })
        .sum::<u64>();
    assert_eq!(count(&run, "passed") + count(&run, "failed"), rules_decided);
    assert_eq!(count(&run, "unjudged"), 990 - rules_decided);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn draft_notes_go_live_only_after_their_run_and_confirmation() {
    let pipeline = fake_pipeline().await;
    let judge = notes_sensitive_judge().await;
    let mut state = migrated_state().await;
    wire(&mut state, &pipeline);
    crate::tests::moderation_judge::configure_judge(&mut state, &judge.url, 5_000);
    let judge_handle = state.moderation_judge.clone().unwrap();

    let draft = save_draft(&state.db, "admin", &[NOTE.to_owned()])
        .await
        .unwrap();
    assert!(
        judge_handle.active_notes().is_none(),
        "a draft never reaches the judge"
    );
    let early = activate_draft(&state, "admin", "no-such-run", false).await;
    assert!(matches!(early, Err(ApiError::Conflict(_))));

    let plain = start_eval_run(&state, "admin", EvalOptions::default())
        .await
        .unwrap();
    wait_for(&state, &plain).await;
    let wrong_run = activate_draft(&state, "admin", &plain, true).await;
    assert!(
        matches!(wrong_run, Err(ApiError::Conflict(_))),
        "a run without the draft"
    );

    let run_id = start_eval_run(&state, "admin", EvalOptions { draft: true })
        .await
        .unwrap();
    let run = wait_for(&state, &run_id).await;
    assert_eq!(run["draftNotesId"], draft.id);
    let regressions = run["summary"]["regressions"].as_u64().unwrap();
    assert!(
        regressions > 0,
        "calling everything a scam breaks publish cases"
    );
    assert_eq!(
        run["draftRegressions"].as_array().unwrap().len() as u64,
        regressions
    );

    let Activation::NeedsConfirmation {
        regressions: listed,
        ..
    } = activate_draft(&state, "admin", &run_id, false)
        .await
        .unwrap()
    else {
        panic!("regressions need a second confirmation");
    };
    assert_eq!(listed.len() as u64, regressions);
    assert!(listed.iter().all(|case| case["text"].is_string()));
    assert!(judge_handle.active_notes().is_none());

    let Activation::Activated(active) = activate_draft(&state, "admin", &run_id, true)
        .await
        .unwrap()
    else {
        panic!("confirmed activation");
    };
    assert_eq!(active.id, draft.id);
    assert!(judge_handle.active_notes().unwrap().contains(NOTE));

    crate::moderation_lab::update_settings(&state, "admin", Some(false), None)
        .await
        .unwrap();
    assert!(
        judge_handle.active_notes().is_none(),
        "the kill switch empties the prompt block"
    );
    crate::moderation_lab::update_settings(&state, "admin", Some(true), None)
        .await
        .unwrap();
    assert!(judge_handle.active_notes().is_some());

    assert!(
        restore_previous_notes(&state, "admin")
            .await
            .unwrap()
            .is_none()
    );
    assert!(judge_handle.active_notes().is_none());
    let actions: Vec<String> =
        sqlx::query_scalar("SELECT action FROM moderation_lab_audit ORDER BY id")
            .fetch_all(&state.db)
            .await
            .unwrap();
    for action in [
        "notes_draft_save",
        "eval_start",
        "notes_activate",
        "settings_update",
        "notes_restore",
    ] {
        assert!(actions.iter().any(|logged| logged == action), "{action}");
    }
    let tampered = sqlx::query("DELETE FROM moderation_lab_audit")
        .execute(&state.db)
        .await;
    assert!(tampered.is_err(), "the lab audit is append-only");
}
