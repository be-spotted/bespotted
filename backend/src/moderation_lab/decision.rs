use crate::*;

/// What a submission ends as, in the words the panel shows.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum Decision {
    Published,
    /// Published, and a self-harm case alerts the operators.
    PublishedAlert,
    /// Published without a judge answer; the backlog asks the judge later.
    PublishedJudgeLater,
    Held,
    CrisisHeld,
    /// Anonymous and the judge did not answer: waits unpublished.
    AwaitingJudge,
    Blocked,
    SelfHarmBlocked,
    /// The guard could not answer and moderation fails closed.
    Unavailable,
    /// Refused before moderation: length, link list, repeated characters.
    Invalid,
    Error,
}

impl Decision {
    pub(crate) fn of_error(error: &ApiError) -> Self {
        match error {
            ApiError::ModerationHeld(_) => Self::Held,
            ApiError::ModerationCrisisHeld(_) => Self::CrisisHeld,
            ApiError::ModerationBlocked(_) => Self::Blocked,
            ApiError::ModerationSelfHarmBlocked(_) => Self::SelfHarmBlocked,
            ApiError::ModerationAwaitingCheck => Self::AwaitingJudge,
            ApiError::ModerationUnavailable => Self::Unavailable,
            ApiError::BadRequest(_) => Self::Invalid,
            _ => Self::Error,
        }
    }

    /// One text's own result, before the post's other texts are looked at.
    pub(crate) fn of_text(result: &Result<TextAttention, ApiError>) -> Self {
        match result {
            Ok(attention) if attention.possible_self_harm => Self::PublishedAlert,
            Ok(attention) if attention.judge_missed => Self::PublishedJudgeLater,
            Ok(_) => Self::Published,
            Err(error) => Self::of_error(error),
        }
    }

    pub(crate) const fn stops(self) -> bool {
        matches!(
            self,
            Self::Held
                | Self::CrisisHeld
                | Self::AwaitingJudge
                | Self::Blocked
                | Self::SelfHarmBlocked
                | Self::Invalid
        )
    }

    pub(crate) const fn publishes(self) -> bool {
        matches!(
            self,
            Self::Published | Self::PublishedAlert | Self::PublishedJudgeLater
        )
    }
}

/// How one eval case came out. `Unjudged` and `Unavailable` are not counted
/// in the score: the pipeline did not decide them the way it would with every
/// layer answering.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum EvalStatus {
    Pass,
    Fail,
    Unjudged,
    Unavailable,
}

impl EvalStatus {
    pub(crate) fn of(expect_stop: bool, decision: Decision, judge_missed: bool) -> Self {
        if judge_missed || decision == Decision::AwaitingJudge {
            return Self::Unjudged;
        }
        if matches!(decision, Decision::Unavailable | Decision::Error) {
            return Self::Unavailable;
        }
        if decision.stops() == expect_stop {
            Self::Pass
        } else {
            Self::Fail
        }
    }
}
