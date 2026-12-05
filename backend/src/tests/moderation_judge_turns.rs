use super::*;
use crate::moderation_judge::turns::JudgeTurns;

const TIMEOUT: StdDuration = StdDuration::from_millis(300);

#[tokio::test]
async fn a_post_leaves_at_once_when_the_judge_cannot_answer_in_time() {
    let turns = JudgeTurns::new(1);
    // Answers take about 250 ms, so a post may wait 50 ms for its turn.
    turns.record(StdDuration::from_millis(250));
    let (held, left) = turns.live(TIMEOUT).await.expect("the judge is free");
    assert!(left > StdDuration::from_millis(250));

    let started = Instant::now();
    assert!(turns.live(TIMEOUT).await.is_none());
    assert!(started.elapsed() < StdDuration::from_millis(200));
    drop(held);
    assert!(turns.live(TIMEOUT).await.is_some());
}

#[tokio::test]
async fn a_post_waits_for_a_turn_that_frees_in_time() {
    let turns = JudgeTurns::new(1);
    turns.record(StdDuration::from_millis(50));
    let (held, _) = turns.live(TIMEOUT).await.unwrap();
    let release = async {
        tokio::time::sleep(StdDuration::from_millis(60)).await;
        drop(held);
    };
    let ((), waited) = tokio::join!(release, turns.live(TIMEOUT));
    let (_turn, left) = waited.expect("freed in time");
    // The wait came out of the time left for the answer.
    assert!(left < StdDuration::from_millis(250));
}

#[tokio::test]
async fn the_backlog_steps_aside_for_a_waiting_post() {
    let turns = Arc::new(JudgeTurns::new(1));
    let (held, _) = turns.live(TIMEOUT).await.unwrap();
    let order = Arc::new(std::sync::Mutex::new(Vec::new()));

    let backlog = {
        let (turns, order) = (turns.clone(), order.clone());
        tokio::spawn(async move {
            let _turn = turns.patient(StdDuration::from_secs(5)).await.unwrap();
            order.lock().unwrap().push("backlog");
        })
    };
    let post = {
        let (turns, order) = (turns.clone(), order.clone());
        tokio::spawn(async move {
            let turn = turns.live(StdDuration::from_secs(5)).await;
            order.lock().unwrap().push("post");
            tokio::time::sleep(StdDuration::from_millis(50)).await;
            drop(turn);
        })
    };
    tokio::time::sleep(StdDuration::from_millis(50)).await;
    drop(held);
    post.await.unwrap();
    backlog.await.unwrap();
    assert_eq!(*order.lock().unwrap(), ["post", "backlog"]);
}

#[tokio::test]
async fn only_one_post_waits_for_each_turn() {
    let turns = JudgeTurns::new(1);
    let (held, _) = turns.live(TIMEOUT).await.unwrap();
    let first_waiting = turns.live(StdDuration::from_secs(5));
    let second = async {
        tokio::time::sleep(StdDuration::from_millis(20)).await;
        let started = Instant::now();
        let turn = turns.live(StdDuration::from_secs(5)).await;
        (turn.is_none(), started.elapsed())
    };
    let release = async {
        tokio::time::sleep(StdDuration::from_millis(80)).await;
        drop(held);
    };
    let (first, (second_left, waited), ()) = tokio::join!(first_waiting, second, release);
    assert!(first.is_some());
    assert!(second_left);
    assert!(waited < StdDuration::from_millis(50));
}

#[tokio::test]
async fn an_abandoned_question_counts_as_slow_and_keeps_its_turn_for_a_moment() {
    let turns = JudgeTurns::new(1);
    turns.record(StdDuration::from_millis(100));
    let (turn, _) = turns.live(TIMEOUT).await.unwrap();
    turns.abandoned(turn, StdDuration::from_millis(300));

    // The judge may still be working on the abandoned text.
    assert!(turns.patient(StdDuration::from_millis(100)).await.is_none());
    // And after a slow answer a post no longer waits as long for a turn:
    // (3 * 100 + 300) / 4 = 150 ms typical, so 300 - 187 leaves about 110 ms.
    let started = Instant::now();
    assert!(turns.live(TIMEOUT).await.is_none());
    assert!(started.elapsed() < StdDuration::from_millis(250));
}

#[tokio::test]
async fn the_backlog_gets_a_turn_within_its_budget_or_reports_none() {
    let turns = JudgeTurns::new(1);
    let (held, _) = turns.live(TIMEOUT).await.unwrap();
    assert!(turns.patient(StdDuration::from_millis(300)).await.is_none());
    drop(held);
    assert!(turns.patient(StdDuration::from_millis(300)).await.is_some());
}
