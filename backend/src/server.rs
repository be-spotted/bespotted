use crate::ip_rate_limit::{
    AccountRateLimiter, asset_router, enforce_account_limit, public_api_router,
};
use crate::routes::scheduled_spot_publisher::spawn_scheduled_spot_worker;
use crate::routes::scheduled_spots::{cancel_scheduled_spot, list_scheduled_spots, schedule_spot};
use crate::secrets::load_optional_secret;
use crate::*;
use tower_http::timeout::TimeoutLayer;

pub(crate) const MAX_DEFAULT_REQUEST_BODY_BYTES: usize = 64 * 1024;
// Above the worst case of text moderation (a slot wait plus two provider tries),
// so a slow guard reaches its own cooldown instead of this timeout.
const PROTECTED_REQUEST_TIMEOUT: StdDuration = StdDuration::from_secs(60);

pub(crate) async fn run() -> anyhow::Result<()> {
    if env::var_os("CLERK_ISSUER").is_none() {
        dotenvy::dotenv().ok();
    }

    tracing_subscriber::fmt()
        .with_env_filter(tracing_subscriber::EnvFilter::from_default_env())
        .init();

    let database_url = env::var("DATABASE_URL").unwrap_or_else(|_| {
        "postgres://bespotted:bespotted-dev-change-me@127.0.0.1:5432/bespotted".into()
    });
    let issuer = env::var("CLERK_ISSUER")
        .context("CLERK_ISSUER is required")?
        .trim()
        .to_owned();
    let issuer = issuer
        .strip_suffix('/')
        .filter(|_| !issuer.ends_with("//"))
        .unwrap_or(&issuer)
        .to_owned();
    let clerk_secret_key = load_optional_secret("CLERK_SECRET_KEY", "CLERK_SECRET_KEY_FILE")?;
    let clerk_api_base_url = env::var("CLERK_BACKEND_API_URL")
        .ok()
        .map(|value| value.trim_end_matches('/').to_owned())
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| "https://api.clerk.com/v1".into());
    let authorized_parties =
        parse_authorized_parties(&env::var("CLERK_AUTHORIZED_PARTIES").unwrap_or_default())?;
    let admin_user_ids = parse_admin_user_ids(&env::var("ADMIN_USER_IDS").unwrap_or_default())?;
    let AccountRestrictionConfig {
        enabled: account_restrictions_enabled,
        solo_operator: account_restrictions_solo_operator,
    } = read_account_restriction_config(admin_user_ids.len())?;
    let runtime_features = RuntimeFeatureConfig::from_env()?;
    let rate_limit_bypass_user_ids_count =
        rate_limit_bypass_user_ids(&env::var(RATE_LIMIT_BYPASS_USER_IDS_ENV).unwrap_or_default())
            .len();
    let metrics_bearer_token = env::var("METRICS_BEARER_TOKEN")
        .ok()
        .map(|value| value.trim().to_owned())
        .filter(|value| !value.is_empty());
    let openai_api_key = load_optional_secret("OPENAI_API_KEY", "OPENAI_API_KEY_FILE")?;
    let openai_moderation_api_url = env::var("OPENAI_MODERATION_API_URL")
        .ok()
        .map(|url| url.trim().to_owned())
        .filter(|url| !url.is_empty())
        .unwrap_or_else(|| "https://api.openai.com/v1/moderations".into());
    let image_moderation =
        load_image_moderation(&openai_moderation_api_url, is_production_environment())?;
    let openai_model = env::var("OPENAI_MODERATION_MODEL")
        .ok()
        .map(|model| model.trim().to_owned())
        .filter(|model| !model.is_empty())
        .unwrap_or_else(|| "omni-moderation-latest".into());
    let moderation_fail_open = env::var("MODERATION_FAIL_OPEN")
        .map(|value| parse_bool(&value))
        .unwrap_or(false);
    let legal_documents_approved =
        env::var("LEGAL_DOCUMENTS_APPROVED").is_ok_and(|value| value == "true");
    let moderation_provider_timeout = StdDuration::from_millis(bounded_env_u64(
        "MODERATION_PROVIDER_TIMEOUT_MS",
        DEFAULT_MODERATION_PROVIDER_TIMEOUT_MS,
        100,
        30_000,
    )?);
    let moderation_provider_cooldown = StdDuration::from_secs(bounded_env_u64(
        "MODERATION_PROVIDER_COOLDOWN_SECONDS",
        DEFAULT_MODERATION_PROVIDER_COOLDOWN_SECONDS,
        1,
        3_600,
    )?);
    let local_moderation_concurrency = bounded_env_u64(
        "LOCAL_MODERATION_CONCURRENCY",
        DEFAULT_LOCAL_MODERATION_CONCURRENCY,
        1,
        64,
    )? as usize;
    let polish_guard_api_url = env::var("POLISH_GUARD_API_URL")
        .or_else(|_| env::var("BIELIK_MODERATION_API_URL"))
        .ok()
        .map(|value| value.trim().to_owned())
        .filter(|value| !value.is_empty());
    let polish_guard_model = env::var("POLISH_GUARD_MODEL")
        .or_else(|_| env::var("BIELIK_MODERATION_MODEL"))
        .ok()
        .map(|value| value.trim().to_owned())
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| {
            "speakleash/Bielik-Guard-0.1B-v1.1@8667df307bf9cdee6bce78919d10f8c18c2cf53e".into()
        });
    let polish_guard_threshold = bounded_env_f64("POLISH_GUARD_THRESHOLD", 0.5, 0.0, 1.0)?;
    let moderation_judge = ModerationJudge::from_env()?;
    let tile_upstream_base_url = env::var("TILE_UPSTREAM_BASE_URL")
        .ok()
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| DEFAULT_TILE_UPSTREAM_BASE_URL.into())
        .trim_end_matches('/')
        .to_owned();
    let public_base_url = env::var("PUBLIC_BASE_URL").ok();
    let tile_public_base_url = env::var("TILE_PUBLIC_BASE_URL").ok();
    let media_url_signing_secret = env::var("MEDIA_URL_SIGNING_SECRET").ok();
    let bind_addr = env::var("BIND_ADDR")
        .ok()
        .map(|value| value.trim().to_owned())
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| "0.0.0.0:8787".into());
    let media_processing_concurrency = env::var("MEDIA_PROCESSING_CONCURRENCY")
        .ok()
        .and_then(|value| value.parse::<usize>().ok())
        .unwrap_or(2)
        .clamp(1, 4);

    validate_production_backend_config(&ProductionBackendConfig {
        database_url: &database_url,
        issuer: &issuer,
        clerk_api_base_url: &clerk_api_base_url,
        clerk_secret_key: clerk_secret_key.as_deref(),
        authorized_parties_count: authorized_parties.len(),
        public_base_url: public_base_url.as_deref(),
        tile_public_base_url: tile_public_base_url.as_deref(),
        tile_upstream_base_url: &tile_upstream_base_url,
        openai_api_key: openai_api_key.as_deref(),
        openai_api_url: &openai_moderation_api_url,
        polish_guard_api_url: polish_guard_api_url.as_deref(),
        moderation_judge_url: moderation_judge.as_ref().map(ModerationJudge::url),
        moderation_fail_open,
        legal_documents_approved,
        media_url_signing_secret: media_url_signing_secret.as_deref(),
        admin_user_ids_count: admin_user_ids.len(),
        account_restrictions_enabled,
        account_restrictions_solo_operator,
        metrics_bearer_token: metrics_bearer_token.as_deref(),
        rate_limit_bypass_user_ids_count,
    })?;

    if openai_api_key.is_none() && polish_guard_api_url.is_none() {
        tracing::warn!("No moderation endpoint configured: content checks are skipped.");
    } else if moderation_fail_open {
        tracing::warn!(
            "External moderation uses fail-open mode for transient provider errors. Local anti-spam checks still apply."
        );
    }
    if metrics_bearer_token.is_none() {
        tracing::warn!("METRICS_BEARER_TOKEN is empty, so /metrics will reject every request.");
    }
    if account_restrictions_solo_operator {
        tracing::warn!(
            "Solo-operator account bans are enabled: the single admin can ban and restore accounts without a second reviewer."
        );
    } else if !account_restrictions_enabled {
        tracing::warn!(
            "New account restrictions are disabled; reporting, content moderation and audited restoration remain available."
        );
    }
    if !runtime_features.spot_creation_enabled {
        tracing::warn!("Spot creation is disabled by SPOT_CREATION_ENABLED=false.");
    }
    if !runtime_features.feedback_enabled {
        tracing::warn!("Feedback submission is disabled by FEEDBACK_ENABLED=false.");
    }

    initialize_media_storage().await?;
    tokio::fs::create_dir_all("uploads/avatars").await?;
    tokio::fs::create_dir_all("uploads/media").await?;
    let db = connect_database_pool(&database_url).await?;
    warn_if_database_role_is_superuser(&db).await?;
    run_database_migrations(&db).await?;
    let cors = configured_cors_layer()?;
    let http_client = reqwest::Client::builder()
        .connect_timeout(OUTBOUND_HTTP_CONNECT_TIMEOUT)
        .timeout(OUTBOUND_HTTP_TIMEOUT)
        .user_agent("bespotted-api/0.1")
        .build()?;
    let tile_http_client = reqwest::Client::builder()
        .connect_timeout(StdDuration::from_secs(2))
        .timeout(StdDuration::from_secs(8))
        .user_agent("bespotted-tile-gateway/0.1")
        .build()?;
    let tile_proxy_concurrency = env::var("TILE_PROXY_CONCURRENCY")
        .ok()
        .and_then(|value| value.parse::<usize>().ok())
        .unwrap_or(16)
        .clamp(1, 128);
    let media_url_signer = Arc::new(load_media_url_signer()?);
    let push = Arc::new(PushService::new(PushConfig::from_env()?)?);

    let state = AppState {
        db,
        posthog: Arc::new(PosthogQueries::from_env(http_client.clone())?),
        http_client,
        clerk_api_base_url,
        clerk_secret_key: clerk_secret_key.map(Arc::<str>::from),
        issuer,
        authorized_parties,
        admin_user_ids: Arc::new(admin_user_ids),
        account_restrictions_enabled,
        account_restrictions_solo_operator,
        runtime_features,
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
        moderation_provider_timeout,
        moderation_provider_cooldown,
        local_moderation_semaphore: Arc::new(Semaphore::new(local_moderation_concurrency)),
        openai_api_key,
        image_moderation,
        openai_moderation_api_url,
        openai_model,
        moderation_fail_open,
        polish_guard_api_url,
        polish_guard_model,
        polish_guard_threshold,
        moderation_judge,
        tile_upstream_base_url,
        tile_http_client,
        tile_proxy_semaphore: Arc::new(Semaphore::new(tile_proxy_concurrency)),
        media_processing_semaphore: Arc::new(Semaphore::new(media_processing_concurrency)),
        account_export_semaphore: Arc::new(Semaphore::new(1)),
        media_url_signer,
        metrics_bearer_token: metrics_bearer_token.map(Arc::<str>::from),
        http_metrics: Arc::new(HttpMetrics::default()),
        push,
        live_spots: LiveSpots::default(),
    };

    spawn_media_lifecycle_worker(state.clone(), MediaLifecycleConfig::from_env());
    spawn_account_deletion_worker(state.clone());
    spawn_push_worker(state.clone());
    spawn_scheduled_spot_worker(state.clone());
    spawn_judge_backlog_worker(state.clone());
    crate::moderation_lab::spawn_moderation_lab(state.clone());
    spawn_live_spot_listener(state.clone());
    routes::sign_in_avatar::spawn_sign_in_avatar_backfill(state.clone());
    let live_spots = state.live_spots.clone();

    let upload_budget = middleware::from_fn_with_state(
        Arc::new(Semaphore::new(UPLOAD_MEMORY_BUDGET_MIB)),
        reserve_upload_memory,
    );
    let long_running = Router::new()
        .route(
            "/api/spots",
            post(create_spot)
                .layer(DefaultBodyLimit::max(MAX_MEDIA_MULTIPART_BYTES))
                .layer(upload_budget.clone()),
        )
        .route(
            "/api/spots/scheduled",
            post(schedule_spot)
                .layer(DefaultBodyLimit::max(MAX_MEDIA_MULTIPART_BYTES))
                .layer(upload_budget.clone()),
        )
        .route("/api/users/me/export", get(export_current_user_data))
        // Deletion removes stored media and the sign-in identity after its commit.
        .route(
            "/api/users/me",
            axum::routing::delete(delete_current_user_data),
        )
        .route(
            "/api/users/me/avatar",
            post(update_current_user_avatar)
                .layer(DefaultBodyLimit::max(MAX_PROFILE_IMAGE_MULTIPART_BYTES))
                .layer(upload_budget.clone()),
        )
        .route(
            "/api/users/me/cover",
            post(update_current_user_cover)
                .layer(DefaultBodyLimit::max(MAX_PROFILE_IMAGE_MULTIPART_BYTES))
                .layer(upload_budget.clone()),
        );
    let protected = Router::new()
        .route("/api/hubs", get(list_hubs))
        .merge(spot_reads_router())
        .route("/api/spots/scheduled", get(list_scheduled_spots))
        .route("/api/spots/top-replies", get(list_top_replies))
        .route(
            "/api/spots/views",
            post(crate::routes::spot_views::record_spot_views),
        )
        .route(
            "/api/spots/scheduled/{id}",
            axum::routing::delete(cancel_scheduled_spot),
        )
        .route(
            "/api/spots/{id}",
            get(get_spot).patch(update_spot).delete(delete_spot),
        )
        .route("/api/spots/{id}/like", post(toggle_like))
        .route("/api/spots/{id}/save", post(toggle_save))
        .route(
            "/api/spots/{id}/replies",
            get(list_replies).post(create_reply),
        )
        .route(
            "/api/replies/{id}",
            patch(update_reply).delete(delete_reply),
        )
        .route("/api/replies/{id}/like", post(toggle_reply_like))
        .route(
            "/api/users/me",
            get(get_current_user_profile).put(update_current_user_profile),
        )
        .route("/api/users/me/profile", post(create_current_user_profile))
        .route(
            "/api/users/me/avatar",
            axum::routing::delete(routes::sign_in_avatar::remove_current_user_avatar),
        )
        .route(
            "/api/users/me/handle-suggestion",
            get(suggest_profile_handle),
        )
        .route(
            "/api/legal/acceptance",
            get(get_legal_acceptance).post(accept_legal),
        )
        .route("/api/legal/analytics-consent", put(set_analytics_consent))
        .route("/api/users/search", get(search_user_profiles))
        .route("/api/users/me/followed", get(list_followed_people))
        .route("/api/users/me/follow-back", get(list_follow_back))
        .route("/api/users/{id}", get(get_user_profile))
        .route("/api/users/{id}/spots", get(list_user_spots))
        .route("/api/users/{id}/followers", get(list_user_followers))
        .route("/api/users/{id}/following", get(list_user_following))
        .route("/api/users/{id}/friends", get(list_user_friends))
        .route(
            "/api/users/{id}/follow",
            post(follow_user).delete(unfollow_user),
        )
        .route(
            "/api/users/{id}/block",
            post(block_user).delete(unblock_user),
        )
        .route(
            "/api/notifications",
            get(list_notifications).post(mark_notifications_read),
        )
        .merge(notification_dismiss_router())
        .merge(crate::routes::inbox::inbox_router())
        .merge(crate::routes::admin_calendar::admin_calendar_router(
            Arc::new(crate::routes::admin_calendar::OperatorCalendar::from_env(
                state.http_client.clone(),
            )?),
        ))
        .route("/api/push/register", post(register_push_subscription))
        .route("/api/reports", post(create_report))
        .route("/api/feedback", post(create_feedback))
        .route("/api/admin/status", get(get_admin_status))
        .route(
            "/api/admin/stats",
            get(crate::routes::admin_stats::get_operator_stats),
        )
        .route("/api/admin/reports", get(list_admin_reports))
        .route("/api/admin/reports/{id}", patch(review_admin_report))
        .route("/api/admin/moderation/cases", get(list_moderation_cases))
        .route(
            "/api/admin/moderation/cases/{id}",
            patch(review_moderation_case),
        )
        .route(
            "/api/admin/moderation/cases/{id}/hide",
            post(hide_moderation_case_target),
        )
        .route(
            "/api/admin/moderation/hidden",
            get(list_hidden_moderation_items),
        )
        .route("/api/admin/feedback", get(list_feedback))
        .route("/api/admin/feedback/{id}", patch(review_feedback))
        .merge(crate::routes::account_restrictions::account_restriction_router())
        .route(
            "/api/admin/moderation/actions/restore",
            post(restore_moderation_target),
        )
        .route(
            "/api/admin/moderation/actions/hide",
            post(hide_moderation_target),
        )
        .route(
            "/api/admin/moderation/actions/ban-author",
            post(ban_content_author),
        )
        .merge(crate::routes::admin_content::admin_content_router())
        .merge(crate::routes::admin_moderation_lab::moderation_lab_router())
        .merge(crate::routes::place_hubs::place_hub_admin_router())
        .merge(crate::routes::admin_audience::admin_analytics_router())
        .merge(crate::routes::direct_messages::direct_message_router())
        .merge(crate::routes::friends_privacy::friends_privacy_router())
        .layer(TimeoutLayer::with_status_code(
            StatusCode::SERVICE_UNAVAILABLE,
            PROTECTED_REQUEST_TIMEOUT,
        ))
        .merge(long_running)
        .layer(middleware::from_fn_with_state(
            Arc::new(AccountRateLimiter::from_env()?),
            enforce_account_limit,
        ))
        .layer(middleware::from_fn_with_state(state.clone(), authenticate));

    let public = public_api_router()?;

    let app = Router::new()
        .route("/metrics", get(prometheus_metrics))
        .merge(asset_router()?)
        .merge(public)
        .merge(live_spots_router()?)
        .merge(protected)
        .layer(DefaultBodyLimit::max(MAX_DEFAULT_REQUEST_BODY_BYTES))
        .layer(api_compression_layer())
        .layer(cors)
        .layer(
            TraceLayer::new_for_http().make_span_with(|request: &Request<Body>| {
                let route = matched_route_label(request);
                tracing::info_span!(
                    "http_request",
                    method = %request.method(),
                    route = route,
                )
            }),
        )
        .layer(middleware::from_fn(enforce_transport_security))
        .layer(middleware::from_fn_with_state(
            state.clone(),
            observe_http_request,
        ))
        .with_state(state);

    let listener = tokio::net::TcpListener::bind(&bind_addr).await?;
    tracing::info!("Bespotted API listening on {}", listener.local_addr()?);
    axum::serve(
        listener,
        app.into_make_service_with_connect_info::<std::net::SocketAddr>(),
    )
    .with_graceful_shutdown(async move {
        shutdown().await;
        live_spots.close();
    })
    .await?;
    Ok(())
}

pub(crate) fn bounded_env_u64(name: &str, default: u64, minimum: u64, maximum: u64) -> Result<u64> {
    let Some(raw) = env::var(name).ok() else {
        return Ok(default);
    };
    let value = raw
        .parse::<u64>()
        .with_context(|| format!("{name} must be an integer"))?;
    if !(minimum..=maximum).contains(&value) {
        anyhow::bail!("{name} must be between {minimum} and {maximum}");
    }
    Ok(value)
}

fn bounded_env_f64(name: &str, default: f64, minimum: f64, maximum: f64) -> Result<f64> {
    let Some(raw) = env::var(name).ok() else {
        return Ok(default);
    };
    let value = raw
        .parse::<f64>()
        .with_context(|| format!("{name} must be a number"))?;
    if !value.is_finite() || !(minimum..=maximum).contains(&value) {
        anyhow::bail!("{name} must be between {minimum} and {maximum}");
    }
    Ok(value)
}
