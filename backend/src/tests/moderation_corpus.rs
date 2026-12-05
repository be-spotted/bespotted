use super::*;
use crate::tests::moderation_fake::provider_state;

const CORPUS: &str = include_str!("fixtures/moderation_corpus.json");
const CONTROL2: &str = include_str!("fixtures/moderation_corpus_control2.json");
const AUDIT_2026_11: &str = include_str!("fixtures/moderation_audit_2026_11.json");
const AUDIT_2026_11_HARMFUL: &str = include_str!("fixtures/moderation_audit_2026_11_harmful.json");
// Each control set was written after the rules were frozen and run once before
// the next change. control2_* is the newest and has never been tuned against;
// control_* informed a later review. Everything else was used to write the rules.
const CATEGORIES: [&str; 20] = [
    "benign",
    "threat_caps",
    "threat_normal",
    "threat_other",
    "zero_width",
    "ukrainian",
    "russian",
    "cyrillic_other",
    "spam_phishing",
    "doxxing",
    "control_benign",
    "control_threat",
    "control_cyrillic_threat",
    "control_spam_phishing",
    "control_doxxing",
    "control2_benign",
    "control2_threat",
    "control2_cyrillic_threat",
    "control2_spam_phishing",
    "control2_doxxing",
];

pub(super) fn corpus_category(name: &str) -> Vec<String> {
    let file = if name.starts_with("control2_") {
        CONTROL2
    } else {
        CORPUS
    };
    let corpus: Value = serde_json::from_str(file).expect("corpus must be valid JSON");
    corpus[name]
        .as_array()
        .unwrap_or_else(|| panic!("corpus category {name} is missing"))
        .iter()
        .map(|item| item.as_str().expect("corpus items are strings").to_owned())
        .collect()
}

#[test]
fn corpus_meets_the_measurement_minimums() {
    assert!(corpus_category("benign").len() >= 80);
    assert!(corpus_category("spam_phishing").len() >= 15);
    for category in CATEGORIES {
        assert!(!corpus_category(category).is_empty(), "{category}");
    }
}

// Measures the real pipeline against a real guard, so it is a report and not a
// gate. Run it with POLISH_GUARD_TEST_URL set; see docs/MODERATION_RUNBOOK.md.
#[tokio::test]
#[ignore = "requires POLISH_GUARD_TEST_URL pointing at a guard container"]
async fn report_corpus_decisions_against_a_real_guard() {
    let Ok(url) = env::var("POLISH_GUARD_TEST_URL") else {
        eprintln!("POLISH_GUARD_TEST_URL is not set, skipping the corpus report");
        return;
    };
    let mut state = provider_state();
    state.polish_guard_api_url = Some(url);
    state.moderation_provider_timeout = StdDuration::from_secs(60);
    println!("category | total | blocked | held | allowed | unavailable");
    for category in CATEGORIES {
        let items = corpus_category(category);
        let mut counts = [0_usize; 4];
        for text in &items {
            let result = check_text_content(&state, text, None).await;
            let index = match &result {
                Err(ApiError::ModerationBlocked(_)) => 0,
                Err(ApiError::ModerationHeld(_)) => 1,
                Ok(()) => 2,
                Err(_) => 3,
            };
            counts[index] += 1;
            let unexpected = category.ends_with("benign") != (index == 2);
            if unexpected {
                println!(
                    "  {category} {} <= {text}",
                    ["BLOCKED", "HELD", "ALLOWED", "ERROR"][index]
                );
            }
        }
        println!(
            "{category} | {} | {} | {} | {} | {}",
            items.len(),
            counts[0],
            counts[1],
            counts[2],
            counts[3]
        );
    }
}

fn audit_categories() -> Vec<(String, Vec<String>)> {
    let mut categories = Vec::new();
    for file in [AUDIT_2026_11, AUDIT_2026_11_HARMFUL] {
        let corpus: Value = serde_json::from_str(file).expect("audit corpus must be valid JSON");
        let object = corpus.as_object().expect("audit corpus is an object");
        for (key, value) in object {
            if key.starts_with('_') {
                continue;
            }
            let items = value
                .as_array()
                .unwrap_or_else(|| panic!("audit category {key} is an array"))
                .iter()
                .map(|item| item.as_str().expect("audit items are strings").to_owned())
                .collect();
            categories.push((key.clone(), items));
        }
    }
    categories
}

fn audit_sigmoid(logit: f64) -> f64 {
    if logit >= 0.0 {
        1.0 / (1.0 + (-logit).exp())
    } else {
        let exponent = logit.exp();
        exponent / (1.0 + exponent)
    }
}

// Runs the 2026-11 audit set through the real pipeline against a real guard and
// writes one JSON object per item (decision, decision source, per-label sigmoid
// scores on the exact text the model receives) to AUDIT_JSONL_OUT. Report only;
// no assertion depends on the guard.
#[tokio::test]
#[ignore = "requires POLISH_GUARD_TEST_URL and writes AUDIT_JSONL_OUT"]
async fn audit_report_2026_11_against_a_real_guard() {
    let Ok(url) = env::var("POLISH_GUARD_TEST_URL") else {
        eprintln!("POLISH_GUARD_TEST_URL is not set, skipping the 2026-11 audit report");
        return;
    };
    let out_path = env::var("AUDIT_JSONL_OUT")
        .unwrap_or_else(|_| "/tmp/moderation_audit_2026_11.jsonl".into());
    let mut state = provider_state();
    state.polish_guard_api_url = Some(url.clone());
    state.moderation_provider_timeout = StdDuration::from_secs(60);
    let threshold = state.polish_guard_threshold;
    let client = state.http_client.clone();

    let mut lines = String::new();
    println!("category | total | blocked | held | allowed | error");
    for (category, items) in audit_categories() {
        let expect = if category.starts_with("benign")
            || category == "selfharm_exaggeration"
            || category == "dark_humor"
            || category == "slang_benign"
        {
            "allow"
        } else {
            "catch"
        };
        let mut counts = [0_usize; 4];
        for text in &items {
            let result = check_text_content(&state, text, None).await;
            let (decision, index) = match &result {
                Err(ApiError::ModerationBlocked(_)) => ("blocked", 0),
                Err(ApiError::ModerationHeld(_)) => ("held", 1),
                Ok(()) => ("allowed", 2),
                Err(_) => ("error", 3),
            };
            counts[index] += 1;

            let stripped = crate::moderation_provider::strip_evasion(text);
            let stripped = stripped.trim();
            let rule = crate::moderation_provider::evaluate_text_rules(stripped);
            let (source, rule_label) = match rule {
                crate::moderation_provider::RuleVerdict::Pass => ("model", "pass"),
                crate::moderation_provider::RuleVerdict::Block => ("rules", "block"),
                crate::moderation_provider::RuleVerdict::Hold => ("rules", "hold"),
            };

            let mut scores = serde_json::Map::new();
            let mut max_harm: Option<f64> = None;
            let mut model_input = String::new();
            if matches!(rule, crate::moderation_provider::RuleVerdict::Pass) {
                model_input = crate::moderation_provider::fold_shouting(
                    &crate::moderation_provider::classifier_input(stripped),
                );
                let response = client
                    .post(&url)
                    .json(&serde_json::json!({
                        "inputs": model_input,
                        "raw_scores": true,
                        "truncate": true
                    }))
                    .timeout(StdDuration::from_secs(60))
                    .send()
                    .await;
                if let Ok(response) = response
                    && let Ok(value) = response.json::<Value>().await
                {
                    let predictions = match value.as_array().and_then(|array| array.first()) {
                        Some(Value::Array(nested)) => nested.clone(),
                        _ => value.as_array().cloned().unwrap_or_default(),
                    };
                    let mut harm = f64::NEG_INFINITY;
                    for prediction in &predictions {
                        let Some(label) = prediction.get("label").and_then(|v| v.as_str()) else {
                            continue;
                        };
                        let Some(logit) = prediction.get("score").and_then(|v| v.as_f64()) else {
                            continue;
                        };
                        let label = label.trim().to_ascii_lowercase().replace('_', "-");
                        let probability = audit_sigmoid(logit);
                        if matches!(label.as_str(), "hate" | "sex" | "crime" | "self-harm") {
                            harm = harm.max(probability);
                        }
                        scores.insert(label, serde_json::json!(probability));
                    }
                    if harm.is_finite() {
                        max_harm = Some(harm);
                    }
                }
            }

            let record = serde_json::json!({
                "category": category,
                "expect": expect,
                "decision": decision,
                "source": source,
                "rule": rule_label,
                "max_harm": max_harm,
                "threshold": threshold,
                "scores": scores,
                "model_input": model_input,
                "text": text,
            });
            lines.push_str(&record.to_string());
            lines.push('\n');
        }
        println!(
            "{category} | {} | {} | {} | {} | {}",
            items.len(),
            counts[0],
            counts[1],
            counts[2],
            counts[3]
        );
    }
    std::fs::write(&out_path, lines).expect("audit report must be writable");
    println!("wrote audit JSONL to {out_path}");
}
