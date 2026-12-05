use crate::*;

/// How provider decisions become one answer. A safety flag from any provider
/// blocks, and a block with a self-harm flag also shows the author helplines;
/// self-harm alone publishes with a crisis alert; any other flag waits
/// unpublished for a person.
pub(super) fn decide(
    state: &AppState,
    mode: ModerationMode,
    available: usize,
    decisions: &[&ModerationDecision],
    field: Option<ModeratedField>,
    judge_cleared: bool,
) -> Result<TextAttention, ApiError> {
    // The guard's crime label fires on sale ads, airsoft and lost-wallet posts;
    // the judge reads those as harmless and reads drug, weapon and scam offers
    // far better (docs/MODERATION_EVAL.md).
    let cleared = ModerationDecision::Allowed;
    let decisions: Vec<&ModerationDecision> = decisions
        .iter()
        .map(|decision| match decision {
            ModerationDecision::Blocked(BlockSeverity::Crime) if judge_cleared => &cleared,
            _ => *decision,
        })
        .collect();
    // A safety-category flag from any provider stops publication on its own:
    // one provider is reliable there and the other scores it near zero. Self-harm
    // next to another harm is no joke about oneself, even when two providers
    // split the labels.
    let flagged = |severity: BlockSeverity| {
        decisions.iter().any(
            |decision| matches!(decision, ModerationDecision::Blocked(found) if *found == severity),
        )
    };
    if flagged(BlockSeverity::Safety)
        || (flagged(BlockSeverity::SelfHarm)
            && (flagged(BlockSeverity::Standard)
                || flagged(BlockSeverity::Alert)
                || flagged(BlockSeverity::Crime)))
    {
        state.moderation_metrics.record_policy(
            mode,
            ModerationPolicyOutcome::SafetyBlocked,
            available,
        );
        return Err(if flagged(BlockSeverity::SelfHarm) {
            ApiError::ModerationSelfHarmBlocked(field)
        } else {
            // Every safety block reads self-harm, alone or pushed on someone.
            ApiError::ModerationBlocked(Rejection {
                field,
                rule: Some(SELF_HARM_RULE),
            })
        });
    }
    // After the blocks: a hold must not soften another provider's block.
    if flagged(BlockSeverity::Hold) {
        state
            .moderation_metrics
            .record_policy(mode, ModerationPolicyOutcome::Held, available);
        return Err(ApiError::ModerationHeld(field));
    }

    // Outside the safety categories a provider flag waits for a person. Until
    // 2026-11-10 such text was published with an alert, and hate posts then stayed
    // on the map until the operator woke up; the owner asked for flagged posts
    // not to appear at all. Plain swearing is not a flag (see the guard), and
    // self-harm alone still publishes with its own crisis alert.
    if flagged(BlockSeverity::Alert)
        || flagged(BlockSeverity::Standard)
        || flagged(BlockSeverity::Crime)
    {
        state
            .moderation_metrics
            .record_policy(mode, ModerationPolicyOutcome::Held, available);
        return Err(ApiError::ModerationHeld(field));
    }
    let attention = TextAttention {
        possible_self_harm: flagged(BlockSeverity::SelfHarm),
        judge_missed: false,
    };
    if attention.possible_self_harm {
        state.moderation_metrics.record_policy(
            mode,
            ModerationPolicyOutcome::SelfHarmAlert,
            available,
        );
        return Ok(attention);
    }
    if decisions
        .iter()
        .any(|decision| matches!(decision, ModerationDecision::Allowed))
    {
        state
            .moderation_metrics
            .record_policy(mode, ModerationPolicyOutcome::Allowed, available);
        return Ok(attention);
    }

    state
        .moderation_metrics
        .record_policy(mode, ModerationPolicyOutcome::Unavailable, available);
    if state.moderation_fail_open {
        tracing::warn!(mode = mode.label(), "Moderation explicitly failed open");
        Ok(attention)
    } else {
        Err(ApiError::ModerationUnavailable)
    }
}

/// The local judge only adds to the providers' verdict, and a failed judge
/// (`None`) changes nothing. A block or hold from rules or providers wins.
pub(super) fn apply_judge(
    verdict: Result<TextAttention, ApiError>,
    judged: Option<JudgeCategory>,
    field: Option<ModeratedField>,
) -> Result<TextAttention, ApiError> {
    let Some(category) = judged else {
        return verdict;
    };
    match (verdict, category) {
        (Ok(_) | Err(ApiError::ModerationUnavailable), category) if category.holds() => {
            Err(ApiError::ModerationHeld(field))
        }
        // The owner (2026-11-07): an acute risk (a plan, a goodbye, an act) waits
        // for a person; someone struggling or asking for help is published so
        // people can answer, and a person is alerted at once either way.
        // A provider block or hold stays unpublished, but the author still gets the
        // helplines and every operator an immediate alert.
        (
            Ok(_)
            | Err(
                ApiError::ModerationUnavailable
                | ApiError::ModerationBlocked(_)
                | ApiError::ModerationSelfHarmBlocked(_)
                | ApiError::ModerationHeld(_),
            ),
            JudgeCategory::SelfHarmAcute,
        ) => Err(ApiError::ModerationCrisisHeld(field)),
        (Err(ApiError::ModerationBlocked(rejection)), JudgeCategory::SelfHarm) => {
            Err(ApiError::ModerationSelfHarmBlocked(rejection.field))
        }
        // A classifier hold must not hide a person in crisis from the operator:
        // the author gets the helplines and the case sorts first.
        (Err(ApiError::ModerationHeld(field)), JudgeCategory::SelfHarm) => {
            Err(ApiError::ModerationCrisisHeld(field))
        }
        (Err(error), _) => Err(error),
        (Ok(mut attention), JudgeCategory::SelfHarm) => {
            attention.possible_self_harm = true;
            Ok(attention)
        }
        (Ok(attention), _) => Ok(attention),
    }
}
