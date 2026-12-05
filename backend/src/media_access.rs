use crate::*;
use axum::http::{HeaderMap, HeaderValue, Method};
use hmac::{Hmac, Mac};
use sha2::Sha256;
use std::path::{Component, Path as FilePath, PathBuf};
use tower_http::services::ServeFile;

const DEFAULT_MEDIA_URL_TTL_SECONDS: u64 = 600;
const MIN_MEDIA_URL_TTL_SECONDS: u64 = 60;
const MAX_MEDIA_URL_TTL_SECONDS: u64 = 3_600;
const MEDIA_CACHE_CONTROL_MAX_AGE: u64 = 3_600;
type HmacSha256 = Hmac<Sha256>;

#[derive(Clone)]
pub(crate) struct MediaUrlSigner {
    secret: Vec<u8>,
    ttl: StdDuration,
}

#[derive(Debug, Deserialize)]
pub(crate) struct SignedMediaQuery {
    pub(crate) expires: Option<String>,
    pub(crate) signature: Option<String>,
}

impl MediaUrlSigner {
    pub(crate) fn new(secret: impl AsRef<[u8]>, ttl: StdDuration) -> Result<Self> {
        let secret = secret.as_ref().to_vec();
        if secret.is_empty() {
            anyhow::bail!("MEDIA_URL_SIGNING_SECRET cannot be empty");
        }
        Ok(Self { secret, ttl })
    }

    pub(crate) fn longest_lifetime(&self) -> StdDuration {
        self.ttl
    }

    pub(crate) fn sign_url(&self, raw_url: &str) -> String {
        self.sign_url_at(raw_url, None, Utc::now().timestamp())
    }

    pub(crate) fn sign_url_until(&self, raw_url: &str, valid_until: DateTime<Utc>) -> String {
        self.sign_url_at(
            raw_url,
            Some(valid_until.timestamp()),
            Utc::now().timestamp(),
        )
    }

    pub(crate) fn sign_url_at(&self, raw_url: &str, valid_until: Option<i64>, now: i64) -> String {
        let Some(path) = normalize_local_upload_url(raw_url) else {
            return raw_url.to_owned();
        };
        let window_end = MediaUrlWindow::containing(now, self.ttl).expires_at;
        let expires = valid_until.map_or(window_end, |until| until.min(window_end));
        self.sign_path_at(&path, expires)
    }

    pub(crate) fn sign_path_at(&self, path: &str, expires: i64) -> String {
        let signature = self.signature(path, expires);
        format!("{path}?expires={expires}&signature={signature}")
    }

    fn signature(&self, path: &str, expires: i64) -> String {
        let mut mac = HmacSha256::new_from_slice(&self.secret).expect("HMAC accepts any key size");
        mac.update(signing_payload(path, expires).as_bytes());
        hex::encode(mac.finalize().into_bytes())
    }

    fn verify(&self, path: &str, expires: i64, signature: &str, now: i64) -> bool {
        if expires <= now || expires.saturating_sub(now) > MEDIA_CACHE_CONTROL_MAX_AGE as i64 {
            return false;
        }
        let Ok(signature) = hex::decode(signature) else {
            return false;
        };
        let Ok(mut mac) = HmacSha256::new_from_slice(&self.secret) else {
            return false;
        };
        mac.update(signing_payload(path, expires).as_bytes());
        mac.verify_slice(&signature).is_ok()
    }
}

pub(crate) fn load_media_url_signer() -> Result<MediaUrlSigner> {
    let production = is_production_environment();
    let secret = env::var("MEDIA_URL_SIGNING_SECRET")
        .ok()
        .map(|value| value.trim().to_owned())
        .filter(|value| !value.is_empty());
    let secret = match secret {
        Some(secret) => secret,
        None if production => anyhow::bail!("Production backend requires MEDIA_URL_SIGNING_SECRET"),
        None => {
            let generated = format!(
                "{}{}{}",
                Uuid::new_v4().simple(),
                Uuid::new_v4().simple(),
                Uuid::new_v4().simple()
            );
            tracing::warn!(
                "MEDIA_URL_SIGNING_SECRET is not set; generated a process-local development key. Existing media URLs will stop working after restart."
            );
            generated
        }
    };
    if !production && !is_strong_media_signing_secret(&secret) {
        tracing::warn!(
            "Development MEDIA_URL_SIGNING_SECRET is weak; use at least 43 high-entropy characters before sharing the backend."
        );
    }
    let ttl = env::var("MEDIA_URL_TTL_SECONDS")
        .ok()
        .and_then(|value| value.parse::<u64>().ok())
        .unwrap_or(DEFAULT_MEDIA_URL_TTL_SECONDS)
        .clamp(MIN_MEDIA_URL_TTL_SECONDS, MAX_MEDIA_URL_TTL_SECONDS);
    MediaUrlSigner::new(secret, StdDuration::from_secs(ttl))
}

pub(crate) fn is_strong_media_signing_secret(secret: &str) -> bool {
    let normalized = secret.trim();
    let lower = normalized.to_ascii_lowercase();
    normalized.len() >= 43
        && normalized
            .bytes()
            .collect::<std::collections::HashSet<_>>()
            .len()
            >= 10
        && !["replace", "change-me", "changeme", "example", "password"]
            .iter()
            .any(|marker| lower.contains(marker))
}

pub(crate) fn sign_spot_media(state: &AppState, spot: &mut Spot) {
    let expiry = spot.expires_at;
    sign_spot_pictures(&state.media_url_signer, spot, Some(expiry));
    sign_spot_image_sizes(&state.media_url_signer, spot, Some(expiry));
    sign_optional_until(&state.media_url_signer, &mut spot.image_url, expiry);
    sign_optional_until(&state.media_url_signer, &mut spot.media_url, expiry);
    sign_optional_until(&state.media_url_signer, &mut spot.author_avatar, expiry);
}

pub(crate) fn sign_spot_point_picture(
    state: &AppState,
    picture: &mut Option<String>,
    variant: ImageVariant,
    valid_until: DateTime<Utc>,
) {
    *picture = sign_image_variant(
        &state.media_url_signer,
        picture.as_deref(),
        variant,
        Some(valid_until),
    );
}

pub(crate) fn sign_spot_collection(state: &AppState, spots: &mut [Spot]) {
    spots
        .iter_mut()
        .for_each(|spot| sign_spot_media(state, spot));
}

pub(crate) fn sign_owned_profile_spot_collection(state: &AppState, spots: &mut [Spot]) {
    for spot in spots {
        if spot.expires_at > Utc::now() {
            sign_spot_media(state, spot);
        } else {
            sign_spot_pictures(&state.media_url_signer, spot, None);
            sign_spot_image_sizes(&state.media_url_signer, spot, None);
            sign_optional(&state.media_url_signer, &mut spot.image_url);
            sign_optional(&state.media_url_signer, &mut spot.media_url);
            sign_optional(&state.media_url_signer, &mut spot.author_avatar);
        }
    }
}

pub(crate) fn sign_profile_media(state: &AppState, profile: &mut UserProfile) {
    sign_profile_image_sizes(&state.media_url_signer, profile);
    sign_optional(&state.media_url_signer, &mut profile.avatar_url);
    sign_optional(&state.media_url_signer, &mut profile.cover_url);
}

pub(crate) fn sign_summary_media(state: &AppState, summary: &mut UserSummary) {
    summary.avatar_small_url =
        sign_small_avatar(&state.media_url_signer, summary.avatar_url.as_deref());
    sign_optional(&state.media_url_signer, &mut summary.avatar_url);
}

pub(crate) fn sign_avatar_url(state: &AppState, avatar_url: &mut Option<String>) {
    sign_optional(&state.media_url_signer, avatar_url);
}

pub(crate) fn sign_reply_media(state: &AppState, reply: &mut Reply) {
    reply.author_avatar_small_url =
        sign_small_avatar(&state.media_url_signer, reply.author_avatar.as_deref());
    sign_optional(&state.media_url_signer, &mut reply.author_avatar);
}

pub(crate) fn sign_reply_collection(state: &AppState, replies: &mut [Reply]) {
    replies
        .iter_mut()
        .for_each(|reply| sign_reply_media(state, reply));
}

pub(crate) fn sign_profile_search_collection(
    state: &AppState,
    results: &mut [ProfileSearchResult],
) {
    results.iter_mut().for_each(|result| {
        result.avatar_small_url =
            sign_small_avatar(&state.media_url_signer, result.avatar_url.as_deref());
        sign_optional(&state.media_url_signer, &mut result.avatar_url);
    });
}

pub(crate) fn sign_followed_people(state: &AppState, people: &mut [FollowedPerson]) {
    people.iter_mut().for_each(|person| {
        person.avatar_small_url =
            sign_small_avatar(&state.media_url_signer, person.avatar_url.as_deref());
        sign_optional(&state.media_url_signer, &mut person.avatar_url);
    });
}

pub(crate) fn sign_notification_media(state: &AppState, item: &mut NotificationItem) {
    item.actor_avatar_small_url =
        sign_small_avatar(&state.media_url_signer, item.actor_avatar.as_deref());
    sign_optional(&state.media_url_signer, &mut item.actor_avatar);
    if let Some(spot) = item.spot.as_mut() {
        sign_spot_media(state, spot);
    }
}

pub(crate) async fn serve_signed_media(
    State(state): State<AppState>,
    Path(path): Path<String>,
    Query(query): Query<SignedMediaQuery>,
    method: Method,
    headers: HeaderMap,
) -> Response {
    let Some(relative_path) = normalize_upload_relative_path(&path) else {
        return media_error(StatusCode::NOT_FOUND, "Nie znaleziono pliku.");
    };
    let signed_path = format!("/uploads/{relative_path}");
    let Some(expires) = query
        .expires
        .as_deref()
        .and_then(|value| value.parse::<i64>().ok())
    else {
        return media_error(StatusCode::FORBIDDEN, "Brak ważnego podpisu pliku.");
    };
    let Some(signature) = query.signature.as_deref() else {
        return media_error(StatusCode::FORBIDDEN, "Brak ważnego podpisu pliku.");
    };
    let now = Utc::now().timestamp();
    if !state
        .media_url_signer
        .verify(&signed_path, expires, signature, now)
    {
        return media_error(
            StatusCode::FORBIDDEN,
            "Podpis pliku wygasł lub jest nieprawidłowy.",
        );
    }

    let (relative_path, local_file) = locate_signed_media(&relative_path).await;
    if local_file.is_none() && media_store().is_some() {
        let link = SignedLinkTime {
            expires_at: expires,
            now,
            longest_lifetime: state.media_url_signer.longest_lifetime(),
        };
        let delivered = if reads_media_cross_origin(&method, &headers) {
            proxy_r2_picture(&relative_path, link).await
        } else {
            redirect_to_r2_media(&relative_path, link, method == Method::HEAD).await
        };
        return match delivered {
            Ok(response) => response,
            Err(error) => {
                tracing::error!(%error, relative_path, "Could not create R2 media URL");
                media_error(
                    StatusCode::BAD_GATEWAY,
                    "Nie można pobrać pliku z magazynu mediów.",
                )
            }
        };
    }

    let Some(file_path) = local_file else {
        return media_error(StatusCode::NOT_FOUND, "Nie znaleziono pliku.");
    };
    let mut request = Request::new(Body::empty());
    *request.method_mut() = method;
    for name in [header::RANGE, header::IF_RANGE, header::IF_MODIFIED_SINCE] {
        if let Some(value) = headers.get(&name) {
            request.headers_mut().insert(name, value.clone());
        }
    }

    let mut service = ServeFile::new(file_path);
    let response = match service.try_call(request).await {
        Ok(response) => response,
        Err(error) => {
            tracing::error!(%error, "Could not serve signed media file");
            return media_error(StatusCode::INTERNAL_SERVER_ERROR, "Błąd serwera.");
        }
    };
    let (parts, body) = response.into_parts();
    let mut response = Response::from_parts(parts, Body::new(body));
    let cache_control = if response.status().is_success() {
        media_cache_control(expires.saturating_sub(now).max(0) as u64)
    } else {
        HeaderValue::from_static("no-store")
    };
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, cache_control);
    response.headers_mut().insert(
        header::X_CONTENT_TYPE_OPTIONS,
        HeaderValue::from_static("nosniff"),
    );
    response
}

// The web map draws pictures on a canvas, which needs CORS headers on the
// bytes. R2 sends none and a redirect would hide the API's own, so such a read
// is answered here.
pub(crate) fn reads_media_cross_origin(method: &Method, headers: &HeaderMap) -> bool {
    method == Method::GET && headers.contains_key(header::ORIGIN)
}

pub(crate) fn media_cache_control(remaining_seconds: u64) -> HeaderValue {
    let max_age = remaining_seconds.min(MEDIA_CACHE_CONTROL_MAX_AGE);
    HeaderValue::from_str(&format!("private, max-age={max_age}"))
        .unwrap_or_else(|_| HeaderValue::from_static("private, no-store"))
}

fn sign_optional(signer: &MediaUrlSigner, value: &mut Option<String>) {
    if let Some(raw) = value.as_deref() {
        *value = Some(signer.sign_url(raw));
    }
}

fn sign_optional_until(
    signer: &MediaUrlSigner,
    value: &mut Option<String>,
    valid_until: DateTime<Utc>,
) {
    if let Some(raw) = value.as_deref() {
        *value = Some(signer.sign_url_until(raw, valid_until));
    }
}

fn signing_payload(path: &str, expires: i64) -> String {
    format!("bespotted-media-v1\n{path}\n{expires}")
}

pub(crate) fn normalize_local_upload_url(url: &str) -> Option<String> {
    let relative = url.strip_prefix("/uploads/")?;
    normalize_upload_relative_path(relative).map(|path| format!("/uploads/{path}"))
}

fn normalize_upload_relative_path(path: &str) -> Option<String> {
    let path = FilePath::new(path);
    if path.as_os_str().is_empty() || path.is_absolute() {
        return None;
    }
    let mut parts = Vec::new();
    for component in path.components() {
        let Component::Normal(value) = component else {
            return None;
        };
        let value = value.to_str()?;
        if value.is_empty() || value.starts_with('.') || value.contains(['/', '\\']) {
            return None;
        }
        parts.push(value);
    }
    (!parts.is_empty()).then(|| parts.join("/"))
}

pub(crate) async fn resolve_upload_file(root: &FilePath, relative_path: &str) -> Option<PathBuf> {
    let canonical_root = tokio::fs::canonicalize(root).await.ok()?;
    let canonical_file = tokio::fs::canonicalize(root.join(relative_path))
        .await
        .ok()?;
    if !canonical_file.starts_with(&canonical_root) {
        return None;
    }
    let metadata = tokio::fs::metadata(&canonical_file).await.ok()?;
    metadata.is_file().then_some(canonical_file)
}

fn media_error(status: StatusCode, message: &str) -> Response {
    let mut response = (status, Json(serde_json::json!({ "error": message }))).into_response();
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response.headers_mut().insert(
        header::X_CONTENT_TYPE_OPTIONS,
        HeaderValue::from_static("nosniff"),
    );
    response
}
