use std::{
    collections::{HashMap, HashSet},
    env,
    future::Future,
    sync::Arc,
    time::{Duration as StdDuration, Instant},
};

use anyhow::{Context, Result};
use axum::{
    Extension, Json, Router,
    body::Body,
    extract::{DefaultBodyLimit, Multipart, Path, Query, Request, State},
    http::{StatusCode, header},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{get, patch, post, put},
};
use chrono::{DateTime, Duration as ChronoDuration, Utc};
use jsonwebtoken::{Algorithm, DecodingKey, Validation, decode, decode_header};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use serde_json::Value;
use sqlx::{FromRow, PgPool, Postgres, QueryBuilder, postgres::PgPoolOptions};
use tokio::sync::{Mutex, RwLock, Semaphore};
use tower_http::{cors::CorsLayer, trace::TraceLayer};
use uuid::Uuid;

mod account_data;
mod account_deletion;
mod account_restriction;
mod account_restriction_store;
mod admin;
mod auth;
mod cache;
mod compression;
mod cors;
mod database;
mod error;
mod error_reason;
mod geo;
mod health;
mod ip_rate_limit;
mod legal;
mod live_spots;
mod media;
mod media_access;
mod media_lifecycle;
mod media_migration;
mod media_url_window;
mod media_variants;
mod media_worker;
mod metrics;
mod moderation;
mod moderation_action_store;
mod moderation_actions;
mod moderation_bielik;
mod moderation_case_hide;
mod moderation_case_store;
mod moderation_direct_hide;
mod moderation_grounds;
mod moderation_judge;
mod moderation_judge_backlog;
mod moderation_judge_hide;
mod moderation_judge_holds;
mod moderation_lab;
mod moderation_media;
mod moderation_metrics;
mod moderation_notices;
mod moderation_openai;
mod moderation_provider;
mod object_storage;
mod owner_alerts;
mod posthog_query;
mod production;
mod profile_validation;
mod push_config;
mod push_crypto;
mod push_delivery;
mod push_messages;
mod push_transport;
mod rate_limit;
mod report_outcome;
mod routes;
mod runtime_config;
mod secrets;
mod server;
mod spot_cards;
mod spot_pictures;
mod transport_security;
mod upload_limits;
mod uploads;
mod video_processing;

use account_data::*;
use account_deletion::*;
use account_restriction::*;
use account_restriction_store::*;
use admin::*;
use auth::*;
use cache::*;
use compression::*;
use cors::*;
use database::*;
use error::*;
use geo::*;
use health::*;
use legal::*;
use live_spots::*;
use media::*;
use media_access::*;
use media_lifecycle::*;
use media_url_window::*;
use media_variants::*;
use media_worker::*;
use metrics::*;
use moderation::*;
use moderation_actions::*;
use moderation_case_hide::*;
use moderation_case_store::*;
use moderation_direct_hide::*;
use moderation_grounds::*;
use moderation_judge::*;
use moderation_judge_backlog::*;
use moderation_judge_hide::*;
use moderation_judge_holds::*;
use moderation_metrics::*;
use moderation_notices::*;
use moderation_provider::*;
use object_storage::*;
use owner_alerts::*;
use posthog_query::PosthogQueries;
use production::*;
use profile_validation::*;
use push_config::*;
use push_crypto::*;
use push_delivery::*;
use push_transport::*;
use rate_limit::*;
use report_outcome::*;
use routes::account::*;
use routes::account_restrictions::*;
use routes::admin_direct_actions::*;
use routes::admin_hidden::*;
use routes::admin_moderation_cases::*;
use routes::admin_reports::*;
use routes::feedback::*;
use routes::followed_people::*;
use routes::friends_privacy::*;
use routes::hubs::*;
use routes::notifications::*;
use routes::profile_handles::*;
use routes::profile_search::*;
use routes::profile_update::*;
use routes::profiles::*;
use routes::public_read::*;
use routes::push::*;
use routes::relations::*;
use routes::replies::*;
use routes::reply_updates::*;
use routes::reports::*;
use routes::spot_anonymity::*;
use routes::spot_creation::*;
use routes::spot_helpers::*;
use routes::spot_persistence::*;
use routes::spot_points::*;
use routes::spot_share::*;
use routes::spot_updates::*;
use routes::spots::*;
use routes::tiles::*;
use routes::top_replies::*;
use runtime_config::*;
use spot_cards::*;
use spot_pictures::*;
use transport_security::*;
use upload_limits::*;
use uploads::*;
use video_processing::*;

#[derive(Clone)]
struct AppState {
    db: PgPool,
    http_client: reqwest::Client,
    clerk_api_base_url: String,
    clerk_secret_key: Option<Arc<str>>,
    issuer: String,
    authorized_parties: Vec<String>,
    admin_user_ids: Arc<HashSet<String>>,
    account_restrictions_enabled: bool,
    account_restrictions_solo_operator: bool,
    runtime_features: RuntimeFeatureConfig,
    jwks: Arc<RwLock<CachedJwks>>,
    jwks_refresh_lock: Arc<Mutex<()>>,
    response_cache: Arc<RwLock<HashMap<String, CachedJsonPayload>>>,
    shared_response_cache: Arc<RwLock<HashMap<String, CachedJsonPayload>>>,
    response_cache_loads: Arc<ResponseCacheLoads>,
    shared_response_cache_load_locks: Arc<Vec<Mutex<()>>>,
    known_accounts: Arc<RwLock<HashSet<String>>>,
    spot_cards: Arc<RwLock<SpotCardStore>>,
    response_cache_load_locks: Arc<Vec<Mutex<()>>>,
    moderation_cache: Arc<RwLock<HashMap<String, CachedModerationDecision>>>,
    moderation_cooldowns: Arc<ModerationCooldowns>,
    moderation_metrics: Arc<ModerationProviderMetrics>,
    moderation_provider_timeout: StdDuration,
    moderation_provider_cooldown: StdDuration,
    local_moderation_semaphore: Arc<Semaphore>,
    openai_api_key: Option<String>,
    image_moderation: Option<ImageModeration>,
    openai_moderation_api_url: String,
    openai_model: String,
    moderation_fail_open: bool,
    polish_guard_api_url: Option<String>,
    polish_guard_model: String,
    polish_guard_threshold: f64,
    moderation_judge: Option<ModerationJudge>,
    tile_upstream_base_url: String,
    tile_http_client: reqwest::Client,
    tile_proxy_semaphore: Arc<Semaphore>,
    media_processing_semaphore: Arc<Semaphore>,
    account_export_semaphore: Arc<Semaphore>,
    media_url_signer: Arc<MediaUrlSigner>,
    metrics_bearer_token: Option<Arc<str>>,
    http_metrics: Arc<HttpMetrics>,
    push: Arc<PushService>,
    live_spots: LiveSpots,
    posthog: Arc<PosthogQueries>,
}

#[derive(Default)]
struct CachedJwks {
    set: Option<JwkSet>,
    refreshed_at: Option<Instant>,
    refresh_attempted_at: Option<Instant>,
}

#[derive(Clone)]
struct CachedJsonPayload {
    bytes: Vec<u8>,
    expires_at: Instant,
}

#[derive(Clone, Debug)]
struct UserId(String);

#[derive(Clone, Debug, Deserialize)]
struct JwkSet {
    keys: Vec<Jwk>,
}

#[derive(Clone, Debug, Deserialize)]
struct Jwk {
    kid: String,
    n: String,
    e: String,
    kty: String,
}

#[derive(Clone, Debug, FromRow, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Spot {
    id: String,
    latitude: f64,
    longitude: f64,
    caption: String,
    topics: String,
    is_meetup: bool,
    meetup_at: Option<String>,
    meetup_starts_at: Option<DateTime<Utc>>,
    image_url: Option<String>,
    media_kind: Option<String>,
    media_url: Option<String>,
    media_mime: Option<String>,
    is_anonymous: bool,
    author_id: String,
    author_handle: String,
    author_name: String,
    author_avatar: Option<String>,
    created_at: DateTime<Utc>,
    expires_at: DateTime<Utc>,
    visibility: String,
    mine: bool,
    likes_count: i64,
    saves_count: i64,
    replies_count: i64,
    liked: bool,
    saved: bool,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    author_shadowed: bool,
    #[sqlx(default)]
    #[serde(default)]
    mentions: routes::mentions::MentionList,
    #[sqlx(flatten)]
    #[serde(flatten)]
    image: SpotImageSizes,
    #[sqlx(default)]
    #[serde(skip)]
    extra_pictures: StoredPictureList,
    #[sqlx(skip)]
    #[serde(default)]
    pictures: Vec<SpotPicture>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct UserProfile {
    id: String,
    handle: String,
    display_name: String,
    status: String,
    bio: String,
    avatar_url: Option<String>,
    cover_url: Option<String>,
    mine: bool,
    spots_count: i64,
    followers_count: i64,
    following_count: i64,
    is_following: bool,
    follows_you: bool,
    is_blocked: bool,
    friends_list_visible: PeopleListAccess,
    friends_list_public: bool,
    #[serde(flatten)]
    images: ProfileImageSizes,
}

#[derive(Debug, FromRow, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct UserSummary {
    id: String,
    handle: String,
    display_name: String,
    status: String,
    bio: String,
    avatar_url: Option<String>,
    spots_count: i64,
    followers_count: i64,
    following_count: i64,
    is_following: bool,
    follows_you: bool,
    is_blocked: bool,
    mine: bool,
    #[sqlx(skip)]
    #[serde(default, skip_serializing_if = "Option::is_none")]
    avatar_small_url: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SpotQuery {
    lat: Option<f64>,
    lng: Option<f64>,
    id: Option<String>,
    following_only: Option<bool>,
    hide_official: Option<bool>,
    saved_only: Option<bool>,
    topic: Option<String>,
    meetup_only: Option<bool>,
    cursor_before: Option<String>,
    cursor_distance: Option<f64>,
    cursor_id: Option<String>,
    sort: Option<String>,
    min_distance_km: Option<f64>,
    radius_km: Option<f64>,
    limit: Option<i64>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct UserListQuery {
    cursor_after: Option<String>,
    limit: Option<i64>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ReplyQuery {
    limit: Option<i64>,
    cursor_after: Option<String>,
    cursor_id: Option<String>,
}

const DEFAULT_SPOT_LIMIT: i64 = 80;
const MAX_SPOT_LIMIT: i64 = 100;
const DEFAULT_SPOT_TTL_DAYS: i64 = 31;
const MIN_SPOT_TTL_HOURS: i64 = 1;
const MAX_SPOT_TTL_DAYS: i64 = 31;
const DEFAULT_USER_BIO: &str = "";
const DEFAULT_REPLY_ROOT_LIMIT: i64 = 40;
const MAX_REPLY_ROOT_LIMIT: i64 = 50;
const OUTBOUND_HTTP_CONNECT_TIMEOUT: StdDuration = StdDuration::from_secs(5);
const OUTBOUND_HTTP_TIMEOUT: StdDuration = StdDuration::from_secs(20);

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct NewReply {
    body: String,
    author_name: String,
    parent_reply_id: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct NewReport {
    target_type: String,
    target_id: String,
    reason: String,
    details: Option<String>,
    illegal: Option<bool>,
    good_faith: Option<bool>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct UpdateProfile {
    handle: Option<String>,
    display_name: Option<String>,
    status: Option<String>,
    bio: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LegalAcceptanceInput {
    legal_version: Option<String>,
    privacy_version: Option<String>,
    age_confirmed: bool,
    minimum_age: Option<i64>,
    locale: Option<String>,
    #[serde(default)]
    analytics_consent: Option<bool>,
}

#[derive(Debug, Deserialize)]
struct AnalyticsConsentInput {
    granted: bool,
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let args: Vec<String> = env::args().skip(1).collect();
    if args.iter().any(|argument| argument == "--migrate-media-r2") {
        let prune_local = args
            .iter()
            .any(|argument| argument == "--prune-local-after-verify");
        media_migration::migrate_referenced_uploads(prune_local).await
    } else if args
        .iter()
        .any(|argument| argument == BACKFILL_IMAGE_SIZES_FLAG)
    {
        backfill_image_sizes(&args).await
    } else if args.iter().any(|argument| argument == "--media-worker") {
        let socket = env::var_os(MEDIA_WORKER_SOCKET_ENV)
            .with_context(|| format!("--media-worker requires {MEDIA_WORKER_SOCKET_ENV}"))?;
        run_media_worker(socket.into()).await
    } else if args
        .iter()
        .any(|argument| argument == "--media-worker-health")
    {
        let socket = env::var_os(MEDIA_WORKER_SOCKET_ENV)
            .with_context(|| format!("--media-worker-health requires {MEDIA_WORKER_SOCKET_ENV}"))?;
        check_media_worker(std::path::Path::new(&socket)).await
    } else {
        server::run().await
    }
}

async fn shutdown() {
    #[cfg(unix)]
    {
        use tokio::signal::unix::{SignalKind, signal};
        let mut terminate = signal(SignalKind::terminate()).expect("install SIGTERM handler");
        tokio::select! {
            _ = tokio::signal::ctrl_c() => {},
            _ = terminate.recv() => {},
        }
    }
    #[cfg(not(unix))]
    {
        let _ = tokio::signal::ctrl_c().await;
    }
}

#[cfg(test)]
mod tests;
