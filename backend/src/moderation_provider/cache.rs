use crate::*;
use sha2::{Digest, Sha256};

const MODERATION_CACHE_MAX_ENTRIES: usize = 1_024;
const MODERATION_CACHE_TTL: StdDuration = StdDuration::from_secs(6 * 60 * 60);

#[derive(Clone, Debug)]
pub(crate) struct CachedModerationDecision {
    pub(crate) decision: ModerationDecision,
    pub(crate) expires_at: Instant,
}

// Keyed on what the provider actually receives. Folding case here let a shouted
// text that scored low answer for the same words in normal case.
pub(crate) fn moderation_cache_key(provider: &str, model: &str, text: &str) -> String {
    let normalized = text.split_whitespace().collect::<Vec<_>>().join(" ");
    let digest = Sha256::digest(normalized.as_bytes());
    format!("{provider}:{model}:{}", hex::encode(digest))
}

pub(crate) async fn get_cached_moderation_decision(
    state: &AppState,
    cache_key: &str,
) -> Option<ModerationDecision> {
    let mut cache = state.moderation_cache.write().await;
    if let Some(entry) = cache.get(cache_key)
        && entry.expires_at > Instant::now()
    {
        return Some(entry.decision.clone());
    }
    cache.remove(cache_key);
    None
}

pub(crate) async fn cache_moderation_decision(
    state: &AppState,
    cache_key: String,
    decision: ModerationDecision,
) {
    let mut cache = state.moderation_cache.write().await;
    if cache.len() >= MODERATION_CACHE_MAX_ENTRIES {
        let now = Instant::now();
        cache.retain(|_, entry| entry.expires_at > now);
        if cache.len() >= MODERATION_CACHE_MAX_ENTRIES
            && let Some(oldest_key) = cache.keys().next().cloned()
        {
            cache.remove(&oldest_key);
        }
    }
    cache.insert(
        cache_key,
        CachedModerationDecision {
            decision,
            expires_at: Instant::now() + MODERATION_CACHE_TTL,
        },
    );
}
