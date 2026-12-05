use std::env;

use crate::*;
use axum::http::HeaderValue;

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct RuntimeFeatureConfig {
    pub(crate) feedback_enabled: bool,
    pub(crate) spot_creation_enabled: bool,
    /// Private messages stay off until the operator turns them on.
    pub(crate) direct_messages_enabled: bool,
}

impl Default for RuntimeFeatureConfig {
    fn default() -> Self {
        Self {
            feedback_enabled: true,
            spot_creation_enabled: true,
            direct_messages_enabled: false,
        }
    }
}

impl RuntimeFeatureConfig {
    pub(crate) fn from_env() -> Result<Self> {
        Ok(Self {
            feedback_enabled: strict_env_switch("FEEDBACK_ENABLED", true)?,
            spot_creation_enabled: strict_env_switch("SPOT_CREATION_ENABLED", true)?,
            direct_messages_enabled: strict_env_switch("DIRECT_MESSAGES_ENABLED", false)?,
        })
    }
}

fn strict_env_switch(name: &str, default: bool) -> Result<bool> {
    match env::var(name) {
        Ok(value) => match value.trim() {
            "true" => Ok(true),
            "false" => Ok(false),
            _ => anyhow::bail!("{name} must be exactly true or false"),
        },
        Err(env::VarError::NotPresent) => Ok(default),
        Err(error) => Err(error.into()),
    }
}

pub(crate) fn require_feature_enabled(enabled: bool, message: &str) -> Result<(), ApiError> {
    enabled
        .then_some(())
        .ok_or_else(|| ApiError::FeatureDisabled(message.to_owned()))
}

/// What a client may offer, next to the switches: a client that does not find
/// a field talks to an older backend and offers what that one accepted.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RuntimeConfigResponse {
    #[serde(flatten)]
    features: RuntimeFeatureConfig,
    max_spot_pictures: usize,
}

pub(crate) async fn get_runtime_config(State(state): State<AppState>) -> Response {
    let mut response = Json(RuntimeConfigResponse {
        features: state.runtime_features,
        max_spot_pictures: MAX_SPOT_PICTURES,
    })
    .into_response();
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response.headers_mut().insert(
        header::X_CONTENT_TYPE_OPTIONS,
        HeaderValue::from_static("nosniff"),
    );
    response
}
