use crate::*;

const RESPONSE_CACHE_MAX_ENTRIES: usize = 4_096;
pub(crate) const LIST_RESPONSE_CACHE_TTL: StdDuration = StdDuration::from_secs(10);
pub(crate) const HUB_RESPONSE_CACHE_TTL: StdDuration = StdDuration::from_secs(120);
pub(crate) const REPLY_RESPONSE_CACHE_TTL: StdDuration = StdDuration::from_secs(8);
// Longer than the client's 45 s poll, because the key changes with new or read rows.
pub(crate) const NOTIFICATION_RESPONSE_CACHE_TTL: StdDuration = StdDuration::from_secs(300);

type ResponseCache = RwLock<HashMap<String, CachedJsonPayload>>;

// A load that was running when its key was cleared read the database before the
// write that cleared it, so it must not be stored. Marked and checked under the
// store's write lock.
#[derive(Default)]
pub(crate) struct ResponseCacheLoads {
    per_user: InFlightLoads,
    shared: InFlightLoads,
}

#[derive(Default)]
struct InFlightLoads {
    next_id: std::sync::atomic::AtomicU64,
    loads: std::sync::Mutex<Vec<InFlightLoad>>,
}

struct InFlightLoad {
    id: u64,
    key: String,
    stale: bool,
}

struct InFlightTicket<'a> {
    loads: &'a InFlightLoads,
    id: u64,
}

impl InFlightLoads {
    fn lock(&self) -> std::sync::MutexGuard<'_, Vec<InFlightLoad>> {
        self.loads
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
    }

    fn start(&self, key: &str) -> InFlightTicket<'_> {
        let id = self
            .next_id
            .fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        self.lock().push(InFlightLoad {
            id,
            key: key.to_owned(),
            stale: false,
        });
        InFlightTicket { loads: self, id }
    }

    fn mark_stale(&self, matches: impl Fn(&str) -> bool) {
        for load in self.lock().iter_mut() {
            if matches(&load.key) {
                load.stale = true;
            }
        }
    }
}

impl InFlightTicket<'_> {
    fn is_stale(&self) -> bool {
        self.loads
            .lock()
            .iter()
            .any(|load| load.id == self.id && load.stale)
    }
}

impl Drop for InFlightTicket<'_> {
    fn drop(&mut self) {
        self.loads.lock().retain(|load| load.id != self.id);
    }
}

pub(crate) async fn cached_json_payload<T, F, Fut>(
    state: &AppState,
    cache_key: String,
    ttl: StdDuration,
    loader: F,
) -> Result<T, ApiError>
where
    T: Serialize + DeserializeOwned,
    F: FnOnce() -> Fut,
    Fut: Future<Output = Result<T, ApiError>>,
{
    load_through(
        &state.response_cache,
        &state.response_cache_load_locks,
        &state.response_cache_loads.per_user,
        cache_key,
        ttl,
        loader,
    )
    .await
}

// For payloads every viewer shares. Ordinary writes do not clear this cache, or
// one busy area would keep the whole country cold. Moderation still clears it.
// Its load locks are separate, so a slow shared load never holds up a per-user miss.
pub(crate) async fn cached_shared_json_payload<T, F, Fut>(
    state: &AppState,
    cache_key: String,
    ttl: StdDuration,
    loader: F,
) -> Result<T, ApiError>
where
    T: Serialize + DeserializeOwned,
    F: FnOnce() -> Fut,
    Fut: Future<Output = Result<T, ApiError>>,
{
    load_through(
        &state.shared_response_cache,
        &state.shared_response_cache_load_locks,
        &state.response_cache_loads.shared,
        cache_key,
        ttl,
        loader,
    )
    .await
}

async fn load_through<T, F, Fut>(
    store: &ResponseCache,
    load_locks: &[Mutex<()>],
    in_flight: &InFlightLoads,
    cache_key: String,
    ttl: StdDuration,
    loader: F,
) -> Result<T, ApiError>
where
    T: Serialize + DeserializeOwned,
    F: FnOnce() -> Fut,
    Fut: Future<Output = Result<T, ApiError>>,
{
    if let Some(bytes) = cached_bytes(store, &cache_key).await {
        return serde_json::from_slice(&bytes).map_err(ApiError::internal);
    }

    // Serialize misses for the same hash shard. The second cache lookup after
    // acquiring the lock prevents a TTL boundary from stampeding PostgreSQL.
    let shard = cache_key.bytes().fold(0usize, |hash, byte| {
        hash.wrapping_mul(31).wrapping_add(byte as usize)
    }) % load_locks.len();
    let _load_guard = load_locks[shard].lock().await;
    if let Some(bytes) = cached_bytes(store, &cache_key).await {
        return serde_json::from_slice(&bytes).map_err(ApiError::internal);
    }

    let ticket = in_flight.start(&cache_key);
    let payload = loader().await?;
    let bytes = serde_json::to_vec(&payload).map_err(ApiError::internal)?;
    let mut cache = store.write().await;
    if ticket.is_stale() {
        return Ok(payload);
    }
    if cache.len() >= RESPONSE_CACHE_MAX_ENTRIES {
        let now = Instant::now();
        cache.retain(|_, entry| entry.expires_at > now);
        if cache.len() >= RESPONSE_CACHE_MAX_ENTRIES
            && let Some(oldest_key) = cache.keys().next().cloned()
        {
            cache.remove(&oldest_key);
        }
    }
    cache.insert(
        cache_key,
        CachedJsonPayload {
            bytes,
            expires_at: Instant::now() + ttl,
        },
    );

    Ok(payload)
}

// A read lock: hits are the hot path and must not queue behind each other. An
// expired entry stays until its key is loaded again or the store fills up.
async fn cached_bytes(store: &ResponseCache, cache_key: &str) -> Option<Vec<u8>> {
    let cache = store.read().await;
    cache
        .get(cache_key)
        .filter(|entry| entry.expires_at > Instant::now())
        .map(|entry| entry.bytes.clone())
}

pub(crate) async fn clear_response_cache(state: &AppState) {
    let mut cache = state.response_cache.write().await;
    cache.clear();
    state.response_cache_loads.per_user.mark_stale(|_| true);
}

// After any spot change: every viewer's spot lists, nothing else.
pub(crate) async fn clear_spot_list_cache(state: &AppState) {
    let is_spot_list = |key: &str| key.starts_with("spots:");
    let mut cache = state.response_cache.write().await;
    cache.retain(|key, _| !is_spot_list(key));
    state.response_cache_loads.per_user.mark_stale(is_spot_list);
}

// Every per-user key is `<namespace>:<version>:<user id>:...`, so a user's own
// write can drop just their entries without cooling the cache for everyone else.
pub(crate) async fn clear_user_response_cache(state: &AppState, user_id: &str) {
    let mut cache = state.response_cache.write().await;
    cache.retain(|key, _| !is_user_cache_key(key, user_id));
    state
        .response_cache_loads
        .per_user
        .mark_stale(|key| is_user_cache_key(key, user_id));
}

pub(crate) async fn clear_response_cache_prefix(state: &AppState, prefix: &str) {
    let mut cache = state.response_cache.write().await;
    cache.retain(|key, _| !key.starts_with(prefix));
    state
        .response_cache_loads
        .per_user
        .mark_stale(|key| key.starts_with(prefix));
}

fn is_user_cache_key(key: &str, user_id: &str) -> bool {
    key.splitn(3, ':')
        .nth(2)
        .and_then(|rest| rest.strip_prefix(user_id))
        .is_some_and(|rest| rest.starts_with(':'))
}

pub(crate) async fn clear_all_response_caches(state: &AppState) {
    clear_response_cache(state).await;
    {
        let mut shared = state.shared_response_cache.write().await;
        shared.clear();
        state.response_cache_loads.shared.mark_stale(|_| true);
    }
    clear_spot_cards(state).await;
    // Bans and restrictions hide posts without touching them, so the live map
    // cannot name places; open maps reload what they show.
    state.live_spots.publish(LiveEvent::Resync);
}
