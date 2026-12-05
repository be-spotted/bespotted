use super::*;
use axum::body::to_bytes;

#[test]
fn operational_switches_default_to_existing_product_behavior() {
    assert_eq!(
        RuntimeFeatureConfig::default(),
        RuntimeFeatureConfig {
            feedback_enabled: true,
            spot_creation_enabled: true,
            direct_messages_enabled: false,
        }
    );
}

#[test]
fn disabled_operational_switch_returns_a_retryable_api_error() {
    let error = require_feature_enabled(false, "Feature paused").unwrap_err();
    assert!(matches!(error, ApiError::FeatureDisabled(message) if message == "Feature paused"));
}

#[tokio::test]
async fn runtime_config_response_is_public_shape_and_not_cached() {
    let db = PgPoolOptions::new()
        .connect_lazy("postgres://bespotted:test@127.0.0.1:9/bespotted")
        .unwrap();
    let mut state = test_state(db);
    state.runtime_features = RuntimeFeatureConfig {
        feedback_enabled: false,
        spot_creation_enabled: true,
        direct_messages_enabled: true,
    };

    let response = get_runtime_config(State(state)).await;
    assert_eq!(response.headers()[header::CACHE_CONTROL], "no-store");
    let bytes = to_bytes(response.into_body(), 4 * 1024).await.unwrap();
    let value: Value = serde_json::from_slice(&bytes).unwrap();
    assert_eq!(value["feedbackEnabled"], false);
    assert_eq!(value["spotCreationEnabled"], true);
    assert_eq!(value["directMessagesEnabled"], true);
    assert_eq!(value["maxSpotPictures"], 4);
}
