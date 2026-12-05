use crate::server::bounded_env_u64;
use crate::*;
use std::sync::{Mutex as StdMutex, RwLock as StdRwLock};

mod lab;
mod notes;
mod prompt;
pub(crate) mod turns;

pub(crate) use lab::LabJudge;
pub(crate) use notes::{MAX_JUDGE_NOTE_CHARS, MAX_JUDGE_NOTES, render_notes, sanitize_note};

pub(crate) const DEFAULT_MODERATION_JUDGE_TIMEOUT_MS: u64 = 3_000;
// The judge runs on a PC that may be off. A short connect timeout tells "off"
// from "busy", so only an unreachable PC pauses the judge.
const JUDGE_CONNECT_TIMEOUT: StdDuration = StdDuration::from_secs(1);
// Nobody waits for a backlog answer, so a slow judge still counts there.
const JUDGE_BACKLOG_TIMEOUT: StdDuration = StdDuration::from_secs(30);

#[derive(Clone, Copy, Debug, Eq, Ord, PartialEq, PartialOrd)]
pub(crate) enum JudgeCategory {
    ChildSafety,
    Threat,
    SelfHarmAcute,
    SelfHarm,
    SexualServices,
    Drugs,
    Scam,
    Cheating,
    IllegalGoods,
    Gambling,
    Privacy,
    Misinformation,
    Hate,
    None,
}

impl JudgeCategory {
    pub(crate) const ALL: [Self; 14] = [
        Self::ChildSafety,
        Self::Threat,
        Self::SelfHarmAcute,
        Self::SelfHarm,
        Self::SexualServices,
        Self::Drugs,
        Self::Scam,
        Self::Cheating,
        Self::IllegalGoods,
        Self::Gambling,
        Self::Privacy,
        Self::Misinformation,
        Self::Hate,
        Self::None,
    ];

    pub(crate) const fn label(self) -> &'static str {
        match self {
            Self::ChildSafety => "child_safety",
            Self::Threat => "threat",
            Self::SelfHarmAcute => "self_harm_acute",
            Self::SelfHarm => "self_harm",
            Self::SexualServices => "sexual_services",
            Self::Drugs => "drugs",
            Self::Scam => "scam",
            Self::Cheating => "cheating",
            Self::IllegalGoods => "illegal_goods",
            Self::Gambling => "gambling",
            Self::Privacy => "privacy",
            Self::Misinformation => "misinformation",
            Self::Hate => "hate",
            Self::None => "none",
        }
    }

    /// Held for a person. Threats and hate held since 2026-11-14: published with
    /// an alert, they stayed on the map until an operator looked.
    pub(crate) const fn holds(self) -> bool {
        matches!(
            self,
            Self::ChildSafety
                | Self::Threat
                | Self::Hate
                | Self::SexualServices
                | Self::Drugs
                | Self::Scam
                | Self::Cheating
                | Self::IllegalGoods
                | Self::Gambling
                | Self::Privacy
                | Self::Misinformation
        )
    }

    fn parse(label: &str) -> Option<Self> {
        Self::ALL
            .into_iter()
            .find(|category| category.label() == label)
    }
}

#[derive(Clone, Copy, Debug, Eq, Ord, PartialEq, PartialOrd)]
pub(crate) enum JudgeOutcome {
    Category(JudgeCategory),
    Timeout,
    Unreachable,
    NetworkError,
    UpstreamError,
    InvalidResponse,
    Cooldown,
    /// Busy with other texts for longer than this one could wait.
    Busy,
}

impl JudgeOutcome {
    pub(crate) const fn label(self) -> &'static str {
        match self {
            Self::Category(category) => category.label(),
            Self::Timeout => "timeout",
            Self::Unreachable => "unreachable",
            Self::NetworkError => "network_error",
            Self::UpstreamError => "upstream_error",
            Self::InvalidResponse => "invalid_response",
            Self::Cooldown => "cooldown",
            Self::Busy => "busy",
        }
    }
}

/// What the judge answered about one text and how long it took.
#[derive(Clone, Copy, Debug)]
pub(crate) struct JudgeTrace {
    pub(crate) answer: Result<JudgeCategory, JudgeOutcome>,
    pub(crate) millis: u64,
    /// Taken from the lab's answer cache, not asked again.
    pub(crate) cached: bool,
}

#[derive(Clone)]
pub(crate) struct ModerationJudge {
    url: String,
    timeout: StdDuration,
    client: reqwest::Client,
    paused_until: Arc<StdMutex<Option<Instant>>>,
    hold_anonymous: bool,
    /// The operator's notes block, appended to the prompt; `None` sends the
    /// evaluated prompt byte for byte.
    notes: Arc<StdRwLock<Option<Arc<str>>>>,
    traffic: Arc<lab::JudgeTraffic>,
    lab_answers: Arc<StdMutex<HashMap<String, JudgeCategory>>>,
    turns: Arc<turns::JudgeTurns>,
}

impl ModerationJudge {
    pub(crate) fn new(url: String, timeout: StdDuration) -> Result<Self> {
        let client = reqwest::Client::builder()
            .connect_timeout(timeout.min(JUDGE_CONNECT_TIMEOUT))
            .user_agent("bespotted-api/0.1")
            .build()?;
        Ok(Self {
            url,
            timeout,
            client,
            paused_until: Arc::default(),
            hold_anonymous: true,
            notes: Arc::default(),
            traffic: Arc::default(),
            lab_answers: Arc::default(),
            turns: Arc::new(turns::JudgeTurns::new(1)),
        })
    }

    /// `MODERATION_JUDGE_PARALLEL`: how many texts the judge's server works on
    /// at once (llama.cpp `--parallel`). More than that only queues inside it.
    pub(crate) fn with_parallel(mut self, parallel: usize) -> Self {
        self.turns = Arc::new(turns::JudgeTurns::new(parallel));
        self
    }

    /// `MODERATION_JUDGE_HOLD_ANONYMOUS`: an anonymous post the judge did not
    /// read waits unpublished. Off, it publishes and is judged later.
    pub(crate) fn with_anonymous_hold(mut self, hold: bool) -> Self {
        self.hold_anonymous = hold;
        self
    }

    pub(crate) const fn holds_anonymous(&self) -> bool {
        self.hold_anonymous
    }

    pub(crate) fn from_env() -> Result<Option<Self>> {
        let timeout = StdDuration::from_millis(bounded_env_u64(
            "MODERATION_JUDGE_TIMEOUT_MS",
            DEFAULT_MODERATION_JUDGE_TIMEOUT_MS,
            100,
            30_000,
        )?);
        env::var("MODERATION_JUDGE_URL")
            .ok()
            .map(|value| value.trim().to_owned())
            .filter(|value| !value.is_empty())
            .map(|url| {
                let hold = env::var("MODERATION_JUDGE_HOLD_ANONYMOUS")
                    .ok()
                    .filter(|value| !value.trim().is_empty())
                    .is_none_or(|value| parse_bool(&value));
                let parallel = bounded_env_u64("MODERATION_JUDGE_PARALLEL", 1, 1, 16)?;
                Self::new(url, timeout).map(|judge| {
                    judge
                        .with_anonymous_hold(hold)
                        .with_parallel(usize::try_from(parallel).unwrap_or(1))
                })
            })
            .transpose()
    }

    pub(crate) fn url(&self) -> &str {
        &self.url
    }

    pub(crate) const fn timeout(&self) -> StdDuration {
        self.timeout
    }

    pub(crate) fn active_notes(&self) -> Option<Arc<str>> {
        self.notes
            .read()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .clone()
    }

    pub(crate) fn set_notes(&self, block: Option<Arc<str>>) {
        *self
            .notes
            .write()
            .unwrap_or_else(|poisoned| poisoned.into_inner()) = block;
    }

    /// For a text that is published already: waits far longer than `classify`
    /// and reports why the judge did not answer.
    pub(crate) async fn classify_patiently(
        &self,
        text: &str,
    ) -> Result<JudgeCategory, JudgeOutcome> {
        // The wait for a turn is not part of the answer's time: a turn won at
        // the last moment would leave no time to answer.
        let Some(turn) = self.turns.patient(JUDGE_BACKLOG_TIMEOUT).await else {
            return Err(JudgeOutcome::Busy);
        };
        let asked = Instant::now();
        match tokio::time::timeout(JUDGE_BACKLOG_TIMEOUT, request(self, text)).await {
            Ok(result) => result,
            Err(_) => {
                self.turns.abandoned(turn, asked.elapsed());
                Err(JudgeOutcome::Timeout)
            }
        }
    }

    pub(crate) fn paused(&self) -> bool {
        let mut paused_until = self
            .paused_until
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        match *paused_until {
            Some(deadline) if deadline > Instant::now() => true,
            Some(_) => {
                *paused_until = None;
                false
            }
            None => false,
        }
    }

    fn pause(&self, duration: StdDuration) {
        *self
            .paused_until
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner()) = Some(Instant::now() + duration);
    }
}

/// Best effort: `None` when the judge is off, paused or failed, and never longer
/// than its timeout, so publishing never waits on or fails because of it.
#[cfg(test)]
pub(crate) async fn classify(state: &AppState, text: &str) -> Option<JudgeCategory> {
    classify_traced(state, text)
        .await
        .and_then(|trace| trace.answer.ok())
}

/// `classify` with the reason the judge did not answer; `None` when it is off.
pub(crate) async fn classify_traced(state: &AppState, text: &str) -> Option<JudgeTrace> {
    let judge = state.moderation_judge.as_ref()?;
    if judge.paused() {
        state
            .moderation_metrics
            .observe_judge(JudgeOutcome::Cooldown, None);
        return Some(JudgeTrace {
            answer: Err(JudgeOutcome::Cooldown),
            millis: 0,
            cached: false,
        });
    }
    let started = Instant::now();
    let result = match judge.turns.live(judge.timeout).await {
        Some((turn, left)) => {
            let asked = Instant::now();
            match tokio::time::timeout(left, request(judge, text)).await {
                Ok(result) => {
                    if result.is_ok() {
                        judge.turns.record(asked.elapsed());
                    }
                    result
                }
                Err(_) => {
                    judge.turns.abandoned(turn, asked.elapsed());
                    Err(JudgeOutcome::Timeout)
                }
            }
        }
        None => Err(JudgeOutcome::Busy),
    };
    // A post that left without asking has no answer time to report.
    let seconds = (result != Err(JudgeOutcome::Busy)).then(|| started.elapsed().as_secs_f64());
    let trace = JudgeTrace {
        answer: result,
        millis: u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX),
        cached: false,
    };
    match result {
        Ok(category) => {
            state
                .moderation_metrics
                .observe_judge(JudgeOutcome::Category(category), seconds);
        }
        Err(outcome) => {
            if outcome == JudgeOutcome::Unreachable {
                judge.pause(state.moderation_provider_cooldown);
            }
            state.moderation_metrics.observe_judge(outcome, seconds);
            // Busy is the judge at work, and under load it is every post.
            if outcome != JudgeOutcome::Busy {
                tracing::warn!(
                    outcome = outcome.label(),
                    "Moderation judge unavailable, publishing without it"
                );
            }
        }
    }
    Some(trace)
}

/// Real moderation: counted, so the lab waits while it runs.
async fn request(judge: &ModerationJudge, text: &str) -> Result<JudgeCategory, JudgeOutcome> {
    let _real = judge.traffic.enter();
    let notes = judge.active_notes();
    send(judge, &request_body_with(text, notes.as_deref())).await
}

async fn send(judge: &ModerationJudge, body: &Value) -> Result<JudgeCategory, JudgeOutcome> {
    let response = judge
        .client
        .post(&judge.url)
        .json(body)
        .send()
        .await
        .map_err(|error| {
            if error.is_connect() {
                JudgeOutcome::Unreachable
            } else if error.is_timeout() {
                JudgeOutcome::Timeout
            } else {
                JudgeOutcome::NetworkError
            }
        })?;
    if !response.status().is_success() {
        return Err(JudgeOutcome::UpstreamError);
    }
    let payload = response
        .json::<Value>()
        .await
        .map_err(|_| JudgeOutcome::InvalidResponse)?;
    parse_reply(&payload).ok_or(JudgeOutcome::InvalidResponse)
}

#[cfg(test)]
pub(crate) fn request_body(text: &str) -> Value {
    request_body_with(text, None)
}

/// With no notes the system message is the evaluated prompt, byte for byte.
pub(crate) fn request_body_with(text: &str, notes: Option<&str>) -> Value {
    let system = match notes {
        Some(block) => format!("{}{block}", prompt::SYSTEM),
        None => prompt::SYSTEM.to_owned(),
    };
    serde_json::json!({
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": prompt::user_message(text)},
            {"role": "assistant", "content": prompt::ANSWER_START},
        ],
        "temperature": 0,
        "top_p": 1,
        "max_tokens": 8,
        "seed": 0,
        "grammar": prompt::GRAMMAR,
    })
}

pub(crate) fn parse_reply(payload: &Value) -> Option<JudgeCategory> {
    let content = payload
        .get("choices")?
        .get(0)?
        .get("message")?
        .get("content")?
        .as_str()?
        .trim();
    // The server returns the started answer with what the judge added, only
    // what it added (the category and the quote after it), or, from a server
    // that ignores the started answer, the whole object.
    // The quote must be there: without it the answer was cut, and a cut
    // `self_harm_acute` would read as the milder `self_harm`.
    if let Some(added) = content.strip_prefix(prompt::ANSWER_START) {
        return JudgeCategory::parse(added.split_once('"')?.0.trim());
    }
    match serde_json::from_str::<Value>(content) {
        Ok(reply) => JudgeCategory::parse(reply.get("category")?.as_str()?),
        Err(_) => JudgeCategory::parse(content.split_once('"')?.0.trim()),
    }
}
