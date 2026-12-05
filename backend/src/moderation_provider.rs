mod cache;
mod child_safety;
mod child_safety_words;
mod drugs;
mod personal_data;
mod pipeline;
mod policy;
mod sextortion_words;
pub(crate) use personal_data::mask_national_ids;
#[cfg(test)]
pub(crate) use pipeline::check_text_content;
pub(crate) use pipeline::{
    TextTrace, moderate_text, moderate_text_traced, record_guard_payload, with_guard_payloads,
};
mod rule_words;
mod rules;
mod self_harm_words;
mod text;
mod threat_words;
mod threats;

pub(crate) use crate::moderation_media::{
    ImageModeration, MediaGuard, MediaKind, load_image_moderation, media_content_hash,
};
use crate::*;
pub(crate) use cache::{CachedModerationDecision, moderation_cache_key};
use cache::{cache_moderation_decision, get_cached_moderation_decision};
use policy::{apply_judge, decide};
use rules::blocked_rule;
pub(crate) use rules::{RuleVerdict, evaluate_text_rules, fired_rules};
pub(crate) use self_harm_words::crisis_without_judge;
pub(crate) use text::{classifier_input, fold_shouting, strip_evasion};
use tokio::sync::SemaphorePermit;

pub(crate) const DEFAULT_MODERATION_PROVIDER_COOLDOWN_SECONDS: u64 = 120;
pub(crate) const DEFAULT_MODERATION_PROVIDER_TIMEOUT_MS: u64 = 15_000;
pub(crate) const DEFAULT_LOCAL_MODERATION_CONCURRENCY: u64 = 4;
// A backstop at the moderation entry point. Every write path already caps its
// own field (caption and reply 280, topics and meetup 200, bio 240), so this
// never rejects a legitimate post; it only stops a caller that forgot to, so a
// pasted multi-thousand-character text cannot occupy a guard slot for seconds.
const MAX_MODERATION_INPUT_CHARS: usize = 1_000;

#[derive(Clone, Copy, Debug, Eq, Ord, PartialEq, PartialOrd)]
pub(crate) enum ModerationProvider {
    OpenAi,
    Bielik,
    OpenAiImage,
}

#[derive(Clone, Copy, Debug, Eq, Ord, PartialEq, PartialOrd, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) enum ModeratedField {
    Caption,
    Topics,
    MeetupAt,
    Profile,
    Media,
}

#[derive(Clone, Copy, Debug, Eq, Ord, PartialEq, PartialOrd)]
pub(crate) enum ModerationMode {
    Rules,
    LocalOnly,
    Ensemble,
    Degraded,
}

impl ModerationMode {
    pub(crate) const fn label(self) -> &'static str {
        match self {
            Self::Rules => "rules",
            Self::LocalOnly => "local_only",
            Self::Ensemble => "ensemble",
            Self::Degraded => "degraded",
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, Ord, PartialEq, PartialOrd)]
pub(crate) enum ModerationPolicyOutcome {
    Allowed,
    Blocked,
    SafetyBlocked,
    SelfHarmAlert,
    Held,
    Unavailable,
}

impl ModerationPolicyOutcome {
    pub(crate) const fn label(self) -> &'static str {
        match self {
            Self::Allowed => "allowed",
            Self::Blocked => "blocked",
            Self::SafetyBlocked => "safety_blocked",
            Self::SelfHarmAlert => "self_harm_alert",
            Self::Held => "held",
            Self::Unavailable => "unavailable",
        }
    }
}

impl ModerationProvider {
    pub(crate) const ALL: [Self; 3] = [Self::OpenAi, Self::Bielik, Self::OpenAiImage];

    pub(crate) const fn label(self) -> &'static str {
        match self {
            Self::OpenAi => "openai",
            Self::Bielik => "bielik",
            Self::OpenAiImage => "openai_image",
        }
    }

    const fn index(self) -> usize {
        match self {
            Self::OpenAi => 0,
            Self::Bielik => 1,
            Self::OpenAiImage => 2,
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, Ord, PartialEq, PartialOrd)]
pub(crate) enum ModerationOutcome {
    Allowed,
    Flagged,
    Timeout,
    RateLimited,
    Upstream5xx,
    Upstream4xx,
    Rejected,
    InvalidResponse,
    NetworkError,
    Cooldown,
    Busy,
}

impl ModerationOutcome {
    pub(crate) const fn label(self) -> &'static str {
        match self {
            Self::Allowed => "allowed",
            Self::Flagged => "flagged",
            Self::Timeout => "timeout",
            Self::RateLimited => "rate_limited",
            Self::Upstream5xx => "upstream_5xx",
            Self::Upstream4xx => "upstream_4xx",
            Self::Rejected => "upstream_rejected",
            Self::InvalidResponse => "invalid_response",
            Self::NetworkError => "network_error",
            Self::Cooldown => "cooldown",
            Self::Busy => "busy",
        }
    }
}

#[derive(Clone, Copy, Debug)]
pub(crate) struct ModerationFailure(pub(crate) ModerationOutcome);

impl ModerationFailure {
    pub(crate) fn from_status(status: u16) -> Self {
        match status {
            429 => Self(ModerationOutcome::RateLimited),
            500..=599 => Self(ModerationOutcome::Upstream5xx),
            400..=499 => Self(ModerationOutcome::Upstream4xx),
            _ => Self(ModerationOutcome::InvalidResponse),
        }
    }

    pub(crate) fn from_image_status(status: u16) -> Self {
        match status {
            401 | 403 => Self(ModerationOutcome::Upstream4xx),
            400..=499 if status != 429 => Self(ModerationOutcome::Rejected),
            _ => Self::from_status(status),
        }
    }

    pub(crate) fn from_request(error: &reqwest::Error) -> Self {
        if error.is_timeout() {
            Self(ModerationOutcome::Timeout)
        } else {
            Self(ModerationOutcome::NetworkError)
        }
    }
}

#[derive(Default)]
pub(crate) struct ModerationCooldowns {
    deadlines: RwLock<[Option<Instant>; 3]>,
}

impl ModerationCooldowns {
    pub(crate) async fn is_active(&self, provider: ModerationProvider) -> bool {
        let mut deadlines = self.deadlines.write().await;
        match deadlines[provider.index()] {
            Some(deadline) if deadline > Instant::now() => true,
            Some(_) => {
                deadlines[provider.index()] = None;
                false
            }
            None => false,
        }
    }

    pub(crate) async fn start(&self, provider: ModerationProvider, duration: StdDuration) {
        self.deadlines.write().await[provider.index()] = Some(Instant::now() + duration);
    }

    pub(crate) async fn remaining_seconds(&self, provider: ModerationProvider) -> f64 {
        let mut deadlines = self.deadlines.write().await;
        let now = Instant::now();
        match deadlines[provider.index()] {
            Some(deadline) if deadline > now => deadline.duration_since(now).as_secs_f64(),
            Some(_) => {
                deadlines[provider.index()] = None;
                0.0
            }
            None => 0.0,
        }
    }
}

// A provider block carries how decisive it is. `Safety` covers the harms where
// one reliable provider must stop publication on its own (OpenAI's self-harm
// instructions, self-harm next to another harm; Bielik's self-harm with
// another label). `Standard` is everything else: it publishes with an alert
// for a person, even when both providers agree.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum BlockSeverity {
    Safety,
    /// Possible child abuse: not published until a person looks.
    Hold,
    /// A violent or hateful threat: published, and a person looks.
    Alert,
    /// Only the guard's crime label, which it gives to ordinary sale ads too:
    /// held, unless the judge read the text and found nothing.
    Crime,
    /// The author's own self-harm. Published, with an operator alert: the owner
    /// does not want student exaggeration blocked, and a crisis needs a person.
    SelfHarm,
    Standard,
}

/// What a passed text still needs from a person.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub(crate) struct TextAttention {
    pub(crate) possible_self_harm: bool,
    /// The judge is configured but did not answer, so it has to look later.
    pub(crate) judge_missed: bool,
}

#[derive(Clone, Debug)]
pub(crate) enum ModerationDecision {
    Allowed,
    Blocked(BlockSeverity),
}

pub(crate) type ProviderCheck = Result<ModerationDecision, ModerationFailure>;

/// What each configured provider answered; `None` where it is not configured.
pub(crate) struct ProviderChecks {
    pub(crate) openai: Option<ProviderCheck>,
    pub(crate) local: Option<ProviderCheck>,
}

pub(crate) async fn run_providers(state: &AppState, text: &str) -> ProviderChecks {
    let (openai, local) = match (
        state.openai_api_key.as_deref(),
        state.polish_guard_api_url.as_deref(),
    ) {
        (Some(api_key), Some(endpoint)) => {
            let (openai, local) = tokio::join!(
                crate::moderation_openai::check(state, api_key, text),
                crate::moderation_bielik::check(state, endpoint, text)
            );
            (Some(openai), Some(local))
        }
        (Some(api_key), None) => (
            Some(crate::moderation_openai::check(state, api_key, text).await),
            None,
        ),
        (None, Some(endpoint)) => (
            None,
            Some(crate::moderation_bielik::check(state, endpoint, text).await),
        ),
        (None, None) => (None, None),
    };
    ProviderChecks { openai, local }
}

/// The providers' verdict, then the judge's on top of it.
pub(crate) fn combine(
    state: &AppState,
    providers: &ProviderChecks,
    judged: Option<JudgeCategory>,
    field: Option<ModeratedField>,
) -> Result<TextAttention, ApiError> {
    let ProviderChecks {
        openai: openai_result,
        local: local_result,
    } = providers;
    // Production validation requires the local guard. Keeping development
    // provider-less avoids forcing unrelated database tests through HTTP.
    if openai_result.is_none() && local_result.is_none() {
        return apply_judge(Ok(TextAttention::default()), judged, field);
    }
    let configured = usize::from(openai_result.is_some()) + usize::from(local_result.is_some());
    let decisions = [openai_result.as_ref(), local_result.as_ref()]
        .into_iter()
        .flatten()
        .filter_map(|result| result.as_ref().ok())
        .collect::<Vec<_>>();
    let available = decisions.len();
    let mode = if configured == 1 && local_result.is_some() && available == 1 {
        ModerationMode::LocalOnly
    } else if configured == 2 && available == 2 {
        ModerationMode::Ensemble
    } else {
        ModerationMode::Degraded
    };

    let judge_cleared = judged == Some(JudgeCategory::None);
    let verdict = decide(state, mode, available, &decisions, field, judge_cleared);
    apply_judge(verdict, judged, field)
}

pub(crate) async fn execute_provider_check<F>(
    state: &AppState,
    provider: ModerationProvider,
    cache_key: String,
    request: F,
) -> ProviderCheck
where
    F: Future<Output = Result<ModerationDecision, ModerationFailure>>,
{
    if state.moderation_cooldowns.is_active(provider).await {
        state
            .moderation_metrics
            .increment_outcome(provider, ModerationOutcome::Cooldown);
        return Err(ModerationFailure(ModerationOutcome::Cooldown));
    }
    if let Some(decision) = get_cached_moderation_decision(state, &cache_key).await {
        return Ok(decision);
    }
    let _permit = match acquire_provider_slot(state, provider).await {
        Ok(permit) => permit,
        Err(failure) => {
            state
                .moderation_metrics
                .increment_outcome(provider, failure.0);
            tracing::warn!(
                provider = provider.label(),
                "Moderation provider is at its concurrency limit"
            );
            return Err(failure);
        }
    };

    let started = Instant::now();
    match request.await {
        Ok(decision) => {
            let outcome = match &decision {
                ModerationDecision::Allowed => ModerationOutcome::Allowed,
                ModerationDecision::Blocked(_) => ModerationOutcome::Flagged,
            };
            state
                .moderation_metrics
                .observe(provider, outcome, started.elapsed().as_secs_f64());
            cache_moderation_decision(state, cache_key, decision.clone()).await;
            Ok(decision)
        }
        Err(ModerationFailure(outcome)) => {
            state
                .moderation_metrics
                .observe(provider, outcome, started.elapsed().as_secs_f64());
            if failure_starts_cooldown(provider, outcome) {
                state
                    .moderation_cooldowns
                    .start(provider, state.moderation_provider_cooldown)
                    .await;
            }
            tracing::warn!(
                provider = provider.label(),
                outcome = outcome.label(),
                "Moderation provider unavailable"
            );
            Err(ModerationFailure(outcome))
        }
    }
}

async fn acquire_provider_slot(
    state: &AppState,
    provider: ModerationProvider,
) -> Result<Option<SemaphorePermit<'_>>, ModerationFailure> {
    let semaphore = match provider {
        ModerationProvider::Bielik => &state.local_moderation_semaphore,
        ModerationProvider::OpenAiImage => match &state.image_moderation {
            Some(image) => &image.semaphore,
            None => return Err(ModerationFailure(ModerationOutcome::Busy)),
        },
        ModerationProvider::OpenAi => return Ok(None),
    };
    match tokio::time::timeout(state.moderation_provider_timeout, semaphore.acquire()).await {
        Ok(Ok(permit)) => Ok(Some(permit)),
        _ => Err(ModerationFailure(ModerationOutcome::Busy)),
    }
}

// The local guard answers 429 only when our own traffic exceeds its
// concurrency limit. A global cooldown for that would let one client's burst
// block publishing for everyone, so only real outages start one. For images,
// a 400 or a timeout belongs to one file, so only auth, quota, 5xx and network
// failures start the shared cooldown.
pub(crate) const fn failure_starts_cooldown(
    provider: ModerationProvider,
    outcome: ModerationOutcome,
) -> bool {
    match provider {
        ModerationProvider::Bielik => !matches!(outcome, ModerationOutcome::RateLimited),
        ModerationProvider::OpenAiImage => matches!(
            outcome,
            ModerationOutcome::Upstream4xx
                | ModerationOutcome::RateLimited
                | ModerationOutcome::Upstream5xx
                | ModerationOutcome::NetworkError
        ),
        ModerationProvider::OpenAi => true,
    }
}
