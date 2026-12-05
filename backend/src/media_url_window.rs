use crate::*;
use std::time::{SystemTime, UNIX_EPOCH};

// Every link signed inside one window ends at the same moment, so a file keeps
// one URL across responses and endpoints and the browser reuses the bytes it
// already has. A window is half the longest lifetime, so a fresh link always
// lives at least that half.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct MediaUrlWindow {
    pub(crate) starts_at: i64,
    pub(crate) expires_at: i64,
}

impl MediaUrlWindow {
    pub(crate) fn containing(now: i64, longest_lifetime: StdDuration) -> Self {
        let step = (longest_lifetime.as_secs() / 2).max(1) as i64;
        let starts_at = now.div_euclid(step) * step;
        Self {
            starts_at,
            expires_at: starts_at + 2 * step,
        }
    }
}

// A verified link, as the storage redirect needs it: the R2 link for one API
// link must be identical on every request, so it is presigned from a moment
// derived from the expiry alone, never from the clock.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct SignedLinkTime {
    pub(crate) expires_at: i64,
    pub(crate) now: i64,
    pub(crate) longest_lifetime: StdDuration,
}

impl SignedLinkTime {
    pub(crate) fn remaining(&self) -> StdDuration {
        StdDuration::from_secs(self.expires_at.saturating_sub(self.now).max(0) as u64)
    }

    pub(crate) fn presigned_at(&self) -> i64 {
        self.expires_at
            .saturating_sub(self.longest_lifetime.as_secs() as i64)
            .min(self.now)
    }

    pub(crate) fn presigned_at_time(&self) -> SystemTime {
        UNIX_EPOCH + StdDuration::from_secs(self.presigned_at().max(0) as u64)
    }

    pub(crate) fn presigned_lifetime(&self) -> StdDuration {
        StdDuration::from_secs(self.expires_at.saturating_sub(self.presigned_at()).max(1) as u64)
    }
}
