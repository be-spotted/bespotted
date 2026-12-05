use crate::*;

pub(crate) async fn check(state: &AppState, endpoint: &str, text: &str) -> ProviderCheck {
    let model = &state.polish_guard_model;
    let cache_key = moderation_cache_key("bielik", model, text);
    execute_provider_check(
        state,
        ModerationProvider::Bielik,
        cache_key,
        request_decision(state, endpoint, text),
    )
    .await
}

async fn request_decision(
    state: &AppState,
    endpoint: &str,
    text: &str,
) -> Result<ModerationDecision, ModerationFailure> {
    let first_result = request_decision_once(state, endpoint, text).await;
    if matches!(
        first_result,
        Err(ModerationFailure(ModerationOutcome::Timeout))
    ) {
        state
            .moderation_metrics
            .increment_retry(ModerationProvider::Bielik, ModerationOutcome::Timeout);
        tracing::warn!(
            provider = ModerationProvider::Bielik.label(),
            "Retrying local moderation provider after timeout"
        );
        return request_decision_once(state, endpoint, text).await;
    }
    first_result
}

async fn request_decision_once(
    state: &AppState,
    endpoint: &str,
    text: &str,
) -> Result<ModerationDecision, ModerationFailure> {
    let response = state
        .http_client
        .post(endpoint)
        .json(&serde_json::json!({
            "inputs": text,
            "raw_scores": true,
            "truncate": true
        }))
        .timeout(state.moderation_provider_timeout)
        .send()
        .await
        .map_err(|error| ModerationFailure::from_request(&error))?;
    if !response.status().is_success() {
        return Err(ModerationFailure::from_status(response.status().as_u16()));
    }
    let payload = response
        .json::<Value>()
        .await
        .map_err(|_| ModerationFailure(ModerationOutcome::InvalidResponse))?;
    record_guard_payload(&payload);
    match evaluate(&payload, state.polish_guard_threshold) {
        Some(verdict) if verdict.flagged => Ok(ModerationDecision::Blocked(verdict.severity())),
        Some(_) => Ok(ModerationDecision::Allowed),
        None => Err(ModerationFailure(ModerationOutcome::InvalidResponse)),
    }
}

pub(crate) const VULGAR_ATTACK_HATE_FLOOR: f64 = 0.30;

struct BielikVerdict {
    flagged: bool,
    // Of Bielik's coarse labels, only `self-harm` next to another harm blocks.
    // Its other labels (hate, sex, crime) cannot tell a threat from an insult,
    // so they hold the text for a person.
    self_harm: bool,
    other_harm: bool,
    /// Crime is the only label that fired.
    crime_only: bool,
}

impl BielikVerdict {
    /// Self-harm alone is published with an operator alert: the guard cannot tell
    /// "kolokwium mnie zabije" from a crisis. Next to hate it is a push to harm
    /// someone else ("niech się powiesi") and blocks.
    fn severity(&self) -> BlockSeverity {
        match (self.self_harm, self.other_harm) {
            (true, false) => BlockSeverity::SelfHarm,
            (true, true) => BlockSeverity::Safety,
            _ if self.crime_only => BlockSeverity::Crime,
            _ => BlockSeverity::Standard,
        }
    }
}

#[cfg(test)]
pub(crate) fn severity_of(payload: &Value, threshold: f64) -> Option<BlockSeverity> {
    evaluate(payload, threshold).map(|verdict| verdict.severity())
}

#[cfg(test)]
pub(crate) fn is_flagged(payload: &Value, threshold: f64) -> Option<bool> {
    evaluate(payload, threshold).map(|verdict| verdict.flagged)
}

fn evaluate(payload: &Value, threshold: f64) -> Option<BielikVerdict> {
    let values = payload.as_array()?;
    let predictions = match values.first() {
        Some(Value::Array(nested)) => nested,
        _ => values,
    };
    let mut labels = std::collections::HashSet::new();
    let mut flagged = false;
    let mut self_harm = false;
    let mut other_harm = false;
    let mut fired_labels = 0;
    let mut crime = false;
    let mut vulgar = false;
    let mut hate_probability = 0.0;
    for prediction in predictions {
        let label = prediction
            .get("label")?
            .as_str()?
            .trim()
            .to_ascii_lowercase();
        let label = label.replace('_', "-");
        if !matches!(
            label.as_str(),
            "hate" | "vulgar" | "sex" | "crime" | "self-harm"
        ) {
            return None;
        }
        let logit = prediction.get("score")?.as_f64()?;
        if !logit.is_finite() {
            return None;
        }
        // Plain profanity ("vulgar") is not a publication gate on its own: jokes
        // and mild swearing stay. Harm labels remain votes.
        let probability = sigmoid(logit);
        if label == "vulgar" {
            vulgar = probability >= threshold;
        } else {
            if label == "hate" {
                hate_probability = probability;
            }
            let fired = probability >= threshold;
            flagged |= fired;
            if fired {
                fired_labels += 1;
                crime |= label == "crime";
                if label == "self-harm" {
                    self_harm = true;
                } else {
                    other_harm = true;
                }
            }
        }
        if !labels.insert(label) {
            return None;
        }
    }
    // Swearing aimed at someone ("jebać Kowalskiego") scores high on vulgar and
    // only part of the way on hate, while "kurwa, ale kolejka" stays near zero
    // on hate. Measured on production text on 2026-11-10.
    // Not next to self-harm: "jebać to wszystko, nie chcę żyć" stays a
    // crisis post that publishes with its alert, not a block.
    if vulgar && !self_harm && hate_probability >= VULGAR_ATTACK_HATE_FLOOR {
        flagged = true;
        other_harm = true;
        fired_labels += 1;
    }
    (labels.len() == 5).then_some(BielikVerdict {
        flagged,
        self_harm,
        other_harm,
        crime_only: crime && fired_labels == 1,
    })
}

pub(crate) fn sigmoid(logit: f64) -> f64 {
    if logit >= 0.0 {
        1.0 / (1.0 + (-logit).exp())
    } else {
        let exponent = logit.exp();
        exponent / (1.0 + exponent)
    }
}
