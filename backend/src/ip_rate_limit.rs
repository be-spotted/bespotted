use crate::server::bounded_env_u64;
use crate::*;
use axum::extract::ConnectInfo;
use axum::http::HeaderMap;
use std::net::{IpAddr, SocketAddr};
use std::sync::Mutex as StdMutex;
use tower_http::timeout::TimeoutLayer;

const DEFAULT_PUBLIC_RATE_LIMIT_BURST: u64 = 300;
const DEFAULT_PUBLIC_RATE_LIMIT_PER_MINUTE: u64 = 600;
const DEFAULT_PUBLIC_REQUEST_TIMEOUT_SECONDS: u64 = 15;
// A map view pulls many tiles and a feed many images, and a whole campus can sit
// behind one address, so assets get a far higher allowance than the API.
const DEFAULT_ASSET_RATE_LIMIT_BURST: u64 = 3_000;
const DEFAULT_ASSET_RATE_LIMIT_PER_MINUTE: u64 = 6_000;
// Signed-in traffic is counted per account, so a campus behind one address is
// not one bucket, and one account cannot flood the database on its own.
const DEFAULT_ACCOUNT_RATE_LIMIT_BURST: u64 = 300;
const DEFAULT_ACCOUNT_RATE_LIMIT_PER_MINUTE: u64 = 600;
const MAX_TRACKED_CLIENTS: usize = 50_000;
const CF_CONNECTING_IP: &str = "cf-connecting-ip";

struct Bucket {
    tokens: f64,
    updated: Instant,
}

pub(crate) struct KeyedRateLimiter<K> {
    capacity: f64,
    refill_per_second: f64,
    max_clients: usize,
    buckets: StdMutex<HashMap<K, Bucket>>,
}

pub(crate) type IpRateLimiter = KeyedRateLimiter<IpAddr>;
pub(crate) type AccountRateLimiter = KeyedRateLimiter<String>;

pub(crate) fn public_api_router() -> anyhow::Result<Router<AppState>> {
    Ok(Router::new()
        .route("/api/public/hubs", get(list_public_hubs))
        .route("/api/public/spots", get(list_public_spots))
        .route("/api/public/spots/points", get(list_public_spot_points))
        .route(
            "/api/public/spots/cities",
            get(crate::routes::spot_cities::list_public_spot_cities),
        )
        .route(
            "/api/public/spots/top-replies",
            get(list_public_top_replies),
        )
        .route(
            "/api/public/spots/views",
            post(crate::routes::spot_views::record_public_spot_views),
        )
        .route("/api/public/spots/{id}", get(get_public_spot))
        .route("/api/public/spots/{id}/replies", get(list_public_replies))
        .route(
            "/api/public/users/search",
            get(crate::routes::profile_search::search_public_user_profiles),
        )
        .route("/api/public/users/{id}", get(get_public_user_profile))
        .route("/api/public/users/{id}/spots", get(list_public_user_spots))
        .route(
            "/api/public/users/{id}/friends",
            get(list_public_user_friends),
        )
        .route(
            "/api/public/users/{id}/following",
            get(list_public_user_following),
        )
        .route(
            "/api/place-hubs",
            get(crate::routes::place_hubs::list_place_hub_overrides),
        )
        .route("/share/spots/{id}", get(get_spot_share_preview))
        .route("/api/legal/version", get(get_legal_version))
        .route("/api/runtime-config", get(get_runtime_config))
        .route("/api/push/config", get(get_push_config))
        .route("/api/push/unregister", post(unregister_push_subscription))
        .route("/health", get(health_ready))
        .route("/health/ready", get(health_ready))
        .route("/health/live", get(health_live))
        .layer(TimeoutLayer::with_status_code(
            StatusCode::SERVICE_UNAVAILABLE,
            public_request_timeout_from_env()?,
        ))
        .layer(middleware::from_fn_with_state(
            Arc::new(IpRateLimiter::from_env()?),
            enforce_public_ip_limit,
        )))
}

pub(crate) fn asset_router() -> anyhow::Result<Router<AppState>> {
    Ok(Router::new()
        .route("/tiles/styles/{style}", get(get_tile_style))
        .route("/tiles/openfreemap/{*path}", get(proxy_openfreemap_asset))
        .route(
            "/uploads/{*path}",
            get(serve_signed_media).head(serve_signed_media),
        )
        .layer(middleware::from_fn_with_state(
            Arc::new(IpRateLimiter::assets_from_env()?),
            enforce_public_ip_limit,
        )))
}

fn public_request_timeout_from_env() -> anyhow::Result<StdDuration> {
    Ok(StdDuration::from_secs(bounded_env_u64(
        "PUBLIC_REQUEST_TIMEOUT_SECONDS",
        DEFAULT_PUBLIC_REQUEST_TIMEOUT_SECONDS,
        1,
        120,
    )?))
}

impl AccountRateLimiter {
    pub(crate) fn from_env() -> anyhow::Result<Self> {
        Ok(Self::new(
            bounded_env_u64(
                "ACCOUNT_RATE_LIMIT_BURST",
                DEFAULT_ACCOUNT_RATE_LIMIT_BURST,
                1,
                100_000,
            )?,
            bounded_env_u64(
                "ACCOUNT_RATE_LIMIT_PER_MINUTE",
                DEFAULT_ACCOUNT_RATE_LIMIT_PER_MINUTE,
                1,
                1_000_000,
            )?,
            MAX_TRACKED_CLIENTS,
        ))
    }
}

impl IpRateLimiter {
    pub(crate) fn check(&self, ip: IpAddr, now: Instant) -> Result<(), u64> {
        self.check_key(rate_limit_key(ip), now)
    }

    pub(crate) fn from_env() -> anyhow::Result<Self> {
        Ok(Self::new(
            bounded_env_u64(
                "PUBLIC_RATE_LIMIT_BURST",
                DEFAULT_PUBLIC_RATE_LIMIT_BURST,
                1,
                100_000,
            )?,
            bounded_env_u64(
                "PUBLIC_RATE_LIMIT_PER_MINUTE",
                DEFAULT_PUBLIC_RATE_LIMIT_PER_MINUTE,
                1,
                1_000_000,
            )?,
            MAX_TRACKED_CLIENTS,
        ))
    }

    fn assets_from_env() -> anyhow::Result<Self> {
        Ok(Self::new(
            bounded_env_u64(
                "ASSET_RATE_LIMIT_BURST",
                DEFAULT_ASSET_RATE_LIMIT_BURST,
                1,
                100_000,
            )?,
            bounded_env_u64(
                "ASSET_RATE_LIMIT_PER_MINUTE",
                DEFAULT_ASSET_RATE_LIMIT_PER_MINUTE,
                1,
                1_000_000,
            )?,
            MAX_TRACKED_CLIENTS,
        ))
    }
}

impl<K: std::hash::Hash + Eq> KeyedRateLimiter<K> {
    pub(crate) fn new(burst: u64, per_minute: u64, max_clients: usize) -> Self {
        Self {
            capacity: burst.max(1) as f64,
            refill_per_second: per_minute.max(1) as f64 / 60.0,
            max_clients: max_clients.max(1),
            buckets: StdMutex::new(HashMap::new()),
        }
    }

    pub(crate) fn check_key(&self, key: K, now: Instant) -> Result<(), u64> {
        let mut buckets = self
            .buckets
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        if buckets.len() >= self.max_clients && !buckets.contains_key(&key) {
            let (capacity, rate) = (self.capacity, self.refill_per_second);
            buckets.retain(|_, bucket| {
                let idle = now.saturating_duration_since(bucket.updated).as_secs_f64();
                bucket.tokens + idle * rate < capacity
            });
            if buckets.len() >= self.max_clients {
                buckets.clear();
            }
        }
        let bucket = buckets.entry(key).or_insert(Bucket {
            tokens: self.capacity,
            updated: now,
        });
        let elapsed = now.saturating_duration_since(bucket.updated).as_secs_f64();
        bucket.tokens = (bucket.tokens + elapsed * self.refill_per_second).min(self.capacity);
        bucket.updated = now;
        if bucket.tokens >= 1.0 {
            bucket.tokens -= 1.0;
            return Ok(());
        }
        Err(((1.0 - bucket.tokens) / self.refill_per_second)
            .ceil()
            .max(1.0) as u64)
    }

    #[cfg(test)]
    pub(crate) fn tracked_clients(&self) -> usize {
        self.buckets
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .len()
    }
}

// One IPv6 customer controls a whole /64, so counting single addresses would give
// them an endless supply of fresh buckets.
pub(crate) fn rate_limit_key(ip: IpAddr) -> IpAddr {
    match ip {
        IpAddr::V4(_) => ip,
        IpAddr::V6(v6) => match v6.to_ipv4_mapped() {
            Some(v4) => IpAddr::V4(v4),
            None => IpAddr::V6(std::net::Ipv6Addr::from(v6.to_bits() & (u128::MAX << 64))),
        },
    }
}

// The API port is published only on the host loopback, so a loopback or
// private peer is cloudflared (directly or through the Docker proxy) and its
// CF-Connecting-IP header can be trusted. Any other peer keys on itself.
pub(crate) fn client_ip(peer: IpAddr, headers: &HeaderMap) -> IpAddr {
    if !is_local_proxy(peer) {
        return peer;
    }
    headers
        .get(CF_CONNECTING_IP)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.trim().parse::<IpAddr>().ok())
        .unwrap_or(peer)
}

fn is_local_proxy(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => v4.is_loopback() || v4.is_private(),
        IpAddr::V6(v6) => match v6.to_ipv4_mapped() {
            Some(v4) => v4.is_loopback() || v4.is_private(),
            None => v6.is_loopback() || (v6.segments()[0] & 0xfe00) == 0xfc00,
        },
    }
}

pub(crate) async fn enforce_public_ip_limit(
    State(limiter): State<Arc<IpRateLimiter>>,
    request: Request,
    next: Next,
) -> Response {
    let peer = request
        .extensions()
        .get::<ConnectInfo<SocketAddr>>()
        .map(|info| info.0.ip());
    if let Some(peer) = peer
        && let Err(retry_after) = limiter.check(client_ip(peer, request.headers()), Instant::now())
    {
        return too_many_requests(retry_after);
    }
    next.run(request).await
}

/// Runs after `authenticate`, so the account id is known.
pub(crate) async fn enforce_account_limit(
    State(limiter): State<Arc<AccountRateLimiter>>,
    request: Request,
    next: Next,
) -> Response {
    if let Some(user) = request.extensions().get::<UserId>()
        && let Err(retry_after) = limiter.check_key(user.0.clone(), Instant::now())
    {
        return too_many_requests(retry_after);
    }
    next.run(request).await
}

fn too_many_requests(retry_after: u64) -> Response {
    let mut response =
        ApiError::TooManyRequests("Zbyt wiele zapytań. Spróbuj ponownie za chwilę.".into())
            .into_response();
    response
        .headers_mut()
        .insert(header::RETRY_AFTER, retry_after.into());
    response
}
