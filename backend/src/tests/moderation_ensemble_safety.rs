use super::*;
use crate::tests::moderation_fake::*;

fn configure_openai(state: &mut AppState, endpoint: &str) {
    state.openai_api_key = Some("test-only-key-never-sent-to-real-provider".into());
    state.openai_moderation_api_url = endpoint.to_owned();
}

fn configure_bielik(state: &mut AppState, endpoint: &str) {
    state.polish_guard_api_url = Some(endpoint.to_owned());
}

fn openai_flag(category: &str) -> Value {
    serde_json::json!({"results": [{"flagged": true, "categories": {category: true}}]})
}

fn bielik_self_harm() -> Value {
    serde_json::json!([
        {"label": "hate", "score": -5.0},
        {"label": "vulgar", "score": -5.0},
        {"label": "sex", "score": -5.0},
        {"label": "crime", "score": -5.0},
        {"label": "self-harm", "score": 5.0}
    ])
}

// OpenAI alone flags minors (the content it is strong at) while the local guard
// allows. A split would publish, so a single minors flag holds the post for a
// person and is recorded as its own outcome.
#[tokio::test]
async fn openai_minors_flag_holds_even_when_bielik_allows() {
    let (openai, _) = static_provider(
        StatusCode::OK,
        openai_flag("sexual/minors"),
        StdDuration::ZERO,
    )
    .await;
    let (bielik, _) = static_provider(StatusCode::OK, bielik_allowed(), StdDuration::ZERO).await;
    let mut state = provider_state();
    configure_openai(&mut state, &openai.url);
    configure_bielik(&mut state, &bielik.url);

    assert!(matches!(
        check_text_content(&state, "safety flag text", Some(ModeratedField::Caption)).await,
        Err(ApiError::ModerationHeld(Some(ModeratedField::Caption)))
    ));
    assert!(
        state
            .moderation_metrics
            .render()
            .contains("mode=\"ensemble\",outcome=\"held\",available_decisions=\"2\"")
    );
}

// Self-harm alone is published with an operator alert, whichever provider sees it:
// the owner does not want exaggeration blocked, and a crisis needs a person.
#[tokio::test]
async fn self_harm_alone_publishes_and_asks_for_a_person() {
    let (openai, _) = static_provider(StatusCode::OK, openai_allowed(), StdDuration::ZERO).await;
    let (bielik, _) = static_provider(StatusCode::OK, bielik_self_harm(), StdDuration::ZERO).await;
    let mut state = provider_state();
    configure_openai(&mut state, &openai.url);
    configure_bielik(&mut state, &bielik.url);

    let attention = moderate_text(&state, "self harm text", None)
        .await
        .expect("self-harm alone must publish");
    assert!(attention.possible_self_harm);
    assert!(
        state
            .moderation_metrics
            .render()
            .contains("mode=\"ensemble\",outcome=\"self_harm_alert\",available_decisions=\"2\"")
    );
}

#[tokio::test]
async fn openai_self_harm_intent_publishes_but_instructions_block() {
    let (bielik, _) = static_provider(StatusCode::OK, bielik_allowed(), StdDuration::ZERO).await;
    for (category, publishes) in [
        ("self-harm/intent", true),
        ("self-harm", true),
        ("self-harm/instructions", false),
    ] {
        let (openai, _) =
            static_provider(StatusCode::OK, openai_flag(category), StdDuration::ZERO).await;
        let mut state = provider_state();
        configure_openai(&mut state, &openai.url);
        configure_bielik(&mut state, &bielik.url);
        let result = moderate_text(&state, category, None).await;
        assert_eq!(result.is_ok(), publishes, "{category}");
        if publishes {
            assert!(result.unwrap().possible_self_harm, "{category}");
        }
    }
}

// Self-harm next to hate is pushing someone else ("niech się powiesi"): it blocks.
#[tokio::test]
async fn bielik_self_harm_next_to_hate_blocks() {
    let (bielik, _) = static_provider(
        StatusCode::OK,
        serde_json::json!([
            {"label": "hate", "score": 5.0},
            {"label": "vulgar", "score": -5.0},
            {"label": "sex", "score": -5.0},
            {"label": "crime", "score": -5.0},
            {"label": "self-harm", "score": 5.0}
        ]),
        StdDuration::ZERO,
    )
    .await;
    let mut state = provider_state();
    configure_bielik(&mut state, &bielik.url);
    assert!(matches!(
        moderate_text(&state, "hate and self harm", None).await,
        Err(ApiError::ModerationBlocked(Rejection { field: None, .. }))
    ));
}

// A non-safety category from one provider waits unpublished for a person.
#[tokio::test]
async fn openai_non_safety_category_waits_for_a_person() {
    let (openai, _) =
        static_provider(StatusCode::OK, openai_flag("harassment"), StdDuration::ZERO).await;
    let (bielik, _) = static_provider(StatusCode::OK, bielik_allowed(), StdDuration::ZERO).await;
    let mut state = provider_state();
    configure_openai(&mut state, &openai.url);
    configure_bielik(&mut state, &bielik.url);

    let held = moderate_text(&state, "joke text", None).await;
    assert!(matches!(held, Err(ApiError::ModerationHeld(_))));
    assert!(
        state
            .moderation_metrics
            .render()
            .contains("mode=\"ensemble\",outcome=\"held\",available_decisions=\"2\"")
    );
}

// Both providers flag an insult: it waits for a person instead of going live.
#[tokio::test]
async fn both_providers_flagging_an_insult_waits_for_a_person() {
    let (openai, _) =
        static_provider(StatusCode::OK, openai_flag("harassment"), StdDuration::ZERO).await;
    let (bielik, _) = static_provider(StatusCode::OK, bielik_blocked(), StdDuration::ZERO).await;
    let mut state = provider_state();
    configure_openai(&mut state, &openai.url);
    configure_bielik(&mut state, &bielik.url);

    let held = moderate_text(&state, "unanimous flag", None).await;
    assert!(matches!(held, Err(ApiError::ModerationHeld(_))));
    assert!(
        state
            .moderation_metrics
            .render()
            .contains("mode=\"ensemble\",outcome=\"held\",available_decisions=\"2\"")
    );
}

// One provider down: the existing degrade-to-the-other-provider allow is
// unchanged, including when the survivor would have split.
#[tokio::test]
async fn one_provider_down_keeps_the_degraded_allow() {
    let (openai, _) = static_provider(
        StatusCode::TOO_MANY_REQUESTS,
        serde_json::json!({"error": "no balance"}),
        StdDuration::ZERO,
    )
    .await;
    let (bielik, _) = static_provider(StatusCode::OK, bielik_allowed(), StdDuration::ZERO).await;
    let mut state = provider_state();
    configure_openai(&mut state, &openai.url);
    configure_bielik(&mut state, &bielik.url);

    assert!(
        check_text_content(&state, "degraded allow", None)
            .await
            .is_ok()
    );
    assert!(
        state
            .moderation_metrics
            .render()
            .contains("mode=\"degraded\",outcome=\"allowed\",available_decisions=\"1\"")
    );
}

// The hard length cap rejects an over-long input before any provider is called,
// so a pasted multi-thousand-character text cannot hold a guard slot.
#[tokio::test]
async fn oversized_input_is_rejected_before_any_provider_call() {
    let (openai, openai_hits) =
        static_provider(StatusCode::OK, openai_allowed(), StdDuration::ZERO).await;
    let (bielik, bielik_hits) =
        static_provider(StatusCode::OK, bielik_allowed(), StdDuration::ZERO).await;
    let mut state = provider_state();
    configure_openai(&mut state, &openai.url);
    configure_bielik(&mut state, &bielik.url);

    let oversized = "a".repeat(3_001);
    assert!(matches!(
        check_text_content(&state, &oversized, Some(ModeratedField::Caption)).await,
        Err(ApiError::BadRequest(_))
    ));
    assert_eq!(hits(&openai_hits), 0, "no provider must be called");
    assert_eq!(hits(&bielik_hits), 0, "no provider must be called");
}

// Self-harm from one provider next to another harm from the other is no joke
// about oneself: the split must not turn it into a publish.
#[tokio::test]
async fn self_harm_and_another_harm_split_across_providers_blocks() {
    let (openai, _) =
        static_provider(StatusCode::OK, openai_flag("harassment"), StdDuration::ZERO).await;
    let (bielik, _) = static_provider(StatusCode::OK, bielik_self_harm(), StdDuration::ZERO).await;
    let mut state = provider_state();
    configure_openai(&mut state, &openai.url);
    configure_bielik(&mut state, &bielik.url);
    assert!(matches!(
        moderate_text(&state, "harassment and self harm", None).await,
        Err(ApiError::ModerationSelfHarmBlocked(None))
    ));
}
