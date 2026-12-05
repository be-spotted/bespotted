//! One question to the judge at a time.
//!
//! The judge answers one text in about two seconds and works on one at a time.
//! Questions sent while it is busy queue inside it and are still worked on
//! after their asker gave up, so under load every answer came too late: at one
//! post a second, 846 of 986 questions timed out and each post waited the full
//! timeout for nothing (measured 2026-11-19). Here a question waits for its
//! turn only while an answer could still come in time, and otherwise leaves
//! at once.
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};

use tokio::sync::OwnedSemaphorePermit;

use crate::*;

// How often a text nobody waits on looks for a free turn.
const PATIENT_POLL: StdDuration = StdDuration::from_millis(200);
// How long such a text lets waiting posts go first. After that it queues like
// one of them, or under steady load the backlog would never be read and the
// posts in it would stay public.
const PATIENT_YIELD: StdDuration = StdDuration::from_secs(4);
// The judge's server notices that an asker left only after a moment. A turn
// given back at once would send the next question to wait behind the old one.
const ABANDONED_GRACE: StdDuration = StdDuration::from_secs(1);

pub(crate) struct JudgeTurns {
    slots: Arc<Semaphore>,
    parallel: usize,
    // Posts someone is waiting on. The backlog steps aside while there are any.
    live_waiting: AtomicUsize,
    // How long an answer takes, smoothed, in milliseconds. Learned from the
    // answers themselves, so a faster or slower judge needs no setting.
    typical_millis: AtomicU64,
}

struct Waiting<'a>(&'a AtomicUsize);

impl Drop for Waiting<'_> {
    fn drop(&mut self) {
        self.0.fetch_sub(1, Ordering::Relaxed);
    }
}

impl JudgeTurns {
    pub(crate) fn new(parallel: usize) -> Self {
        let parallel = parallel.max(1);
        Self {
            slots: Arc::new(Semaphore::new(parallel)),
            parallel,
            live_waiting: AtomicUsize::new(0),
            typical_millis: AtomicU64::new(0),
        }
    }

    /// For a post someone is waiting on: the turn and the time left for the
    /// answer. `None` when the judge is busy for longer than an answer could
    /// still arrive within `timeout`.
    pub(crate) async fn live(
        &self,
        timeout: StdDuration,
    ) -> Option<(OwnedSemaphorePermit, StdDuration)> {
        if let Ok(turn) = self.slots.clone().try_acquire_owned() {
            return Some((turn, timeout));
        }
        // A quarter more than usual, or half the posts that waited to the end
        // of their patience would get the turn and then run out of time.
        let typical = self.typical_millis.load(Ordering::Relaxed);
        let needed = StdDuration::from_millis(typical.saturating_add(typical / 4));
        let patience = timeout.saturating_sub(needed);
        let started = Instant::now();
        let ahead = self.live_waiting.fetch_add(1, Ordering::Relaxed);
        let _waiting = Waiting(&self.live_waiting);
        // Someone already waits for every turn, so this post's would come
        // after theirs: too late.
        if ahead >= self.parallel || patience.is_zero() {
            return None;
        }
        let turn = tokio::time::timeout(patience, self.slots.clone().acquire_owned())
            .await
            .ok()?
            .ok()?;
        Some((turn, timeout.saturating_sub(started.elapsed())))
    }

    /// For a text nobody waits on: a turn within `budget`, after the posts
    /// that are waiting now.
    pub(crate) async fn patient(&self, budget: StdDuration) -> Option<OwnedSemaphorePermit> {
        let started = Instant::now();
        while started.elapsed() < PATIENT_YIELD.min(budget) {
            if self.live_waiting.load(Ordering::Relaxed) == 0
                && let Ok(turn) = self.slots.clone().try_acquire_owned()
            {
                return Some(turn);
            }
            tokio::time::sleep(PATIENT_POLL).await;
        }
        let left = budget.saturating_sub(started.elapsed());
        tokio::time::timeout(left, self.slots.clone().acquire_owned())
            .await
            .ok()?
            .ok()
    }

    /// An answer arrived after `elapsed`.
    pub(crate) fn record(&self, elapsed: StdDuration) {
        let sample = u64::try_from(elapsed.as_millis()).unwrap_or(u64::MAX);
        // Two answers at once may lose one sample; the average does not care.
        let typical = self.typical_millis.load(Ordering::Relaxed);
        let smoothed = if typical == 0 {
            sample
        } else {
            (typical.saturating_mul(3).saturating_add(sample)) / 4
        };
        self.typical_millis.store(smoothed, Ordering::Relaxed);
    }

    /// The asker gave up after `waited`. That counts as a slow answer, so a
    /// judge that got slower makes posts leave earlier instead of all taking a
    /// turn and timing out. The turn is kept for a moment: see ABANDONED_GRACE.
    pub(crate) fn abandoned(&self, turn: OwnedSemaphorePermit, waited: StdDuration) {
        self.record(waited);
        tokio::spawn(async move {
            tokio::time::sleep(ABANDONED_GRACE).await;
            drop(turn);
        });
    }
}
