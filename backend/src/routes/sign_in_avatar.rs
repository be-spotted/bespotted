use crate::*;
use std::collections::BTreeMap;
use std::sync::OnceLock;

const IMAGE_FETCH_TIMEOUT: StdDuration = StdDuration::from_secs(10);
const BACKFILL_PAUSE: StdDuration = StdDuration::from_millis(250);
const IMAGE_TYPES: [&str; 3] = ["image/jpeg", "image/png", "image/webp"];
// An uploaded avatar is always a stored copy; anything else is empty or a
// hotlink left by older clients, which this copy replaces.
const NOT_LOOKED_AT: &str =
    "(avatar_url IS NULL OR avatar_url NOT LIKE '/uploads/%') AND sign_in_avatar IS NULL";

/// What one copy attempt did. `Retry` leaves the profile unmarked, so a later
/// backfill tries again; every other outcome is stored and final.
#[derive(Debug, PartialEq, Eq)]
pub(crate) enum SignInAvatarOutcome {
    Imported(String),
    Skipped(&'static str),
    Retry(&'static str),
}

#[derive(Debug, Default, PartialEq, Eq)]
pub(crate) struct SignInAvatarBackfill {
    pub(crate) imported: usize,
    pub(crate) skipped: BTreeMap<&'static str, usize>,
    pub(crate) retry: BTreeMap<&'static str, usize>,
}

#[derive(Deserialize)]
struct ClerkUser {
    #[serde(default)]
    has_image: bool,
    image_url: Option<String>,
}

// Redirects stay off: a redirect could lead the server outside the Clerk image host.
fn image_client() -> &'static reqwest::Client {
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .redirect(reqwest::redirect::Policy::none())
            .connect_timeout(OUTBOUND_HTTP_CONNECT_TIMEOUT)
            .timeout(IMAGE_FETCH_TIMEOUT)
            .user_agent("bespotted-api/0.1")
            .build()
            .expect("static reqwest client config")
    })
}

pub(crate) fn sign_in_image_url(raw: &str) -> Option<reqwest::Url> {
    let url = reqwest::Url::parse(raw).ok()?;
    #[cfg(test)]
    if url.scheme() == "http" && url.host_str() == Some("127.0.0.1") {
        return Some(url);
    }
    validate_external_avatar_url(Some(raw)).ok().flatten()?;
    Some(url)
}

async fn clerk_image_url(
    state: &AppState,
    user_id: &str,
) -> Result<Option<String>, SignInAvatarOutcome> {
    let Some(secret_key) = state.clerk_secret_key.as_deref() else {
        return Err(SignInAvatarOutcome::Retry("clerk_not_configured"));
    };
    let mut url = reqwest::Url::parse(&state.clerk_api_base_url)
        .map_err(|_| SignInAvatarOutcome::Retry("clerk_url_invalid"))?;
    url.path_segments_mut()
        .map_err(|_| SignInAvatarOutcome::Retry("clerk_url_invalid"))?
        .push("users")
        .push(user_id);
    let response = state
        .http_client
        .get(url)
        .bearer_auth(secret_key)
        .send()
        .await
        .map_err(|_| SignInAvatarOutcome::Retry("clerk_network"))?;
    match response.status() {
        StatusCode::NOT_FOUND => return Err(SignInAvatarOutcome::Skipped("unavailable")),
        status if !status.is_success() => return Err(SignInAvatarOutcome::Retry("clerk_status")),
        _ => {}
    }
    let user: ClerkUser = response
        .json()
        .await
        .map_err(|_| SignInAvatarOutcome::Retry("clerk_response"))?;
    Ok(user.image_url.filter(|_| user.has_image))
}

async fn download_image(url: reqwest::Url) -> Result<(String, Vec<u8>), SignInAvatarOutcome> {
    let mut response = image_client()
        .get(url)
        .header(header::ACCEPT, IMAGE_TYPES.join(","))
        .send()
        .await
        .map_err(|_| SignInAvatarOutcome::Retry("image_network"))?;
    match response.status() {
        StatusCode::OK => {}
        StatusCode::NOT_FOUND | StatusCode::GONE => {
            return Err(SignInAvatarOutcome::Skipped("unavailable"));
        }
        _ => return Err(SignInAvatarOutcome::Retry("image_status")),
    }
    let content_type = response
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .map(|value| {
            value
                .split(';')
                .next()
                .unwrap_or_default()
                .trim()
                .to_ascii_lowercase()
        })
        .filter(|value| IMAGE_TYPES.contains(&value.as_str()))
        .ok_or(SignInAvatarOutcome::Skipped("rejected"))?;
    if response
        .content_length()
        .is_some_and(|length| length > MAX_IMAGE_UPLOAD_BYTES as u64)
    {
        return Err(SignInAvatarOutcome::Skipped("rejected"));
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|_| SignInAvatarOutcome::Retry("image_network"))?
    {
        if bytes.len() + chunk.len() > MAX_IMAGE_UPLOAD_BYTES {
            return Err(SignInAvatarOutcome::Skipped("rejected"));
        }
        bytes.extend_from_slice(&chunk);
    }
    Ok((content_type, bytes))
}

fn outcome_for(error: ApiError) -> SignInAvatarOutcome {
    match error {
        ApiError::BadRequest(_)
        | ApiError::ModerationBlocked(_)
        | ApiError::ModerationHeld(_)
        | ApiError::ModerationCrisisHeld(_)
        | ApiError::ModerationSelfHarmBlocked(_) => SignInAvatarOutcome::Skipped("rejected"),
        _ => SignInAvatarOutcome::Retry("media_check"),
    }
}

async fn still_unset(state: &AppState, user_id: &str) -> Result<bool, SignInAvatarOutcome> {
    sqlx::query_scalar(&format!(
        "SELECT EXISTS (SELECT 1 FROM user_profiles WHERE user_id = $1 AND {NOT_LOOKED_AT})"
    ))
    .bind(user_id)
    .fetch_one(&state.db)
    .await
    .map_err(|_| SignInAvatarOutcome::Retry("database"))
}

async fn mark(state: &AppState, user_id: &str, outcome: &'static str) {
    if let Err(error) = sqlx::query(
        "UPDATE user_profiles SET sign_in_avatar = $2
         WHERE user_id = $1 AND sign_in_avatar IS NULL",
    )
    .bind(user_id)
    .bind(outcome)
    .execute(&state.db)
    .await
    {
        tracing::warn!(%error, "Could not record the sign-in avatar outcome");
    }
}

async fn apply_avatar(
    state: &AppState,
    user_id: &str,
    avatar_url: &str,
) -> Result<bool, sqlx::Error> {
    let mut transaction = state.db.begin().await?;
    let updated = sqlx::query(&format!(
        "UPDATE user_profiles
         SET avatar_url = $2, sign_in_avatar = 'imported', updated_at = NOW()
         WHERE user_id = $1 AND {NOT_LOOKED_AT}"
    ))
    .bind(user_id)
    .bind(avatar_url)
    .execute(&mut *transaction)
    .await?
    .rows_affected();
    if updated == 0 {
        return Ok(false);
    }
    sqlx::query("UPDATE spots SET author_avatar = $1 WHERE author_id = $2")
        .bind(avatar_url)
        .bind(user_id)
        .execute(&mut *transaction)
        .await?;
    transaction.commit().await?;
    Ok(true)
}

async fn copy_avatar(state: &AppState, user_id: &str) -> Result<String, SignInAvatarOutcome> {
    if !still_unset(state, user_id).await? {
        return Err(SignInAvatarOutcome::Skipped("already_set"));
    }
    let image_url = clerk_image_url(state, user_id)
        .await?
        .ok_or(SignInAvatarOutcome::Skipped("placeholder"))?;
    let image_url =
        sign_in_image_url(&image_url).ok_or(SignInAvatarOutcome::Skipped("unavailable"))?;
    let (content_type, bytes) = download_image(image_url).await?;
    let upload = process_image_upload(&state.media_processing_semaphore, content_type, bytes)
        .await
        .map_err(outcome_for)?;
    MediaGuard::new(state, profile_media_context(user_id))
        .check_image(&upload)
        .await
        .map_err(outcome_for)?;
    let avatar_url = store_image_upload(upload, Some("avatars"))
        .await
        .map_err(|_| SignInAvatarOutcome::Retry("storage"))?;
    match apply_avatar(state, user_id, &avatar_url).await {
        Ok(true) => Ok(avatar_url),
        result => {
            remove_uploaded_file(Some(&avatar_url)).await;
            Err(match result {
                Ok(_) => SignInAvatarOutcome::Skipped("already_set"),
                Err(_) => SignInAvatarOutcome::Retry("database"),
            })
        }
    }
}

/// Copies the account's sign-in picture into the profile through the same
/// checks and storage as an uploaded avatar. Only a profile without an
/// uploaded avatar that was never looked at is changed.
pub(crate) async fn import_sign_in_avatar(state: &AppState, user_id: &str) -> SignInAvatarOutcome {
    match copy_avatar(state, user_id).await {
        Ok(avatar_url) => {
            clear_response_cache(state).await;
            forget_spot_cards_by_author(state, user_id).await;
            SignInAvatarOutcome::Imported(avatar_url)
        }
        Err(SignInAvatarOutcome::Skipped(outcome)) if outcome != "already_set" => {
            mark(state, user_id, outcome).await;
            SignInAvatarOutcome::Skipped(outcome)
        }
        Err(SignInAvatarOutcome::Retry(reason)) => {
            tracing::info!(reason, "Sign-in avatar copy will be retried");
            SignInAvatarOutcome::Retry(reason)
        }
        Err(other) => other,
    }
}

pub(crate) async fn backfill_sign_in_avatars(
    state: &AppState,
) -> Result<SignInAvatarBackfill, sqlx::Error> {
    let user_ids: Vec<String> = sqlx::query_scalar(&format!(
        "SELECT user_id FROM user_profiles WHERE {NOT_LOOKED_AT} ORDER BY user_id"
    ))
    .fetch_all(&state.db)
    .await?;
    let mut summary = SignInAvatarBackfill::default();
    for user_id in user_ids {
        match import_sign_in_avatar(state, &user_id).await {
            SignInAvatarOutcome::Imported(_) => summary.imported += 1,
            SignInAvatarOutcome::Skipped(outcome) => {
                *summary.skipped.entry(outcome).or_default() += 1
            }
            SignInAvatarOutcome::Retry(reason) => *summary.retry.entry(reason).or_default() += 1,
        }
        tokio::time::sleep(BACKFILL_PAUSE).await;
    }
    Ok(summary)
}

/// Copies sign-in pictures for profiles that were never looked at, once per
/// start. Copied, declined and removed pictures are marked, so a profile is
/// only retried after a transient failure.
pub(crate) fn spawn_sign_in_avatar_backfill(state: AppState) {
    if state.clerk_secret_key.is_none() {
        return;
    }
    tokio::spawn(async move {
        match backfill_sign_in_avatars(&state).await {
            Ok(summary) => tracing::info!(
                imported = summary.imported,
                skipped = ?summary.skipped,
                retry = ?summary.retry,
                "Sign-in avatar backfill finished"
            ),
            Err(error) => tracing::warn!(%error, "Sign-in avatar backfill failed"),
        }
    });
}

pub(crate) async fn remove_current_user_avatar(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
) -> Result<Json<UserProfile>, ApiError> {
    let mut transaction = state.db.begin().await.map_err(ApiError::internal)?;
    let previous: Option<Option<String>> =
        sqlx::query_scalar("SELECT avatar_url FROM user_profiles WHERE user_id = $1 FOR UPDATE")
            .bind(&user.0)
            .fetch_optional(&mut *transaction)
            .await
            .map_err(ApiError::internal)?;
    let Some(previous) = previous else {
        return Err(ApiError::NotFound("Nie masz jeszcze profilu.".into()));
    };
    sqlx::query(
        "UPDATE user_profiles
         SET avatar_url = NULL, sign_in_avatar = 'removed', updated_at = NOW()
         WHERE user_id = $1",
    )
    .bind(&user.0)
    .execute(&mut *transaction)
    .await
    .map_err(map_account_write_error)?;
    sqlx::query("UPDATE spots SET author_avatar = NULL WHERE author_id = $1")
        .bind(&user.0)
        .execute(&mut *transaction)
        .await
        .map_err(map_account_write_error)?;
    transaction.commit().await.map_err(ApiError::internal)?;
    remove_uploaded_file(previous.as_deref()).await;
    clear_response_cache(&state).await;
    forget_spot_cards_by_author(&state, &user.0).await;
    get_profile_view(&state, &user.0, &user.0).await.map(Json)
}
