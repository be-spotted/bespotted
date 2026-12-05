use crate::*;
use std::collections::HashMap;

// omni-moderation categories a single OpenAI flag acts on, because Bielik
// scores these near zero and would otherwise outvote a correct flag. Kept here
// because the names are OpenAI's; Bielik's equivalent lives in
// moderation_bielik.rs.
/// Talk about one's own self-harm, without instructions.
const SELF_HARM_ONLY: [&str; 2] = ["self-harm", "self-harm/intent"];

const HOLD_CATEGORIES: [&str; 1] = ["sexual/minors"];

const SAFETY_CATEGORIES: [&str; 3] = ["self-harm", "self-harm/intent", "self-harm/instructions"];

const ALERT_CATEGORIES: [&str; 4] = [
    "violence",
    "harassment/threatening",
    "hate/threatening",
    "illicit/violent",
];

#[derive(Debug, Deserialize)]
pub(crate) struct ModerationResponse {
    pub(crate) results: Vec<ModerationResult>,
}

#[derive(Clone, Debug, Deserialize)]
pub(crate) struct ModerationResult {
    pub(crate) flagged: bool,
    #[serde(default)]
    pub(crate) categories: HashMap<String, bool>,
    #[serde(default)]
    pub(crate) category_scores: HashMap<String, f64>,
    #[serde(default)]
    pub(crate) category_applied_input_types: HashMap<String, Vec<String>>,
}

/// Pictures are judged on scores, not only on the provider's own `flagged`:
/// on 2026-11-10 an explicit picture scored 0.38 on `sexual` and came back
/// `flagged: false`. A blocked picture is never stored, so a strict line costs
/// a wrongly refused photo, not a wrongly published one.
pub(crate) const IMAGE_SCORE_LIMITS: [(&str, f64); 6] = [
    ("sexual", 0.25),
    ("sexual/minors", 0.05),
    ("violence/graphic", 0.30),
    ("violence", 0.60),
    ("self-harm", 0.30),
    ("self-harm/instructions", 0.30),
];

/// What decided a picture: the provider's own flag on a category, or one of
/// our score limits.
#[derive(Clone, Debug, PartialEq)]
pub(crate) enum ImageDecider {
    ProviderFlag(Vec<String>),
    ScoreLimit {
        category: &'static str,
        score: f64,
        limit: f64,
    },
}

impl ModerationResult {
    #[cfg(test)]
    pub(crate) fn image_over_limit(&self) -> bool {
        self.first_over_limit().is_some()
    }

    fn first_over_limit(&self) -> Option<ImageDecider> {
        IMAGE_SCORE_LIMITS.iter().find_map(|(category, limit)| {
            let score = *self.category_scores.get(*category)?;
            (score >= *limit).then_some(ImageDecider::ScoreLimit {
                category,
                score,
                limit: *limit,
            })
        })
    }

    fn flagged_categories(&self) -> Vec<String> {
        let mut names: Vec<String> = self
            .categories
            .iter()
            .filter(|(_, active)| **active)
            .map(|(name, _)| name.clone())
            .collect();
        names.sort();
        names
    }
}

/// The decision on one picture's results, and what made it. The provider's
/// flag wins; otherwise the first score over its limit blocks.
pub(crate) fn image_verdict(
    results: &[ModerationResult],
) -> (ModerationDecision, Option<ImageDecider>) {
    if let Some(flagged) = results.iter().find(|result| result.flagged) {
        return (
            ModerationDecision::Blocked(flagged.block_severity()),
            Some(ImageDecider::ProviderFlag(flagged.flagged_categories())),
        );
    }
    match results.iter().find_map(ModerationResult::first_over_limit) {
        Some(decider) => (
            ModerationDecision::Blocked(BlockSeverity::Standard),
            Some(decider),
        ),
        None => (ModerationDecision::Allowed, None),
    }
}

impl ModerationResult {
    /// Self-harm talk alone is published with an operator alert. Instructions, or
    /// self-harm next to anything else (harassment telling someone to do it), block.
    /// Minors are held for a person; violent threats publish with an alert.
    pub(crate) fn block_severity(&self) -> BlockSeverity {
        let active: Vec<&str> = self
            .categories
            .iter()
            .filter(|(_, active)| **active)
            .map(|(name, _)| name.as_str())
            .collect();
        let any = |names: &[&str]| active.iter().any(|name| names.contains(name));
        if !active.is_empty() && active.iter().all(|name| SELF_HARM_ONLY.contains(name)) {
            BlockSeverity::SelfHarm
        } else if any(&HOLD_CATEGORIES) {
            BlockSeverity::Hold
        } else if any(&SAFETY_CATEGORIES) {
            BlockSeverity::Safety
        } else if any(&ALERT_CATEGORIES) {
            BlockSeverity::Alert
        } else {
            BlockSeverity::Standard
        }
    }
}

pub(crate) async fn check(state: &AppState, api_key: &str, text: &str) -> ProviderCheck {
    let cache_key = moderation_cache_key("openai", &state.openai_model, text);
    execute_provider_check(
        state,
        ModerationProvider::OpenAi,
        cache_key,
        request_decision(state, api_key, text),
    )
    .await
}

async fn request_decision(
    state: &AppState,
    api_key: &str,
    text: &str,
) -> Result<ModerationDecision, ModerationFailure> {
    let response = state
        .http_client
        .post(&state.openai_moderation_api_url)
        .bearer_auth(api_key)
        .json(&serde_json::json!({ "input": text, "model": state.openai_model }))
        .timeout(state.moderation_provider_timeout)
        .send()
        .await
        .map_err(|error| ModerationFailure::from_request(&error))?;
    if !response.status().is_success() {
        return Err(ModerationFailure::from_status(response.status().as_u16()));
    }
    let payload = response
        .json::<ModerationResponse>()
        .await
        .map_err(|_| ModerationFailure(ModerationOutcome::InvalidResponse))?;
    let result = payload
        .results
        .first()
        .ok_or(ModerationFailure(ModerationOutcome::InvalidResponse))?;
    if result.flagged {
        Ok(ModerationDecision::Blocked(result.block_severity()))
    } else {
        Ok(ModerationDecision::Allowed)
    }
}
