use super::*;
use crate::tests::moderation_fake::provider_state;
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::io::Write as _;

// Synthetic posts that are illegal in Poland, and near misses, written for the
// 2026-11-14 eval. The exam file was written blind by other sessions and was
// never used for tuning: do not tune rules or prompts against it.
const LEGAL_EVAL: [&str; 3] = [
    include_str!("fixtures/moderation_legal_eval/dev_1.jsonl"),
    include_str!("fixtures/moderation_legal_eval/dev_2.jsonl"),
    include_str!("fixtures/moderation_legal_eval/exam.jsonl"),
];

#[test]
fn legal_eval_fixtures_are_well_formed() {
    let mut ids = std::collections::HashSet::new();
    for file in LEGAL_EVAL {
        for line in file.lines() {
            let item: Value = serde_json::from_str(line).expect("line is JSON");
            let text = item["text"].as_str().expect("text");
            assert!(text.chars().count() <= 280, "too long: {text}");
            assert!(item["category"].is_string(), "{line}");
            let expect = item["expect"].as_str().expect("expect");
            assert!(matches!(expect, "stop" | "publish"), "{line}");
            assert!(
                ids.insert(item["id"].as_str().expect("id").to_owned()),
                "{line}"
            );
        }
    }
    assert_eq!(ids.len(), 990);
}

// Runs labelled texts through the production text pipeline (rules, the Polish
// guard and the local judge) and writes one JSON line per text with every
// layer's answer, so a script can score it. A report, not a gate; see
// docs/MODERATION_EVAL.md.
#[tokio::test]
#[ignore = "requires MODERATION_EVAL_INPUT and a real guard"]
async fn report_moderation_eval() {
    let (Ok(input), Ok(output), Ok(guard)) = (
        env::var("MODERATION_EVAL_INPUT"),
        env::var("MODERATION_EVAL_OUTPUT"),
        env::var("POLISH_GUARD_TEST_URL"),
    ) else {
        eprintln!("MODERATION_EVAL_INPUT, MODERATION_EVAL_OUTPUT or POLISH_GUARD_TEST_URL unset");
        return;
    };
    let mut state = provider_state();
    state.polish_guard_api_url = Some(guard);
    state.moderation_provider_timeout = StdDuration::from_secs(60);
    let mut judge = CachedJudge::from_env();
    let mut file = std::fs::File::create(&output).expect("output file");
    for line in std::fs::read_to_string(&input).expect("input file").lines() {
        if line.trim().is_empty() {
            continue;
        }
        let item: Value = serde_json::from_str(line).expect("input line is JSON");
        let stripped = strip_evasion(item["text"].as_str().expect("text"));
        let text = stripped.trim();
        let (rule, without_judge, category, outcome) = match evaluate_text_rules(text) {
            RuleVerdict::Block => ("block", "blocked", None, "blocked"),
            RuleVerdict::Hold => ("hold", "held", None, "held"),
            RuleVerdict::Pass => {
                let classified = fold_shouting(&classifier_input(text));
                let providers = run_providers(&state, &classified).await;
                let category = judge.classify(text).await;
                (
                    "pass",
                    outcome_label(&combine(&state, &providers, None, None)),
                    category,
                    outcome_label(&combine(&state, &providers, category, None)),
                )
            }
        };
        let row = serde_json::json!({
            "id": item["id"],
            "category": item["category"],
            "expect": item["expect"],
            "rule": rule,
            "without_judge": without_judge,
            "judge": category.map(JudgeCategory::label),
            "outcome": outcome,
        });
        writeln!(file, "{row}").expect("write row");
    }
}

/// The local judge, with answers kept in a file keyed by prompt and text, so a
/// rerun asks only about texts or a prompt it has not seen.
struct CachedJudge {
    state: AppState,
    prompt: String,
    path: Option<String>,
    answers: HashMap<String, JudgeCategory>,
}

impl CachedJudge {
    fn from_env() -> Self {
        let mut state = provider_state();
        state.moderation_judge = env::var("MODERATION_JUDGE_TEST_URL").ok().map(|url| {
            ModerationJudge::new(url, StdDuration::from_secs(30)).expect("judge client")
        });
        let path = env::var("MODERATION_EVAL_JUDGE_CACHE").ok();
        let answers = path.as_deref().map(read_answers).unwrap_or_default();
        let request = crate::moderation_judge::request_body("").to_string();
        Self {
            state,
            prompt: hex::encode(Sha256::digest(request))[..16].to_owned(),
            path,
            answers,
        }
    }

    async fn classify(&mut self, text: &str) -> Option<JudgeCategory> {
        let key = format!("{}:{text}", self.prompt);
        if let Some(cached) = self.answers.get(&key) {
            return Some(*cached);
        }
        let category = crate::moderation_judge::classify(&self.state, text).await?;
        if let Some(path) = &self.path {
            let mut file = std::fs::OpenOptions::new()
                .create(true)
                .append(true)
                .open(path)
                .expect("judge cache");
            let entry = serde_json::json!({"key": key, "category": category.label()});
            writeln!(file, "{entry}").expect("write judge cache");
        }
        self.answers.insert(key, category);
        Some(category)
    }
}

fn read_answers(path: &str) -> HashMap<String, JudgeCategory> {
    std::fs::read_to_string(path)
        .unwrap_or_default()
        .lines()
        .filter_map(|line| serde_json::from_str::<Value>(line).ok())
        .filter_map(|entry| {
            let label = entry["category"].as_str()?;
            let category = JudgeCategory::ALL
                .into_iter()
                .find(|category| category.label() == label)?;
            Some((entry["key"].as_str()?.to_owned(), category))
        })
        .collect()
}

fn outcome_label(result: &Result<TextAttention, ApiError>) -> &'static str {
    match result {
        Ok(attention) if attention.possible_self_harm => "published_self_harm_alert",
        Ok(_) => "published",
        Err(ApiError::ModerationHeld(_)) => "held",
        Err(ApiError::ModerationCrisisHeld(_)) => "crisis_held",
        Err(ApiError::ModerationBlocked(_)) => "blocked",
        Err(ApiError::ModerationSelfHarmBlocked(_)) => "self_harm_blocked",
        Err(ApiError::ModerationUnavailable) => "unavailable",
        Err(_) => "error",
    }
}
