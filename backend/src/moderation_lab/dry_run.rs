use super::Decision;
use crate::routes::spot_creation::{holds_for_judge, spot_moderation_texts};
use crate::routes::spot_helpers::validate_spot_topics;
use crate::*;

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum SubmissionKind {
    Spot,
    Reply,
}

/// A post or reply as the author would send it. Nothing is stored.
#[derive(Clone, Debug)]
pub(crate) struct DryRunInput {
    pub(crate) kind: SubmissionKind,
    pub(crate) anonymous: bool,
    pub(crate) text: String,
    pub(crate) topics: String,
    pub(crate) meetup_at: Option<String>,
}

impl DryRunInput {
    pub(crate) fn signed_spot(text: &str) -> Self {
        Self {
            kind: SubmissionKind::Spot,
            anonymous: false,
            text: text.to_owned(),
            topics: String::new(),
            meetup_at: None,
        }
    }
}

pub(crate) struct FieldTrace {
    pub(crate) field: Option<ModeratedField>,
    pub(crate) trace: TextTrace,
    pub(crate) fired: Vec<(&'static str, RuleVerdict)>,
    /// The same guard answers without the judge's verdict.
    pub(crate) without_judge: Option<Decision>,
}

pub(crate) struct SubmissionTrace {
    pub(crate) kind: SubmissionKind,
    pub(crate) anonymous: bool,
    pub(crate) hold_for_judge: bool,
    pub(crate) fields: Vec<FieldTrace>,
    /// Texts not checked because an earlier one already stopped the post.
    pub(crate) skipped: Vec<Option<ModeratedField>>,
    pub(crate) decision: Decision,
    /// What the author would get back; `None` when the post is published.
    pub(crate) refusal: Option<ApiError>,
    /// The judge is configured and did not answer about a checked text.
    pub(crate) judge_missed: bool,
    pub(crate) decided_by: &'static str,
    pub(crate) millis: u64,
}

/// The publish path's checks for a new spot or reply, in its order and with its
/// functions, without its side effects: no case, alert, backlog entry or post.
/// The approved-text override of `check_text` is left out: it belongs to an
/// author, and the lab has none.
pub(crate) async fn dry_run_submission(
    state: &AppState,
    input: &DryRunInput,
    lab_judge: Option<&LabJudge>,
) -> SubmissionTrace {
    let started = Instant::now();
    let hold_for_judge =
        input.kind == SubmissionKind::Spot && holds_for_judge(state, input.anonymous);
    let mut submission = SubmissionTrace {
        kind: input.kind,
        anonymous: input.anonymous && input.kind == SubmissionKind::Spot,
        hold_for_judge,
        fields: Vec::new(),
        skipped: Vec::new(),
        decision: Decision::Published,
        refusal: None,
        judge_missed: false,
        decided_by: "none",
        millis: 0,
    };
    let texts = match validated_texts(input) {
        Ok(texts) => texts,
        Err(error) => {
            submission.decision = Decision::of_error(&error);
            submission.refusal = Some(error);
            submission.decided_by = "validation";
            submission.millis = elapsed_millis(started);
            return submission;
        }
    };
    let mut stopped = false;
    for (text, field) in texts {
        if stopped {
            submission.skipped.push(field);
            continue;
        }
        let trace = moderate_text_traced(state, &text, field, lab_judge).await;
        let without_judge = trace.guard.as_ref().map(|guard| {
            let words = crisis_without_judge(&trace.checked);
            Decision::of_text(&combine(state, &guard.checks, words, field))
        });
        let asked_judge = trace.judge.is_some_and(|judge| judge.answer.is_err());
        submission.judge_missed |= state.moderation_judge.is_some() && asked_judge;
        let fired = trace
            .rules
            .filter(|verdict| *verdict != RuleVerdict::Pass)
            .map(|_| fired_rules(&trace.checked))
            .unwrap_or_default();
        stopped = trace.result.is_err();
        submission.fields.push(FieldTrace {
            field,
            trace,
            fired,
            without_judge,
        });
    }
    settle(&mut submission);
    submission.millis = elapsed_millis(started);
    submission
}

type CheckedTexts = Vec<(String, Option<ModeratedField>)>;

/// The validation the routes run before moderation, with their messages.
fn validated_texts(input: &DryRunInput) -> Result<CheckedTexts, ApiError> {
    let text = input.text.trim().to_owned();
    if input.kind == SubmissionKind::Reply {
        if text.is_empty() || text.chars().count() > 280 {
            return Err(ApiError::BadRequest(
                "Odpowiedź musi mieć 1-280 znaków".into(),
            ));
        }
        ensure_human_text(&text, "Odpowiedź")?;
        return Ok(vec![(text, None)]);
    }
    if text.is_empty() || text.chars().count() > 280 {
        return Err(ApiError::BadRequest("Opis musi mieć 1-280 znaków".into()));
    }
    let topics = validate_spot_topics(input.topics.clone())?;
    let meetup_at = input
        .meetup_at
        .as_ref()
        .map(|value| value.trim().to_owned())
        .filter(|value| !value.is_empty())
        .filter(|value| value.chars().count() <= 200);
    ensure_human_text(&text, "Opis spotu")?;
    Ok(spot_moderation_texts(&text, &topics, meetup_at.as_deref())
        .into_iter()
        .filter_map(|(text, field)| text.map(|text| (text.to_owned(), Some(field))))
        .collect())
}

/// The post's outcome from its texts' results, as `prepare_spot` and
/// `create_spot` reach it: the first refusal wins, then the judge hold.
fn settle(submission: &mut SubmissionTrace) {
    if let Some(index) = submission
        .fields
        .iter()
        .position(|field| field.trace.result.is_err())
    {
        let field = &submission.fields[index];
        let decision = Decision::of_text(&field.trace.result);
        submission.decided_by = deciding_layer(field, decision);
        submission.refusal = field.trace.result.as_ref().err().map(copy_refusal);
        submission.decision = decision;
        return;
    }
    let attention = |pick: fn(&TextAttention) -> bool| {
        submission
            .fields
            .iter()
            .position(|field| field.trace.result.as_ref().is_ok_and(pick))
    };
    if submission.hold_for_judge && attention(|a| a.judge_missed).is_some() {
        submission.decision = Decision::AwaitingJudge;
        submission.refusal = Some(ApiError::ModerationAwaitingCheck);
        submission.decided_by = "judge";
    } else if let Some(index) = attention(|a| a.possible_self_harm) {
        submission.decision = Decision::PublishedAlert;
        submission.decided_by = deciding_layer(&submission.fields[index], Decision::PublishedAlert);
    } else if attention(|a| a.judge_missed).is_some() {
        submission.decision = Decision::PublishedJudgeLater;
    }
}

fn deciding_layer(field: &FieldTrace, decision: Decision) -> &'static str {
    match field.trace.rules {
        None => "validation",
        Some(RuleVerdict::Block | RuleVerdict::Hold) => "rules",
        Some(RuleVerdict::Pass) if field.without_judge.is_some_and(|plain| plain != decision) => {
            "judge"
        }
        Some(RuleVerdict::Pass) if field.guard_flagged() => "guard",
        Some(RuleVerdict::Pass) => "guard",
    }
}

impl FieldTrace {
    fn guard_flagged(&self) -> bool {
        self.trace.guard.as_ref().is_some_and(|guard| {
            [guard.checks.openai.as_ref(), guard.checks.local.as_ref()]
                .into_iter()
                .flatten()
                .any(|check| matches!(check, Ok(ModerationDecision::Blocked(_))))
        })
    }
}

/// `ApiError` is not `Clone`; the author's answer is a copy of the text's.
fn copy_refusal(error: &ApiError) -> ApiError {
    match error {
        ApiError::ModerationBlocked(rejection) => ApiError::ModerationBlocked(*rejection),
        ApiError::ModerationHeld(field) => ApiError::ModerationHeld(*field),
        ApiError::ModerationCrisisHeld(field) => ApiError::ModerationCrisisHeld(*field),
        ApiError::ModerationSelfHarmBlocked(field) => ApiError::ModerationSelfHarmBlocked(*field),
        ApiError::BadRequest(message) => ApiError::BadRequest(message.clone()),
        _ => ApiError::ModerationUnavailable,
    }
}

fn elapsed_millis(started: Instant) -> u64 {
    u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX)
}
