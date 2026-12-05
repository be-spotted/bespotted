use super::*;

pub(super) fn test_state(db: PgPool) -> AppState {
    AppState {
        db,
        http_client: reqwest::Client::new(),
        clerk_api_base_url: "http://127.0.0.1:1/v1".to_string(),
        clerk_secret_key: None,
        issuer: "https://example.com".to_string(),
        authorized_parties: Vec::new(),
        admin_user_ids: Arc::new(HashSet::from([
            "admin".to_string(),
            "admin2".to_string(),
            "admin3".to_string(),
        ])),
        account_restrictions_enabled: true,
        account_restrictions_solo_operator: false,
        runtime_features: RuntimeFeatureConfig::default(),
        jwks: Arc::new(RwLock::new(CachedJwks::default())),
        jwks_refresh_lock: Arc::new(Mutex::new(())),
        response_cache: Arc::new(RwLock::new(HashMap::new())),
        shared_response_cache: Arc::new(RwLock::new(HashMap::new())),
        response_cache_loads: Arc::default(),
        spot_cards: Arc::new(RwLock::new(SpotCardStore::default())),
        shared_response_cache_load_locks: Arc::new((0..64).map(|_| Mutex::new(())).collect()),
        known_accounts: Arc::new(RwLock::new(HashSet::new())),
        response_cache_load_locks: Arc::new((0..64).map(|_| Mutex::new(())).collect()),
        moderation_cache: Arc::new(RwLock::new(HashMap::new())),
        moderation_cooldowns: Arc::new(ModerationCooldowns::default()),
        moderation_metrics: Arc::new(ModerationProviderMetrics::default()),
        moderation_provider_timeout: StdDuration::from_millis(
            DEFAULT_MODERATION_PROVIDER_TIMEOUT_MS,
        ),
        moderation_provider_cooldown: StdDuration::from_secs(
            DEFAULT_MODERATION_PROVIDER_COOLDOWN_SECONDS,
        ),
        local_moderation_semaphore: Arc::new(Semaphore::new(
            DEFAULT_LOCAL_MODERATION_CONCURRENCY as usize,
        )),
        openai_api_key: None,
        image_moderation: None,
        openai_moderation_api_url: "https://api.openai.com/v1/moderations".to_string(),
        openai_model: "omni-moderation-latest".to_string(),
        moderation_fail_open: false,
        polish_guard_api_url: None,
        moderation_judge: None,
        polish_guard_model: "test-polish-guard".into(),
        polish_guard_threshold: 0.5,
        tile_upstream_base_url: DEFAULT_TILE_UPSTREAM_BASE_URL.to_string(),
        tile_http_client: reqwest::Client::new(),
        tile_proxy_semaphore: Arc::new(Semaphore::new(16)),
        media_processing_semaphore: Arc::new(Semaphore::new(1)),
        account_export_semaphore: Arc::new(Semaphore::new(1)),
        media_url_signer: Arc::new(
            MediaUrlSigner::new(
                "test-only-media-signing-secret-with-more-than-forty-three-bytes",
                StdDuration::from_secs(600),
            )
            .unwrap(),
        ),
        metrics_bearer_token: Some(Arc::from(
            "test-only-metrics-bearer-token-with-at-least-forty-three-bytes",
        )),
        http_metrics: Arc::new(HttpMetrics::default()),
        push: Arc::new(PushService::new(test_push_config("http://127.0.0.1:1")).unwrap()),
        live_spots: LiveSpots::default(),
        posthog: Arc::new(crate::posthog_query::PosthogQueries::disabled()),
    }
}

pub(super) fn test_push_config(expo_api_base_url: &str) -> PushConfig {
    PushConfig {
        delivery_enabled: true,
        expo_api_base_url: expo_api_base_url.to_string(),
        expo_access_token: None,
        vapid: None,
        max_per_user_per_hour: 10,
        allow_any_web_push_host: false,
    }
}
