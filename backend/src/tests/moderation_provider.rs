use super::*;
use crate::tests::moderation_fake::*;

fn assert_unavailable(result: Result<(), ApiError>) {
    assert!(matches!(result, Err(ApiError::ModerationUnavailable)));
}

fn configure_openai(state: &mut AppState, endpoint: &str) {
    state.openai_api_key = Some("test-only-key-never-sent-to-real-provider".into());
    state.openai_moderation_api_url = endpoint.to_owned();
}

fn configure_bielik(state: &mut AppState, endpoint: &str) {
    state.polish_guard_api_url = Some(endpoint.to_owned());
}

#[tokio::test]
async fn explicit_timeout_and_cooldown_apply_to_both_providers() {
    let (openai, openai_hits) = static_provider(
        StatusCode::OK,
        openai_allowed(),
        StdDuration::from_millis(200),
    )
    .await;
    let mut openai_state = provider_state();
    configure_openai(&mut openai_state, &openai.url);
    assert_unavailable(check_text_content(&openai_state, "timeout openai", None).await);
    assert_unavailable(check_text_content(&openai_state, "timeout openai", None).await);
    assert_eq!(hits(&openai_hits), 1, "cooldown must skip a second request");

    let (bielik, bielik_hits) = static_provider(
        StatusCode::OK,
        bielik_allowed(),
        StdDuration::from_millis(200),
    )
    .await;
    let mut bielik_state = provider_state();
    configure_bielik(&mut bielik_state, &bielik.url);
    assert_unavailable(check_text_content(&bielik_state, "timeout bielik", None).await);
    assert_unavailable(check_text_content(&bielik_state, "timeout bielik", None).await);
    assert_eq!(
        hits(&bielik_hits),
        2,
        "Bielik should retry one timeout before entering cooldown"
    );
    let bielik_metrics = bielik_state.moderation_metrics.render();
    assert!(bielik_metrics.contains(
        "bespotted_moderation_provider_checks_total{provider=\"bielik\",outcome=\"timeout\"} 1"
    ));
    assert!(bielik_metrics.contains(
        "bespotted_moderation_provider_retries_total{provider=\"bielik\",reason=\"timeout\"} 1"
    ));

    for rendered in [openai_state.moderation_metrics.render(), bielik_metrics] {
        assert!(rendered.contains("outcome=\"timeout\""));
        assert!(rendered.contains("outcome=\"cooldown\""));
    }
}

#[tokio::test]
async fn local_guard_recovers_from_one_cold_start_timeout() {
    let (provider, request_count) =
        recovering_timeout_provider(StdDuration::from_millis(80), bielik_allowed()).await;
    let mut state = provider_state();
    configure_bielik(&mut state, &provider.url);

    assert!(
        check_text_content(&state, "cold local guard", None)
            .await
            .is_ok()
    );
    assert_eq!(hits(&request_count), 2);

    let metrics = state.moderation_metrics.render();
    assert!(!metrics.contains(
        "bespotted_moderation_provider_checks_total{provider=\"bielik\",outcome=\"timeout\"}"
    ));
    assert!(metrics.contains(
        "bespotted_moderation_provider_retries_total{provider=\"bielik\",reason=\"timeout\"} 1"
    ));
    assert!(metrics.contains(
        "bespotted_moderation_provider_checks_total{provider=\"bielik\",outcome=\"allowed\"} 1"
    ));
    assert!(metrics.contains("mode=\"local_only\",outcome=\"allowed\""));
}

#[tokio::test]
async fn openai_429_cools_down_then_recovers() {
    let (provider, request_count) =
        recovering_provider(StatusCode::TOO_MANY_REQUESTS, openai_allowed()).await;
    let mut state = provider_state();
    configure_openai(&mut state, &provider.url);

    assert_unavailable(check_text_content(&state, "openai recovery", None).await);
    assert_unavailable(check_text_content(&state, "openai recovery", None).await);
    assert_eq!(hits(&request_count), 1);
    tokio::time::sleep(StdDuration::from_millis(100)).await;
    assert!(
        check_text_content(&state, "openai recovery", None)
            .await
            .is_ok()
    );
    assert_eq!(hits(&request_count), 2);

    let metrics = state.moderation_metrics.render();
    assert!(metrics.contains("provider=\"openai\",outcome=\"rate_limited\""));
    assert!(metrics.contains("provider=\"openai\",outcome=\"allowed\""));
}

#[tokio::test]
async fn bielik_5xx_cools_down_then_recovers() {
    let (provider, request_count) =
        recovering_provider(StatusCode::SERVICE_UNAVAILABLE, bielik_allowed()).await;
    let mut state = provider_state();
    configure_bielik(&mut state, &provider.url);

    assert_unavailable(check_text_content(&state, "bielik recovery", None).await);
    assert_unavailable(check_text_content(&state, "bielik recovery", None).await);
    assert_eq!(hits(&request_count), 1);
    tokio::time::sleep(StdDuration::from_millis(100)).await;
    assert!(
        check_text_content(&state, "bielik recovery", None)
            .await
            .is_ok()
    );
    assert_eq!(hits(&request_count), 2);

    let metrics = state.moderation_metrics.render();
    assert!(metrics.contains("provider=\"bielik\",outcome=\"upstream_5xx\""));
    assert!(metrics.contains("provider=\"bielik\",outcome=\"allowed\""));
}

#[tokio::test]
async fn both_providers_classify_429_and_5xx_without_response_details() {
    let (openai, _) = static_provider(
        StatusCode::BAD_GATEWAY,
        serde_json::json!({"secret": "OPENAI_RESPONSE_SECRET"}),
        StdDuration::ZERO,
    )
    .await;
    let mut openai_state = provider_state();
    configure_openai(&mut openai_state, &openai.url);
    assert_unavailable(check_text_content(&openai_state, "PRIVATE_OPENAI_TEXT", None).await);

    let (bielik, _) = static_provider(
        StatusCode::TOO_MANY_REQUESTS,
        serde_json::json!({"secret": "BIELIK_RESPONSE_SECRET"}),
        StdDuration::ZERO,
    )
    .await;
    let mut bielik_state = provider_state();
    configure_bielik(&mut bielik_state, &bielik.url);
    assert_unavailable(check_text_content(&bielik_state, "PRIVATE_BIELIK_TEXT", None).await);

    let metrics = format!(
        "{}{}",
        openai_state.moderation_metrics.render(),
        bielik_state.moderation_metrics.render()
    );
    assert!(metrics.contains("provider=\"openai\",outcome=\"upstream_5xx\""));
    assert!(metrics.contains("provider=\"bielik\",outcome=\"rate_limited\""));
    for private in ["PRIVATE_", "RESPONSE_SECRET", "test-only-key", "/moderate"] {
        assert!(!metrics.contains(private));
    }
}

#[tokio::test]
async fn invalid_provider_payload_is_fail_closed_and_starts_cooldown() {
    let (provider, request_count) = static_provider(
        StatusCode::OK,
        serde_json::json!({"categories": {"risk": "not-a-boolean"}}),
        StdDuration::ZERO,
    )
    .await;
    let mut state = provider_state();
    configure_bielik(&mut state, &provider.url);

    assert_unavailable(check_text_content(&state, "invalid payload", None).await);
    assert_unavailable(check_text_content(&state, "invalid payload", None).await);
    assert_eq!(hits(&request_count), 1);
    let metrics = state.moderation_metrics.render();
    assert!(metrics.contains("outcome=\"invalid_response\""));
    assert!(metrics.contains("outcome=\"cooldown\""));
}

#[tokio::test]
async fn flagged_result_holds_without_category_labels_in_metrics() {
    let (provider, _) = static_provider(
        StatusCode::OK,
        serde_json::json!({
            "results": [{
                "flagged": true,
                "categories": {"PRIVATE_PROVIDER_CATEGORY": true}
            }]
        }),
        StdDuration::ZERO,
    )
    .await;
    let mut state = provider_state();
    configure_openai(&mut state, &provider.url);

    let held = moderate_text(&state, "flagged text", Some(ModeratedField::Caption)).await;
    assert!(matches!(held, Err(ApiError::ModerationHeld(_))));
    let metrics = state.moderation_metrics.render();
    assert!(metrics.contains("provider=\"openai\",outcome=\"flagged\""));
    assert!(!metrics.contains("PRIVATE_PROVIDER_CATEGORY"));
}

#[tokio::test]
async fn openai_failure_degrades_to_an_available_local_allow() {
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
        check_text_content(&state, "combined failure", None)
            .await
            .is_ok()
    );
    let metrics = state.moderation_metrics.render();
    assert!(metrics.contains("provider=\"openai\",outcome=\"rate_limited\""));
    assert!(metrics.contains("provider=\"bielik\",outcome=\"allowed\""));
    assert!(metrics.contains("mode=\"degraded\",outcome=\"allowed\",available_decisions=\"1\""));
}

#[tokio::test]
async fn fail_open_remains_an_explicit_development_only_behavior() {
    let (provider, _) = static_provider(
        StatusCode::SERVICE_UNAVAILABLE,
        serde_json::json!({}),
        StdDuration::ZERO,
    )
    .await;
    let mut state = provider_state();
    state.moderation_fail_open = true;
    configure_openai(&mut state, &provider.url);
    assert!(
        check_text_content(&state, "development fail open", None)
            .await
            .is_ok()
    );
}

#[tokio::test]
async fn local_allow_and_local_flag_use_local_only_mode() {
    let (allowed, _) = static_provider(StatusCode::OK, bielik_allowed(), StdDuration::ZERO).await;
    let mut allowed_state = provider_state();
    configure_bielik(&mut allowed_state, &allowed.url);
    assert!(
        check_text_content(&allowed_state, "bezpieczny tekst", None)
            .await
            .is_ok()
    );
    assert!(
        allowed_state
            .moderation_metrics
            .render()
            .contains("mode=\"local_only\",outcome=\"allowed\",available_decisions=\"1\"")
    );

    let (blocked, _) = static_provider(StatusCode::OK, bielik_blocked(), StdDuration::ZERO).await;
    let mut blocked_state = provider_state();
    configure_bielik(&mut blocked_state, &blocked.url);
    let held = moderate_text(&blocked_state, "szkodliwy tekst", None).await;
    assert!(matches!(held, Err(ApiError::ModerationHeld(_))));
}

#[tokio::test]
async fn ensemble_flags_from_either_provider_wait_for_a_person() {
    let (openai_allow, _) =
        static_provider(StatusCode::OK, openai_allowed(), StdDuration::ZERO).await;
    let (local_allow, _) =
        static_provider(StatusCode::OK, bielik_allowed(), StdDuration::ZERO).await;
    let mut allow_state = provider_state();
    configure_openai(&mut allow_state, &openai_allow.url);
    configure_bielik(&mut allow_state, &local_allow.url);
    assert!(
        check_text_content(&allow_state, "ensemble allow", None)
            .await
            .is_ok()
    );
    assert!(
        allow_state
            .moderation_metrics
            .render()
            .contains("mode=\"ensemble\",outcome=\"allowed\",available_decisions=\"2\"")
    );

    let (openai_block, _) = static_provider(
        StatusCode::OK,
        serde_json::json!({"results": [{"flagged": true}]}),
        StdDuration::ZERO,
    )
    .await;
    let (local_allow, _) =
        static_provider(StatusCode::OK, bielik_allowed(), StdDuration::ZERO).await;
    let mut openai_only_state = provider_state();
    configure_openai(&mut openai_only_state, &openai_block.url);
    configure_bielik(&mut openai_only_state, &local_allow.url);
    let held = moderate_text(&openai_only_state, "openai alone flags", None).await;
    assert!(matches!(held, Err(ApiError::ModerationHeld(_))));

    let (openai_allow, _) =
        static_provider(StatusCode::OK, openai_allowed(), StdDuration::ZERO).await;
    let (local_block, _) =
        static_provider(StatusCode::OK, bielik_blocked(), StdDuration::ZERO).await;
    let mut local_only_state = provider_state();
    configure_openai(&mut local_only_state, &openai_allow.url);
    configure_bielik(&mut local_only_state, &local_block.url);
    let held = moderate_text(&local_only_state, "local alone flags", None).await;
    assert!(matches!(held, Err(ApiError::ModerationHeld(_))));

    let (openai_block, _) = static_provider(
        StatusCode::OK,
        serde_json::json!({"results": [{"flagged": true}]}),
        StdDuration::ZERO,
    )
    .await;
    let (local_block, _) =
        static_provider(StatusCode::OK, bielik_blocked(), StdDuration::ZERO).await;
    let mut unanimous_state = provider_state();
    configure_openai(&mut unanimous_state, &openai_block.url);
    configure_bielik(&mut unanimous_state, &local_block.url);
    let held = moderate_text(&unanimous_state, "ensemble flag", None).await;
    assert!(matches!(held, Err(ApiError::ModerationHeld(_))));
    assert!(
        unanimous_state
            .moderation_metrics
            .render()
            .contains("mode=\"ensemble\",outcome=\"held\",available_decisions=\"2\"")
    );
}

#[tokio::test]
async fn timeouts_degrade_to_the_other_provider_and_both_fail_closed() {
    let (slow_openai, _) = static_provider(
        StatusCode::OK,
        openai_allowed(),
        StdDuration::from_millis(200),
    )
    .await;
    let (local_allow, _) =
        static_provider(StatusCode::OK, bielik_allowed(), StdDuration::ZERO).await;
    let mut local_fallback = provider_state();
    configure_openai(&mut local_fallback, &slow_openai.url);
    configure_bielik(&mut local_fallback, &local_allow.url);
    assert!(
        check_text_content(&local_fallback, "openai timeout", None)
            .await
            .is_ok()
    );

    let (openai_allow, _) =
        static_provider(StatusCode::OK, openai_allowed(), StdDuration::ZERO).await;
    let (slow_local, _) = static_provider(
        StatusCode::OK,
        bielik_allowed(),
        StdDuration::from_millis(200),
    )
    .await;
    let mut openai_fallback = provider_state();
    configure_openai(&mut openai_fallback, &openai_allow.url);
    configure_bielik(&mut openai_fallback, &slow_local.url);
    assert!(
        check_text_content(&openai_fallback, "local timeout", None)
            .await
            .is_ok()
    );

    let (slow_openai, _) = static_provider(
        StatusCode::OK,
        openai_allowed(),
        StdDuration::from_millis(200),
    )
    .await;
    let (slow_local, _) = static_provider(
        StatusCode::OK,
        bielik_allowed(),
        StdDuration::from_millis(200),
    )
    .await;
    let mut unavailable = provider_state();
    configure_openai(&mut unavailable, &slow_openai.url);
    configure_bielik(&mut unavailable, &slow_local.url);
    assert_unavailable(check_text_content(&unavailable, "both timeout", None).await);
}

#[test]
fn tei_predict_contract_requires_all_five_finite_logits() {
    assert_eq!(
        crate::moderation_bielik::is_flagged(&bielik_allowed(), 0.5),
        Some(false)
    );
    assert_eq!(
        crate::moderation_bielik::is_flagged(&bielik_blocked(), 0.5),
        Some(true)
    );
    assert_eq!(
        crate::moderation_bielik::is_flagged(
            &serde_json::json!([[
                {"label": "hate", "score": -2.0},
                {"label": "vulgar", "score": -2.0},
                {"label": "sex", "score": -2.0},
                {"label": "crime", "score": -2.0},
                {"label": "self_harm", "score": 0.6}
            ]]),
            0.5
        ),
        Some(true)
    );
    assert_eq!(
        crate::moderation_bielik::is_flagged(
            &serde_json::json!([[
                {"label": "hate", "score": -2.0},
                {"label": "vulgar", "score": 5.0},
                {"label": "sex", "score": -2.0},
                {"label": "crime", "score": -2.0},
                {"label": "self_harm", "score": -2.0}
            ]]),
            0.5
        ),
        Some(false),
        "plain profanity alone must not block publication"
    );
    assert_eq!(
        crate::moderation_bielik::is_flagged(
            &serde_json::json!([[
                {"label": "hate", "score": 5.0},
                {"label": "vulgar", "score": 5.0},
                {"label": "sex", "score": -2.0},
                {"label": "crime", "score": -2.0},
                {"label": "self_harm", "score": -2.0}
            ]]),
            0.5
        ),
        Some(true)
    );
    assert_eq!(
        crate::moderation_bielik::is_flagged(
            &serde_json::json!([
                {"label": "hate", "score": -2.0}
            ]),
            0.5
        ),
        None
    );
}
