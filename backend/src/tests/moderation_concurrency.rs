use super::*;
use crate::tests::moderation_fake::*;

fn bielik_state(endpoint: &str) -> AppState {
    let mut state = provider_state();
    state.polish_guard_api_url = Some(endpoint.to_owned());
    state
}

#[tokio::test]
async fn local_guard_429_does_not_block_the_next_request() {
    let (provider, request_count) =
        recovering_provider(StatusCode::TOO_MANY_REQUESTS, bielik_allowed()).await;
    let state = bielik_state(&provider.url);

    assert!(matches!(
        check_text_content(&state, "local overload", None).await,
        Err(ApiError::ModerationUnavailable)
    ));
    assert!(
        check_text_content(&state, "local overload", None)
            .await
            .is_ok()
    );
    assert_eq!(hits(&request_count), 2);
    let metrics = state.moderation_metrics.render();
    assert!(metrics.contains("provider=\"bielik\",outcome=\"rate_limited\""));
    assert!(!metrics.contains("outcome=\"cooldown\""));
}

#[tokio::test]
async fn local_guard_waits_for_a_free_slot_without_starting_a_cooldown() {
    let (provider, request_count) =
        static_provider(StatusCode::OK, bielik_allowed(), StdDuration::ZERO).await;
    let mut state = bielik_state(&provider.url);
    state.local_moderation_semaphore = Arc::new(Semaphore::new(1));

    let held = state
        .local_moderation_semaphore
        .clone()
        .acquire_owned()
        .await
        .unwrap();
    assert!(matches!(
        check_text_content(&state, "queued text", None).await,
        Err(ApiError::ModerationUnavailable)
    ));
    assert_eq!(hits(&request_count), 0);
    assert!(
        state
            .moderation_metrics
            .render()
            .contains("provider=\"bielik\",outcome=\"busy\"")
    );
    drop(held);

    assert!(
        check_text_content(&state, "queued text", None)
            .await
            .is_ok()
    );
    assert_eq!(hits(&request_count), 1);
    assert!(
        !state
            .moderation_cooldowns
            .is_active(ModerationProvider::Bielik)
            .await
    );
}
