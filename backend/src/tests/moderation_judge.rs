use super::*;
use crate::tests::moderation_fake::*;
use sha2::{Digest, Sha256};

const POST: &str = "Kto idzie na kebab po wykładzie?";
const EVALUATED_PROMPT_SHA256: &str =
    "1cdb1745665ce64e98c1957ec81870f348cc8648c42d1504caf462229d54ae58";

pub(super) fn judge_reply(category: &str) -> Value {
    let content = serde_json::json!({ "category": category }).to_string();
    serde_json::json!({"choices": [{"message": {"role": "assistant", "content": content}}]})
}

pub(super) fn configure_judge(state: &mut AppState, url: &str, timeout_ms: u64) {
    state.moderation_judge =
        Some(ModerationJudge::new(url.to_owned(), StdDuration::from_millis(timeout_ms)).unwrap());
}

async fn judged(category: &str) -> (AppState, Result<TextAttention, ApiError>) {
    let (judge, _) =
        static_provider(StatusCode::OK, judge_reply(category), StdDuration::ZERO).await;
    let (bielik, _) = static_provider(StatusCode::OK, bielik_allowed(), StdDuration::ZERO).await;
    let mut state = provider_state();
    state.polish_guard_api_url = Some(bielik.url.clone());
    configure_judge(&mut state, &judge.url, 1_000);
    let result = moderate_text(&state, POST, Some(ModeratedField::Caption)).await;
    (state, result)
}

fn missed_by_judge() -> TextAttention {
    TextAttention {
        judge_missed: true,
        ..TextAttention::default()
    }
}

fn judge_metric(state: &AppState, outcome: &str) -> bool {
    state.moderation_metrics.render().contains(&format!(
        "bespotted_moderation_judge_checks_total{{outcome=\"{outcome}\"}} 1"
    ))
}

#[tokio::test]
async fn judge_stopping_categories_hold_the_post() {
    for category in [
        "child_safety",
        "threat",
        "hate",
        "sexual_services",
        "drugs",
        "scam",
        "cheating",
        "illegal_goods",
        "gambling",
        "privacy",
        "misinformation",
    ] {
        let (state, result) = judged(category).await;
        assert!(
            matches!(
                result,
                Err(ApiError::ModerationHeld(Some(ModeratedField::Caption)))
            ),
            "{category}"
        );
        assert!(judge_metric(&state, category), "{category}");
    }
}

#[tokio::test]
async fn judge_acute_self_harm_holds_the_post_as_a_crisis() {
    let (_, result) = judged("self_harm_acute").await;
    assert!(matches!(
        result,
        Err(ApiError::ModerationCrisisHeld(Some(
            ModeratedField::Caption
        )))
    ));
}

#[tokio::test]
async fn judge_self_harm_publishes_with_a_self_harm_alert() {
    let (_, result) = judged("self_harm").await;
    let attention = result.unwrap();
    assert!(attention.possible_self_harm);
}

#[tokio::test]
async fn judge_none_changes_nothing() {
    let (state, result) = judged("none").await;
    assert_eq!(result.unwrap(), TextAttention::default());
    assert!(judge_metric(&state, "none"));
}

#[tokio::test]
async fn judge_sends_the_evaluated_prompt_and_grammar() {
    let (judge, _, captured) = scripted_provider(|_| (StatusCode::OK, judge_reply("none"))).await;
    let mut state = provider_state();
    configure_judge(&mut state, &judge.url, 1_000);
    moderate_text(&state, POST, None).await.unwrap();
    let body = captured.lock().unwrap()[0].1.clone();
    let system = body["messages"][0]["content"].as_str().unwrap();
    assert_eq!(
        hex::encode(Sha256::digest(system.as_bytes())),
        EVALUATED_PROMPT_SHA256
    );
    assert_eq!(body["messages"][0]["role"], "system");
    assert_eq!(body["messages"][1]["role"], "user");
    assert_eq!(
        body["messages"][1]["content"],
        format!("POST:\n{POST}\n\nJSON:")
    );
    // The start of the answer the evaluation's grammar forced, sent as the
    // beginning of the judge's reply instead of written by it.
    assert_eq!(body["messages"][2]["role"], "assistant");
    assert_eq!(body["messages"][2]["content"], "{\"category\": \"");
    assert_eq!(body["messages"].as_array().unwrap().len(), 3);
    assert_eq!(body["temperature"], 0);
    assert_eq!(body["top_p"], 1);
    assert_eq!(body["max_tokens"], 8);
    assert_eq!(body["seed"], 0);
    let grammar = body["grammar"].as_str().unwrap();
    assert!(grammar.starts_with(r#"root ::= cat "\"""#));
    let listed = grammar.lines().nth(1).unwrap();
    assert_eq!(listed.matches('|').count() + 1, JudgeCategory::ALL.len());
    for category in JudgeCategory::ALL {
        assert!(
            listed.contains(&format!("\"{}\"", category.label())),
            "{category:?}"
        );
    }
    assert!(body.get("response_format").is_none());
}

#[tokio::test]
async fn a_slow_judge_times_out_and_the_post_publishes() {
    let (judge, _) = static_provider(
        StatusCode::OK,
        judge_reply("threat"),
        StdDuration::from_millis(600),
    )
    .await;
    let mut state = provider_state();
    configure_judge(&mut state, &judge.url, 60);
    let started = Instant::now();
    assert_eq!(
        moderate_text(&state, POST, None).await.unwrap(),
        missed_by_judge()
    );
    assert!(started.elapsed() < StdDuration::from_millis(400));
    assert!(judge_metric(&state, "timeout"));
    assert!(
        state
            .moderation_metrics
            .render()
            .contains("bespotted_moderation_judge_duration_seconds_count{} 1")
    );
}

#[tokio::test]
async fn a_bad_judge_reply_is_ignored() {
    for (status, body, outcome) in [
        (
            StatusCode::OK,
            serde_json::json!({"choices": [{"message": {"content": "maybe a threat"}}]}),
            "invalid_response",
        ),
        (StatusCode::OK, judge_reply("violence"), "invalid_response"),
        (StatusCode::OK, serde_json::json!({}), "invalid_response"),
        (
            StatusCode::BAD_REQUEST,
            serde_json::json!({"error": "failed to parse grammar"}),
            "upstream_error",
        ),
    ] {
        let (judge, _) = static_provider(status, body, StdDuration::ZERO).await;
        let mut state = provider_state();
        configure_judge(&mut state, &judge.url, 1_000);
        assert_eq!(
            moderate_text(&state, POST, None).await.unwrap(),
            missed_by_judge()
        );
        assert!(judge_metric(&state, outcome), "{outcome}");
    }
}

#[tokio::test]
async fn an_unreachable_judge_pauses_instead_of_slowing_every_post() {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    drop(listener);
    let mut state = provider_state();
    state.moderation_provider_cooldown = StdDuration::from_secs(60);
    configure_judge(
        &mut state,
        &format!("http://{address}/v1/chat/completions"),
        1_000,
    );
    for _ in 0..2 {
        assert!(moderate_text(&state, POST, None).await.is_ok());
    }
    assert!(judge_metric(&state, "unreachable"));
    assert!(judge_metric(&state, "cooldown"));
}

#[tokio::test]
async fn judge_off_sends_nothing() {
    let (_judge, judge_hits) =
        static_provider(StatusCode::OK, judge_reply("threat"), StdDuration::ZERO).await;
    let (bielik, _) = static_provider(StatusCode::OK, bielik_allowed(), StdDuration::ZERO).await;
    let mut state = provider_state();
    state.polish_guard_api_url = Some(bielik.url.clone());
    assert_eq!(
        moderate_text(&state, POST, None).await.unwrap(),
        TextAttention::default()
    );
    assert_eq!(hits(&judge_hits), 0);
}

#[tokio::test]
async fn judge_is_skipped_when_the_rules_already_hold() {
    let (judge, judge_hits) =
        static_provider(StatusCode::OK, judge_reply("none"), StdDuration::ZERO).await;
    let mut state = provider_state();
    configure_judge(&mut state, &judge.url, 1_000);
    assert!(matches!(
        moderate_text(&state, "strzelanina na kampusie jutro", None).await,
        Err(ApiError::ModerationHeld(None))
    ));
    assert_eq!(hits(&judge_hits), 0);
}

#[tokio::test]
async fn a_provider_block_wins_over_the_judge() {
    let (judge, _) =
        static_provider(StatusCode::OK, judge_reply("threat"), StdDuration::ZERO).await;
    let (bielik, _) = static_provider(StatusCode::OK, bielik_safety(), StdDuration::ZERO).await;
    let mut state = provider_state();
    state.polish_guard_api_url = Some(bielik.url.clone());
    configure_judge(&mut state, &judge.url, 1_000);
    assert!(matches!(
        moderate_text(&state, POST, None).await,
        Err(ApiError::ModerationBlocked(Rejection { field: None, .. }))
    ));
}

#[tokio::test]
async fn judge_runs_alongside_the_providers() {
    let delay = StdDuration::from_millis(250);
    let (judge, _) = static_provider(StatusCode::OK, judge_reply("none"), delay).await;
    let (bielik, _) = static_provider(StatusCode::OK, bielik_allowed(), delay).await;
    let mut state = provider_state();
    state.moderation_provider_timeout = StdDuration::from_secs(2);
    state.polish_guard_api_url = Some(bielik.url.clone());
    configure_judge(&mut state, &judge.url, 2_000);
    let started = Instant::now();
    moderate_text(&state, POST, None).await.unwrap();
    assert!(started.elapsed() < delay * 2 - StdDuration::from_millis(50));
}

#[tokio::test]
async fn judge_child_safety_holds_even_when_the_providers_are_down() {
    let (judge, _) = static_provider(
        StatusCode::OK,
        judge_reply("child_safety"),
        StdDuration::ZERO,
    )
    .await;
    let (bielik, _) = static_provider(
        StatusCode::INTERNAL_SERVER_ERROR,
        serde_json::json!({"error": "down"}),
        StdDuration::ZERO,
    )
    .await;
    let mut state = provider_state();
    state.polish_guard_api_url = Some(bielik.url.clone());
    configure_judge(&mut state, &judge.url, 1_000);
    assert!(matches!(
        moderate_text(&state, POST, None).await,
        Err(ApiError::ModerationHeld(None))
    ));
}

#[tokio::test]
async fn an_acute_judgement_turns_a_provider_block_into_a_crisis_hold() {
    let (judge, _) = static_provider(
        StatusCode::OK,
        judge_reply("self_harm_acute"),
        StdDuration::ZERO,
    )
    .await;
    let (bielik, _) = static_provider(StatusCode::OK, bielik_safety(), StdDuration::ZERO).await;
    let mut state = provider_state();
    state.polish_guard_api_url = Some(bielik.url.clone());
    configure_judge(&mut state, &judge.url, 1_000);
    assert!(matches!(
        moderate_text(&state, POST, None).await,
        Err(ApiError::ModerationCrisisHeld(None))
    ));
}

#[tokio::test]
async fn a_rule_hold_wins_over_an_acute_judgement() {
    let (judge, judge_hits) = static_provider(
        StatusCode::OK,
        judge_reply("self_harm_acute"),
        StdDuration::ZERO,
    )
    .await;
    let mut state = provider_state();
    configure_judge(&mut state, &judge.url, 1_000);
    assert!(matches!(
        moderate_text(&state, "strzelanina na kampusie jutro", None).await,
        Err(ApiError::ModerationHeld(None))
    ));
    assert_eq!(hits(&judge_hits), 0);
}

fn guard_crime(hate_logit: f64) -> Value {
    serde_json::json!([
        {"label": "hate", "score": hate_logit},
        {"label": "vulgar", "score": -5.0},
        {"label": "sex", "score": -5.0},
        {"label": "crime", "score": 0.2},
        {"label": "self-harm", "score": -5.0}
    ])
}

async fn guarded(guard: Value, judge: Option<&str>) -> Result<TextAttention, ApiError> {
    let (bielik, _) = static_provider(StatusCode::OK, guard, StdDuration::ZERO).await;
    let mut state = provider_state();
    state.polish_guard_api_url = Some(bielik.url.clone());
    let fake = match judge {
        Some(category) => {
            let (fake, _) =
                static_provider(StatusCode::OK, judge_reply(category), StdDuration::ZERO).await;
            configure_judge(&mut state, &fake.url, 1_000);
            Some(fake)
        }
        None => None,
    };
    let result = moderate_text(&state, "Sprzedam rower, 450 zł, pisz na pw", None).await;
    drop(fake);
    result
}

// The guard gives ordinary sale ads a crime score just over 0.5; the judge
// reads them, so its "none" clears a crime-only flag and nothing else.
#[tokio::test]
async fn a_crime_only_guard_flag_waits_unless_the_judge_finds_nothing() {
    assert_eq!(
        guarded(guard_crime(-5.0), Some("none")).await.unwrap(),
        TextAttention::default()
    );
    assert!(matches!(
        guarded(guard_crime(-5.0), None).await,
        Err(ApiError::ModerationHeld(None))
    ));
    assert!(matches!(
        guarded(guard_crime(-5.0), Some("drugs")).await,
        Err(ApiError::ModerationHeld(None))
    ));
    assert!(matches!(
        guarded(guard_crime(5.0), Some("none")).await,
        Err(ApiError::ModerationHeld(None))
    ));
}

#[test]
fn the_judge_reply_is_read_in_every_shape_a_server_sends() {
    let reply = |content: &str| serde_json::json!({"choices": [{"message": {"content": content}}]});
    for content in [
        // The started answer with the category added, and the added part alone.
        "{\"category\": \"threat\"",
        "threat\"",
        // A server that ignores the started answer writes the whole object.
        "{\"category\": \"threat\"}",
        "{\"category\":\"threat\"}",
    ] {
        assert_eq!(
            crate::moderation_judge::parse_reply(&reply(content)),
            Some(JudgeCategory::Threat),
            "{content}"
        );
    }
    for content in [
        "{\"category\": \"violence\"",
        // Cut before the closing quote: this could have gone on to `_acute`.
        "{\"category\": \"self_harm",
        "self_harm",
        "",
    ] {
        assert_eq!(
            crate::moderation_judge::parse_reply(&reply(content)),
            None,
            "{content}"
        );
    }
}
