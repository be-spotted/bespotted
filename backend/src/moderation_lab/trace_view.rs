use super::dry_run::{FieldTrace, SubmissionTrace};
use crate::moderation_bielik::{VULGAR_ATTACK_HATE_FLOOR, sigmoid};
use crate::*;

/// The dry run as the panel shows it: each layer in order, then the decision
/// and the exact answer the author's app would get.
pub(crate) async fn submission_view(state: &AppState, submission: SubmissionTrace) -> Value {
    let fields = submission
        .fields
        .iter()
        .map(|field| field_view(state, field))
        .collect::<Vec<_>>();
    let author_answer = match submission.refusal {
        Some(error) => Some(author_answer(error).await),
        None => None,
    };
    serde_json::json!({
        "kind": submission.kind,
        "anonymous": submission.anonymous,
        "holdForJudge": submission.hold_for_judge,
        "fields": fields,
        "skippedFields": submission.skipped.iter().map(|field| field_label(*field)).collect::<Vec<_>>(),
        "decision": submission.decision,
        "decidedBy": submission.decided_by,
        "judgeMissed": submission.judge_missed,
        "authorAnswer": author_answer,
        "millis": submission.millis,
    })
}

fn field_view(state: &AppState, field: &FieldTrace) -> Value {
    let trace = &field.trace;
    let rules = trace.rules.map(|verdict| {
        let terms_rule = match &trace.result {
            Err(ApiError::ModerationBlocked(rejection)) if verdict == RuleVerdict::Block => {
                rejection.rule
            }
            _ => None,
        };
        serde_json::json!({
            "verdict": verdict_label(verdict),
            "fired": field.fired.iter().map(|(name, verdict)| serde_json::json!({
                "name": name,
                "verdict": verdict_label(*verdict),
            })).collect::<Vec<_>>(),
            "termsRule": terms_rule,
        })
    });
    let guard = trace.guard.as_ref().map(|guard| {
        serde_json::json!({
            "classified": guard.classified,
            "millis": guard.millis,
            "openai": guard.checks.openai.as_ref().map(check_view),
            "local": guard.checks.local.as_ref().map(check_view),
            "scores": guard.payload.as_ref().map(|payload| guard_scores(payload, state.polish_guard_threshold)),
            "threshold": state.polish_guard_threshold,
            "vulgarHateFloor": VULGAR_ATTACK_HATE_FLOOR,
            "model": state.polish_guard_model,
        })
    });
    let judge = trace.judge.map(|judge| {
        let (outcome, category) = match judge.answer {
            Ok(category) => ("answered", Some(category)),
            Err(outcome) => (outcome.label(), None),
        };
        serde_json::json!({
            "outcome": outcome,
            "category": category.map(JudgeCategory::label),
            "holds": category.map(JudgeCategory::holds),
            "millis": judge.millis,
            "cached": judge.cached,
        })
    });
    serde_json::json!({
        "field": field_label(field.field),
        "checkedText": trace.checked,
        "rules": rules,
        "guard": guard,
        "judge": judge,
        "judgeConfigured": state.moderation_judge.is_some(),
        "withoutJudge": field.without_judge,
        "result": super::Decision::of_text(&trace.result),
    })
}

fn check_view(check: &ProviderCheck) -> Value {
    match check {
        Ok(ModerationDecision::Allowed) => serde_json::json!({"outcome": "allowed"}),
        Ok(ModerationDecision::Blocked(severity)) => serde_json::json!({
            "outcome": "flagged",
            "severity": severity_label(*severity),
        }),
        Err(failure) => serde_json::json!({"outcome": failure.0.label()}),
    }
}

/// The guard's labels as probabilities, with whether each crossed the threshold.
fn guard_scores(payload: &Value, threshold: f64) -> Vec<Value> {
    let predictions = match payload.as_array().and_then(|values| values.first()) {
        Some(Value::Array(nested)) => nested.clone(),
        _ => payload.as_array().cloned().unwrap_or_default(),
    };
    predictions
        .iter()
        .filter_map(|prediction| {
            let label = prediction.get("label")?.as_str()?.to_ascii_lowercase();
            let probability = sigmoid(prediction.get("score")?.as_f64()?);
            Some(serde_json::json!({
                "label": label.replace('_', "-"),
                "probability": (probability * 1000.0).round() / 1000.0,
                "overThreshold": probability >= threshold,
            }))
        })
        .collect()
}

const fn severity_label(severity: BlockSeverity) -> &'static str {
    match severity {
        BlockSeverity::Safety => "safety",
        BlockSeverity::Hold => "hold",
        BlockSeverity::Alert => "alert",
        BlockSeverity::Crime => "crime",
        BlockSeverity::SelfHarm => "self_harm",
        BlockSeverity::Standard => "standard",
    }
}

const fn verdict_label(verdict: RuleVerdict) -> &'static str {
    match verdict {
        RuleVerdict::Pass => "pass",
        RuleVerdict::Hold => "hold",
        RuleVerdict::Block => "block",
    }
}

fn field_label(field: Option<ModeratedField>) -> &'static str {
    match field {
        Some(ModeratedField::Caption) => "caption",
        Some(ModeratedField::Topics) => "topics",
        Some(ModeratedField::MeetupAt) => "meetupAt",
        Some(ModeratedField::Profile) => "profile",
        Some(ModeratedField::Media) => "media",
        None => "body",
    }
}

/// The response the publish route sends for this refusal, read back from the
/// same `IntoResponse` the route uses.
pub(super) async fn author_answer(error: ApiError) -> Value {
    let response = error.into_response();
    let status = response.status().as_u16();
    let body = axum::body::to_bytes(response.into_body(), 64 * 1024)
        .await
        .ok()
        .and_then(|bytes| serde_json::from_slice::<Value>(&bytes).ok())
        .unwrap_or(Value::Null);
    serde_json::json!({ "status": status, "body": body })
}
