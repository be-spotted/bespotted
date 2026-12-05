use super::variant_of;
use crate::*;
use std::path::{Path as FilePath, PathBuf};
use std::sync::{Mutex as StdMutex, OnceLock};

// Objects are never rewritten, so a copy seen in storage stays there until its
// original is removed. A missing copy may appear when the backfill reaches it.
const ABSENT_RECHECK: StdDuration = StdDuration::from_secs(60);
const MAX_REMEMBERED: usize = 50_000;

#[derive(Default)]
struct VariantPresence {
    stored: HashSet<String>,
    absent: HashMap<String, Instant>,
}

fn presence() -> &'static StdMutex<VariantPresence> {
    static PRESENCE: OnceLock<StdMutex<VariantPresence>> = OnceLock::new();
    PRESENCE.get_or_init(Default::default)
}

pub(crate) fn remember_variant_stored(key: &str) {
    let Ok(mut known) = presence().lock() else {
        return;
    };
    if known.stored.len() >= MAX_REMEMBERED {
        known.stored.clear();
    }
    known.absent.remove(key);
    known.stored.insert(key.to_owned());
}

pub(crate) fn forget_stored_variant(key: &str) {
    if let Ok(mut known) = presence().lock() {
        known.stored.remove(key);
    }
}

fn known_presence(key: &str, now: Instant) -> Option<bool> {
    let known = presence().lock().ok()?;
    if known.stored.contains(key) {
        return Some(true);
    }
    known
        .absent
        .get(key)
        .filter(|checked| now.duration_since(**checked) < ABSENT_RECHECK)
        .map(|_| false)
}

fn remember_absent(key: &str, now: Instant) {
    let Ok(mut known) = presence().lock() else {
        return;
    };
    if known.absent.len() >= MAX_REMEMBERED {
        known
            .absent
            .retain(|_, checked| now.duration_since(*checked) < ABSENT_RECHECK);
    }
    if known.absent.len() < MAX_REMEMBERED {
        known.absent.insert(key.to_owned(), now);
    }
}

async fn variant_in_store(store: &R2Store, key: &str) -> bool {
    let now = Instant::now();
    if let Some(present) = known_presence(key, now) {
        return present;
    }
    match store.exists(key).await {
        Ok(true) => {
            remember_variant_stored(key);
            true
        }
        Ok(false) => {
            remember_absent(key, now);
            false
        }
        Err(error) => {
            tracing::warn!(%error, key, "Could not check a sized picture in R2");
            false
        }
    }
}

/// Where a verified link's bytes are: the storage key to serve and the local
/// file, if the file is on disk. A copy that does not exist (not made yet, or
/// its making failed) is answered with its original, which the link's
/// signature covers just the same: both are signed under one rule. A missing
/// pin copy stays missing (ImageVariant::falls_back_to_original).
pub(crate) async fn locate_signed_media(relative_path: &str) -> (String, Option<PathBuf>) {
    let root = FilePath::new("uploads");
    let local = resolve_upload_file(root, relative_path).await;
    let Some((variant, original)) = variant_of(relative_path) else {
        return (relative_path.to_owned(), local);
    };
    if local.is_some() || !variant.falls_back_to_original() {
        return (relative_path.to_owned(), local);
    }
    if let Some(store) = media_store()
        && variant_in_store(store, relative_path).await
    {
        return (relative_path.to_owned(), None);
    }
    let local = resolve_upload_file(root, &original).await;
    (original, local)
}
