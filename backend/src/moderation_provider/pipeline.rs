use super::*;
use std::cell::RefCell;

tokio::task_local! {
    static GUARD_PAYLOAD: RefCell<Option<Value>>;
}

/// Keeps the guard's raw answer for the moderation lab. Outside the lab's
/// scope this does nothing, so publishing never pays for it.
pub(crate) fn record_guard_payload(payload: &Value) {
    let _ = GUARD_PAYLOAD.try_with(|cell| *cell.borrow_mut() = Some(payload.clone()));
}

/// What the guard layer did for one text.
pub(crate) struct GuardTrace {
    pub(crate) checks: ProviderChecks,
    /// The text the guard read, after shouting and word swaps.
    pub(crate) classified: String,
    /// The guard's raw scores, kept only inside the lab's scope.
    pub(crate) payload: Option<Value>,
    pub(crate) millis: u64,
}

/// Every layer of one text's check, in order, and the decision.
pub(crate) struct TextTrace {
    /// The text the rules read: without invisible characters, trimmed.
    pub(crate) checked: String,
    /// `None` when the text was too long or empty and no layer ran.
    pub(crate) rules: Option<RuleVerdict>,
    pub(crate) guard: Option<GuardTrace>,
    /// `None` when the judge is off or the rules decided first.
    pub(crate) judge: Option<JudgeTrace>,
    pub(crate) result: Result<TextAttention, ApiError>,
}

#[cfg(test)]
pub(crate) async fn check_text_content(
    state: &AppState,
    text: &str,
    field: Option<ModeratedField>,
) -> Result<(), ApiError> {
    moderate_text(state, text, field).await.map(|_| ())
}

/// Like `check_text_content`, and also says whether a published text needs a person.
pub(crate) async fn moderate_text(
    state: &AppState,
    text: &str,
    field: Option<ModeratedField>,
) -> Result<TextAttention, ApiError> {
    moderate_text_traced(state, text, field, None).await.result
}

/// The text check that publishing runs. The lab passes its own judge (draft
/// notes, patient, behind real traffic) and reads every layer; publishing
/// passes `None` and asks the judge as always.
pub(crate) async fn moderate_text_traced(
    state: &AppState,
    text: &str,
    field: Option<ModeratedField>,
    lab_judge: Option<&LabJudge>,
) -> TextTrace {
    let trace = |checked: &str, rules, result| TextTrace {
        checked: checked.to_owned(),
        rules,
        guard: None,
        judge: None,
        result,
    };
    if text.chars().count() > MAX_MODERATION_INPUT_CHARS {
        return trace(
            "",
            None,
            Err(ApiError::BadRequest(format!(
                "Tekst jest za długi do sprawdzenia, maksymalnie {MAX_MODERATION_INPUT_CHARS} znaków."
            ))),
        );
    }
    let text = strip_evasion(text);
    let text = text.trim();
    if text.is_empty() {
        return trace(text, None, Ok(TextAttention::default()));
    }
    let verdict = evaluate_text_rules(text);
    match verdict {
        RuleVerdict::Pass => {}
        RuleVerdict::Block => {
            state.moderation_metrics.record_policy(
                ModerationMode::Rules,
                ModerationPolicyOutcome::Blocked,
                0,
            );
            let rejection = Rejection {
                field,
                rule: Some(blocked_rule(text)),
            };
            return trace(
                text,
                Some(verdict),
                Err(ApiError::ModerationBlocked(rejection)),
            );
        }
        RuleVerdict::Hold => {
            state.moderation_metrics.record_policy(
                ModerationMode::Rules,
                ModerationPolicyOutcome::Held,
                0,
            );
            return trace(text, Some(verdict), Err(ApiError::ModerationHeld(field)));
        }
    }
    let classified = fold_shouting(&classifier_input(text));
    let guarded = async {
        let started = Instant::now();
        let checks = run_providers(state, &classified).await;
        (checks, elapsed_millis(started))
    };
    let judged = async {
        match lab_judge {
            Some(lab) => Some(lab.classify(text).await),
            None => crate::moderation_judge::classify_traced(state, text).await,
        }
    };
    let ((checks, guard_millis), judged) = tokio::join!(guarded, judged);
    let category = judged.and_then(|trace| trace.answer.ok());
    let judge_missed = state.moderation_judge.is_some() && category.is_none();
    let read_as = category.or_else(|| crisis_without_judge(text));
    let result = combine(state, &checks, read_as, field).map(|attention| TextAttention {
        judge_missed,
        ..attention
    });
    let payload = GUARD_PAYLOAD
        .try_with(|cell| cell.borrow_mut().take())
        .ok()
        .flatten();
    TextTrace {
        checked: text.to_owned(),
        rules: Some(verdict),
        guard: Some(GuardTrace {
            checks,
            classified,
            payload,
            millis: guard_millis,
        }),
        judge: judged,
        result,
    }
}

/// Runs `future` with the guard's raw answers kept for `moderate_text_traced`.
pub(crate) async fn with_guard_payloads<F: Future>(future: F) -> F::Output {
    GUARD_PAYLOAD.scope(RefCell::new(None), future).await
}

fn elapsed_millis(started: Instant) -> u64 {
    u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX)
}
