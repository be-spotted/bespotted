use crate::*;
use std::{collections::BTreeMap, fmt::Write, sync::Mutex as StdMutex};

const PROVIDER_LATENCY_BUCKETS: [f64; 9] = [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0];

#[derive(Default)]
struct ProviderDuration {
    count: u64,
    sum: f64,
    buckets: [u64; PROVIDER_LATENCY_BUCKETS.len()],
}

#[derive(Default)]
struct ProviderMetricsInner {
    outcomes: BTreeMap<(ModerationProvider, ModerationOutcome), u64>,
    retries: BTreeMap<(ModerationProvider, ModerationOutcome), u64>,
    durations: BTreeMap<ModerationProvider, ProviderDuration>,
    policies: BTreeMap<(ModerationMode, ModerationPolicyOutcome, usize), u64>,
    judge_outcomes: BTreeMap<JudgeOutcome, u64>,
    judge_duration: ProviderDuration,
}

impl ProviderDuration {
    fn observe(&mut self, seconds: f64) {
        let seconds = seconds.max(0.0);
        self.count += 1;
        self.sum += seconds;
        for (index, boundary) in PROVIDER_LATENCY_BUCKETS.iter().enumerate() {
            if seconds <= *boundary {
                self.buckets[index] += 1;
            }
        }
    }
}

#[derive(Default)]
pub(crate) struct ModerationProviderMetrics {
    inner: StdMutex<ProviderMetricsInner>,
}

impl ModerationProviderMetrics {
    pub(crate) fn record_policy(
        &self,
        mode: ModerationMode,
        outcome: ModerationPolicyOutcome,
        available_decisions: usize,
    ) {
        let mut inner = self
            .inner
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        *inner
            .policies
            .entry((mode, outcome, available_decisions.min(2)))
            .or_default() += 1;
    }

    pub(crate) fn increment_outcome(
        &self,
        provider: ModerationProvider,
        outcome: ModerationOutcome,
    ) {
        let mut inner = self
            .inner
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        *inner.outcomes.entry((provider, outcome)).or_default() += 1;
    }

    pub(crate) fn increment_retry(&self, provider: ModerationProvider, reason: ModerationOutcome) {
        let mut inner = self
            .inner
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        *inner.retries.entry((provider, reason)).or_default() += 1;
    }

    pub(crate) fn observe(
        &self,
        provider: ModerationProvider,
        outcome: ModerationOutcome,
        seconds: f64,
    ) {
        let mut inner = self
            .inner
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        *inner.outcomes.entry((provider, outcome)).or_default() += 1;
        inner
            .durations
            .entry(provider)
            .or_default()
            .observe(seconds);
    }

    /// A paused judge sends no request, so it has no latency to record.
    pub(crate) fn observe_judge(&self, outcome: JudgeOutcome, seconds: Option<f64>) {
        let mut inner = self
            .inner
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        *inner.judge_outcomes.entry(outcome).or_default() += 1;
        if let Some(seconds) = seconds {
            inner.judge_duration.observe(seconds);
        }
    }

    pub(crate) fn render(&self) -> String {
        let inner = self
            .inner
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let mut output = String::from(
            "# HELP bespotted_moderation_provider_checks_total Moderation checks by provider and bounded outcome.\n\
             # TYPE bespotted_moderation_provider_checks_total counter\n",
        );
        for ((provider, outcome), count) in &inner.outcomes {
            let _ = writeln!(
                output,
                "bespotted_moderation_provider_checks_total{{provider=\"{}\",outcome=\"{}\"}} {}",
                provider.label(),
                outcome.label(),
                count
            );
        }
        output.push_str(
            "# HELP bespotted_moderation_provider_retries_total Moderation provider retries by provider and bounded reason.\n\
             # TYPE bespotted_moderation_provider_retries_total counter\n",
        );
        for ((provider, reason), count) in &inner.retries {
            let _ = writeln!(
                output,
                "bespotted_moderation_provider_retries_total{{provider=\"{}\",reason=\"{}\"}} {}",
                provider.label(),
                reason.label(),
                count
            );
        }
        output.push_str(
            "# HELP bespotted_moderation_policy_total Combined moderation decisions without content or category labels.\n\
             # TYPE bespotted_moderation_policy_total counter\n",
        );
        for ((mode, outcome, available), count) in &inner.policies {
            let _ = writeln!(
                output,
                "bespotted_moderation_policy_total{{mode=\"{}\",outcome=\"{}\",available_decisions=\"{}\"}} {}",
                mode.label(),
                outcome.label(),
                available,
                count
            );
        }
        output.push_str(
            "# HELP bespotted_moderation_provider_duration_seconds Moderation check latency.\n\
             # TYPE bespotted_moderation_provider_duration_seconds histogram\n",
        );
        for (provider, values) in &inner.durations {
            let label = format!("provider=\"{}\"", provider.label());
            render_histogram(
                &mut output,
                "bespotted_moderation_provider_duration_seconds",
                &label,
                values,
            );
        }
        output.push_str(
            "# HELP bespotted_moderation_judge_checks_total Local judge answers by category, and its failures.\n\
             # TYPE bespotted_moderation_judge_checks_total counter\n",
        );
        for (outcome, count) in &inner.judge_outcomes {
            let _ = writeln!(
                output,
                "bespotted_moderation_judge_checks_total{{outcome=\"{}\"}} {}",
                outcome.label(),
                count
            );
        }
        output.push_str(
            "# HELP bespotted_moderation_judge_duration_seconds Local judge latency.\n\
             # TYPE bespotted_moderation_judge_duration_seconds histogram\n",
        );
        render_histogram(
            &mut output,
            "bespotted_moderation_judge_duration_seconds",
            "",
            &inner.judge_duration,
        );
        output
    }
}

fn render_histogram(output: &mut String, name: &str, labels: &str, values: &ProviderDuration) {
    let prefix = if labels.is_empty() {
        String::new()
    } else {
        format!("{labels},")
    };
    for (index, boundary) in PROVIDER_LATENCY_BUCKETS.iter().enumerate() {
        let _ = writeln!(
            output,
            "{name}_bucket{{{prefix}le=\"{boundary}\"}} {}",
            values.buckets[index]
        );
    }
    let _ = writeln!(
        output,
        "{name}_bucket{{{prefix}le=\"+Inf\"}} {}",
        values.count
    );
    let _ = writeln!(output, "{name}_sum{{{labels}}} {:.6}", values.sum);
    let _ = writeln!(output, "{name}_count{{{labels}}} {}", values.count);
}

pub(crate) async fn append_provider_cooldown_metrics(output: &mut String, state: &AppState) {
    output.push_str(
        "# HELP bespotted_moderation_provider_cooldown_remaining_seconds Provider cooldown remaining.\n\
         # TYPE bespotted_moderation_provider_cooldown_remaining_seconds gauge\n",
    );
    for provider in ModerationProvider::ALL {
        let remaining = state.moderation_cooldowns.remaining_seconds(provider).await;
        let _ = writeln!(
            output,
            "bespotted_moderation_provider_cooldown_remaining_seconds{{provider=\"{}\"}} {:.3}",
            provider.label(),
            remaining
        );
    }
}
