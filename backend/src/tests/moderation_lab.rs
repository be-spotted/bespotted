use super::*;
use crate::tests::moderation_fake::{FakeProvider, spawn};
use axum::routing::post;
use sha2::{Digest, Sha256};

mod agreement;
mod eval_runs;
mod image;
mod notes;
mod priority;
mod routes;

/// A stand-in guard and judge that answer by the text they get, so a run over
/// the eval set sees every kind of answer, and the same text always gets the
/// same one. The rules are the real ones.
pub(super) struct FakePipeline {
    pub(super) guard: FakeProvider,
    pub(super) judge: FakeProvider,
}

fn bucket(text: &str, buckets: u8) -> u8 {
    Sha256::digest(text.trim().as_bytes())[0] % buckets
}

fn guard_answer(text: &str) -> Value {
    let (hate, crime, self_harm) = match bucket(text, 9) {
        0 => (5.0, -5.0, -5.0),
        1 => (-5.0, 5.0, -5.0),
        2 => (-5.0, -5.0, 5.0),
        _ => (-5.0, -5.0, -5.0),
    };
    serde_json::json!([
        {"label": "hate", "score": hate},
        {"label": "vulgar", "score": -5.0},
        {"label": "sex", "score": -5.0},
        {"label": "crime", "score": crime},
        {"label": "self-harm", "score": self_harm}
    ])
}

pub(super) fn judge_category_for(text: &str) -> Option<&'static str> {
    match bucket(text, 11) {
        0 => Some("scam"),
        1 => Some("self_harm"),
        2 => Some("self_harm_acute"),
        3 => None,
        4 => Some("threat"),
        _ => Some("none"),
    }
}

fn judged_text(body: &Value) -> String {
    let message = body["messages"][1]["content"].as_str().unwrap_or_default();
    message
        .strip_prefix("POST:\n")
        .and_then(|rest| rest.strip_suffix("\n\nJSON:"))
        .unwrap_or_default()
        .to_owned()
}

pub(super) async fn fake_pipeline() -> FakePipeline {
    let guard = spawn(Router::new().route(
        "/moderate",
        post(|Json(body): Json<Value>| async move {
            Json(guard_answer(body["inputs"].as_str().unwrap_or_default()))
        }),
    ))
    .await;
    let judge = spawn(Router::new().route(
        "/moderate",
        post(|Json(body): Json<Value>| async move {
            match judge_category_for(&judged_text(&body)) {
                Some(category) => (
                    StatusCode::OK,
                    Json(crate::tests::moderation_judge::judge_reply(category)),
                ),
                None => (StatusCode::BAD_GATEWAY, Json(Value::Null)),
            }
        }),
    ))
    .await;
    FakePipeline { guard, judge }
}

pub(super) fn wire(state: &mut AppState, pipeline: &FakePipeline) {
    state.polish_guard_api_url = Some(pipeline.guard.url.clone());
    state.moderation_provider_timeout = StdDuration::from_secs(5);
    crate::tests::moderation_judge::configure_judge(state, &pipeline.judge.url, 5_000);
}

/// A database with every migration, as production has it.
pub(super) async fn migrated_state() -> AppState {
    let db = setup_isolated_test_db().await;
    run_database_migrations(&db).await.unwrap();
    test_state(db)
}
