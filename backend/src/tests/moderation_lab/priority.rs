use super::*;
use crate::tests::moderation_fake::provider_state;
use crate::tests::moderation_judge::{configure_judge, judge_reply};
use std::sync::Mutex as StdMutex;

type Log = Arc<StdMutex<Vec<(String, Instant, Instant)>>>;

/// A judge that serves one request at a time, like llama.cpp `--parallel 1`,
/// and logs when each text was served.
async fn single_slot_judge(log: Log) -> FakeProvider {
    let slot = Arc::new(tokio::sync::Mutex::new(()));
    spawn(Router::new().route(
        "/moderate",
        post(move |Json(body): Json<Value>| {
            let log = log.clone();
            let slot = slot.clone();
            async move {
                let _serving = slot.lock().await;
                let started = Instant::now();
                tokio::time::sleep(StdDuration::from_millis(200)).await;
                let text = body["messages"][1]["content"]
                    .as_str()
                    .unwrap_or_default()
                    .to_owned();
                log.lock().unwrap().push((text, started, Instant::now()));
                Json(judge_reply("none"))
            }
        }),
    ))
    .await
}

#[tokio::test]
async fn the_lab_waits_for_real_posts_at_the_judge() {
    let log = Log::default();
    let judge = single_slot_judge(log.clone()).await;
    let mut state = provider_state();
    configure_judge(&mut state, &judge.url, 2_000);
    let lab = LabJudge::new(state.moderation_judge.as_ref().unwrap(), None);
    let real_state = state.clone();
    let real = tokio::spawn(async move {
        crate::moderation_judge::classify(&real_state, "prawdziwy wpis").await
    });
    tokio::time::sleep(StdDuration::from_millis(30)).await;
    let tested = lab.classify("wpis z laboratorium").await;
    assert_eq!(real.await.unwrap(), Some(JudgeCategory::None));
    assert_eq!(tested.answer, Ok(JudgeCategory::None));
    let log = log.lock().unwrap();
    assert_eq!(log.len(), 2, "the lab asked once, after the real post");
    assert!(log[0].0.contains("prawdziwy wpis"));
    assert!(log[1].0.contains("wpis z laboratorium"));
    assert!(log[1].1 >= log[0].2);
}

#[tokio::test]
async fn a_lab_answer_is_reused_for_the_same_prompt_and_text() {
    let log = Log::default();
    let judge = single_slot_judge(log.clone()).await;
    let mut state = provider_state();
    configure_judge(&mut state, &judge.url, 2_000);
    let lab = LabJudge::new(state.moderation_judge.as_ref().unwrap(), None);
    assert!(!lab.classify("ten sam tekst").await.cached);
    assert!(lab.classify("ten sam tekst").await.cached);
    let with_notes = LabJudge::new(
        state.moderation_judge.as_ref().unwrap(),
        render_notes(&["Bilety MPK za BLIK to oszustwo na kampusie".to_owned()]).map(Arc::from),
    );
    assert!(
        !with_notes.classify("ten sam tekst").await.cached,
        "other notes, other prompt"
    );
    assert_eq!(log.lock().unwrap().len(), 2);
}
