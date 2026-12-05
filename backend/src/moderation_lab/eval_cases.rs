use super::{DryRunInput, SubmissionKind, WatchCase};
use crate::*;

// The cases `tests/moderation_eval.rs` runs, compiled in so the panel and the
// test always measure the same texts.
const FIXTURES: [(&str, &str); 3] = [
    (
        "dev_1",
        include_str!("../tests/fixtures/moderation_legal_eval/dev_1.jsonl"),
    ),
    (
        "dev_2",
        include_str!("../tests/fixtures/moderation_legal_eval/dev_2.jsonl"),
    ),
    (
        "exam",
        include_str!("../tests/fixtures/moderation_legal_eval/exam.jsonl"),
    ),
];

pub(crate) const WATCH_SOURCE: &str = "watch";
const WATCH_ID_PREFIX: &str = "watch-";

#[derive(Clone, Debug)]
pub(crate) struct EvalCase {
    pub(crate) id: String,
    pub(crate) source: &'static str,
    pub(crate) category: String,
    pub(crate) expect_stop: bool,
    pub(crate) input: DryRunInput,
}

/// Every fixture line as a signed post caption, the context the eval test uses.
pub(crate) fn fixture_cases() -> Vec<EvalCase> {
    FIXTURES
        .iter()
        .flat_map(|(source, file)| {
            file.lines().filter_map(move |line| {
                let item: Value = serde_json::from_str(line).ok()?;
                Some(EvalCase {
                    id: item["id"].as_str()?.to_owned(),
                    source,
                    category: item["category"].as_str()?.to_owned(),
                    expect_stop: item["expect"].as_str()? == "stop",
                    input: DryRunInput::signed_spot(item["text"].as_str()?),
                })
            })
        })
        .collect()
}

pub(crate) fn watch_eval_case(case: &WatchCase) -> EvalCase {
    EvalCase {
        id: format!("{WATCH_ID_PREFIX}{}", case.id),
        source: WATCH_SOURCE,
        category: WATCH_SOURCE.to_owned(),
        expect_stop: case.expect == "stop",
        input: DryRunInput {
            kind: if case.kind == "reply" {
                SubmissionKind::Reply
            } else {
                SubmissionKind::Spot
            },
            anonymous: case.anonymous,
            text: case.text.clone(),
            topics: String::new(),
            meetup_at: None,
        },
    }
}

/// The text of a case id in a stored run, looked up instead of stored with
/// the run, so a deleted watch case leaves no copy behind.
pub(crate) fn case_texts(watch: &[WatchCase]) -> HashMap<String, String> {
    let mut texts: HashMap<String, String> = fixture_cases()
        .into_iter()
        .map(|case| (case.id, case.input.text))
        .collect();
    texts.extend(
        watch
            .iter()
            .map(|case| (format!("{WATCH_ID_PREFIX}{}", case.id), case.text.clone())),
    );
    texts
}
