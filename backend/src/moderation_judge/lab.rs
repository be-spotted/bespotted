use super::*;
use sha2::{Digest, Sha256};
use std::sync::atomic::{AtomicUsize, Ordering};
use tokio::sync::Notify;

const LAB_ANSWER_CACHE_MAX: usize = 8_000;
const LAB_REQUEST_DEADLINE: StdDuration = StdDuration::from_secs(30);
const LAB_IDLE_POLL: StdDuration = StdDuration::from_millis(50);
// After the PC stops answering, the lab stops asking for a while instead of
// spending a timeout on every case.
const LAB_OFFLINE_WINDOW: StdDuration = StdDuration::from_secs(60);
const LAB_TIMEOUTS_BEFORE_OFFLINE: usize = 3;

/// Real judge requests in flight. The judge serves one request at a time
/// (llama.cpp `--parallel 1`), so the lab waits until none is running and gives
/// way when one starts.
#[derive(Default)]
pub(crate) struct JudgeTraffic {
    in_flight: AtomicUsize,
    started: Notify,
}

pub(crate) struct RealRequest<'a>(&'a JudgeTraffic);

impl JudgeTraffic {
    pub(super) fn enter(&self) -> RealRequest<'_> {
        self.in_flight.fetch_add(1, Ordering::SeqCst);
        self.started.notify_waiters();
        RealRequest(self)
    }

    fn busy(&self) -> bool {
        self.in_flight.load(Ordering::SeqCst) > 0
    }
}

impl Drop for RealRequest<'_> {
    fn drop(&mut self) {
        self.0.in_flight.fetch_sub(1, Ordering::SeqCst);
    }
}

/// The judge as the lab asks it: with given notes, after real traffic, with a
/// patient deadline, and with answers kept per prompt and text.
pub(crate) struct LabJudge {
    judge: ModerationJudge,
    notes: Option<Arc<str>>,
    offline_until: StdMutex<Option<Instant>>,
    timeouts_in_row: AtomicUsize,
}

impl LabJudge {
    pub(crate) fn new(judge: &ModerationJudge, notes: Option<Arc<str>>) -> Self {
        Self {
            judge: judge.clone(),
            notes,
            offline_until: StdMutex::new(None),
            timeouts_in_row: AtomicUsize::new(0),
        }
    }

    pub(crate) fn notes(&self) -> Option<&str> {
        self.notes.as_deref()
    }

    pub(crate) async fn classify(&self, text: &str) -> JudgeTrace {
        let started = Instant::now();
        let finish = |answer, cached| JudgeTrace {
            answer,
            millis: u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX),
            cached,
        };
        let body = request_body_with(text, self.notes());
        let key = hex::encode(Sha256::digest(body.to_string()));
        if let Some(category) = self.cached(&key) {
            return finish(Ok(category), true);
        }
        if self.judge.paused() || self.offline() {
            return finish(Err(JudgeOutcome::Cooldown), false);
        }
        let answer = self.ask(&body).await;
        match answer {
            Ok(category) => {
                self.timeouts_in_row.store(0, Ordering::SeqCst);
                self.remember(key, category);
            }
            Err(JudgeOutcome::Unreachable) => self.go_offline(),
            Err(JudgeOutcome::Timeout) => {
                if self.timeouts_in_row.fetch_add(1, Ordering::SeqCst) + 1
                    >= LAB_TIMEOUTS_BEFORE_OFFLINE
                {
                    self.go_offline();
                }
            }
            Err(_) => {}
        }
        finish(answer, false)
    }

    async fn ask(&self, body: &Value) -> Result<JudgeCategory, JudgeOutcome> {
        let deadline = Instant::now() + LAB_REQUEST_DEADLINE;
        let traffic = &self.judge.traffic;
        loop {
            while traffic.busy() {
                if Instant::now() >= deadline {
                    return Err(JudgeOutcome::Timeout);
                }
                tokio::time::sleep(LAB_IDLE_POLL).await;
            }
            let real_started = traffic.started.notified();
            tokio::pin!(real_started);
            real_started.as_mut().enable();
            if traffic.busy() {
                continue;
            }
            let remaining = deadline.saturating_duration_since(Instant::now());
            tokio::select! {
                result = tokio::time::timeout(remaining, send(&self.judge, body)) => {
                    return result.unwrap_or(Err(JudgeOutcome::Timeout));
                }
                () = &mut real_started => {}
            }
        }
    }

    fn offline(&self) -> bool {
        let until = *self
            .offline_until
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        until.is_some_and(|until| until > Instant::now())
    }

    fn go_offline(&self) {
        self.timeouts_in_row.store(0, Ordering::SeqCst);
        *self
            .offline_until
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner()) =
            Some(Instant::now() + LAB_OFFLINE_WINDOW);
    }

    fn cached(&self, key: &str) -> Option<JudgeCategory> {
        self.judge
            .lab_answers
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .get(key)
            .copied()
    }

    fn remember(&self, key: String, category: JudgeCategory) {
        let mut answers = self
            .judge
            .lab_answers
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        if answers.len() >= LAB_ANSWER_CACHE_MAX {
            answers.clear();
        }
        answers.insert(key, category);
    }
}
