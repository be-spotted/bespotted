use crate::moderation_openai::ModerationResult;
use crate::secrets::load_optional_secret;
use crate::*;
use base64::{Engine, engine::general_purpose::STANDARD};
use sha2::{Digest, Sha256};
use std::cell::RefCell;

pub(crate) const DEFAULT_IMAGE_MODERATION_CONCURRENCY: u64 = 2;
const MEDIA_CHECK_ACTION: &str = "media_moderation_check";
const MEDIA_CHECKS_PER_DAY: i64 = 40;

pub(crate) fn parse_image_moderation_enabled(value: Option<&str>) -> Result<bool> {
    match value {
        None | Some("false") => Ok(false),
        Some("true") => Ok(true),
        Some(_) => anyhow::bail!("IMAGE_MODERATION_ENABLED must be exactly true or false"),
    }
}

#[derive(Clone)]
pub(crate) struct ImageModeration {
    pub(crate) api_key: String,
    pub(crate) semaphore: Arc<Semaphore>,
    /// The moderation lab's image tester: one check at a time, rate limited.
    pub(crate) lab: Arc<crate::moderation_lab::ImageLabGate>,
}

impl ImageModeration {
    pub(crate) fn new(api_key: String) -> Self {
        Self {
            api_key,
            semaphore: Arc::new(Semaphore::new(
                DEFAULT_IMAGE_MODERATION_CONCURRENCY as usize,
            )),
            lab: Arc::default(),
        }
    }
}

pub(crate) fn load_image_moderation(
    api_url: &str,
    production: bool,
) -> Result<Option<ImageModeration>> {
    let enabled = match env::var("IMAGE_MODERATION_ENABLED") {
        Ok(value) => parse_image_moderation_enabled(Some(&value))?,
        // A missing line must not quietly publish unchecked media.
        Err(env::VarError::NotPresent) if production => anyhow::bail!(
            "Production backend requires IMAGE_MODERATION_ENABLED set to true or false"
        ),
        Err(env::VarError::NotPresent) => false,
        Err(error) => return Err(error.into()),
    };
    if !enabled {
        if production {
            tracing::warn!(
                "Image and video moderation is off (IMAGE_MODERATION_ENABLED=false): uploaded media is published unchecked until reported."
            );
        }
        return Ok(None);
    }
    let key = load_optional_secret(
        "OPENAI_IMAGE_MODERATION_KEY",
        "OPENAI_IMAGE_MODERATION_KEY_FILE",
    )?
    .context("IMAGE_MODERATION_ENABLED=true requires OPENAI_IMAGE_MODERATION_KEY_FILE")?;
    if production {
        require_https("OPENAI_MODERATION_API_URL", Some(api_url))?;
    }
    Ok(Some(ImageModeration::new(key)))
}

#[derive(Clone, Copy)]
pub(crate) enum MediaKind {
    Image,
    Video,
}

impl MediaKind {
    const fn placeholder(self) -> &'static str {
        match self {
            Self::Image => "[zdjęcie, plik nie jest zapisywany]",
            Self::Video => "[film, plik nie jest zapisywany]",
        }
    }
}

pub(crate) struct MediaGuard<'a> {
    state: &'a AppState,
    context: ModerationAuditContext<'a>,
}

pub(crate) fn media_content_hash(bytes: &[u8]) -> String {
    hex::encode(Sha256::digest(bytes))
}

impl<'a> MediaGuard<'a> {
    pub(crate) fn new(state: &'a AppState, context: ModerationAuditContext<'a>) -> Self {
        Self { state, context }
    }

    pub(crate) fn enabled(&self) -> bool {
        self.state.image_moderation.is_some()
    }

    pub(crate) fn content_hash(&self, bytes: &[u8]) -> Option<String> {
        self.enabled().then(|| media_content_hash(bytes))
    }

    pub(crate) async fn check_image(&self, image: &ValidatedImageUpload) -> Result<(), ApiError> {
        let Some(content_hash) = self.content_hash(image.bytes()) else {
            return Ok(());
        };
        self.check_images(MediaKind::Image, &content_hash, &[image.bytes()])
            .await
    }

    pub(crate) async fn check_images<B: AsRef<[u8]>>(
        &self,
        kind: MediaKind,
        content_hash: &str,
        images: &[B],
    ) -> Result<(), ApiError> {
        self.admit_check().await?;
        for image in images {
            self.judge(kind, content_hash, image.as_ref()).await?;
        }
        Ok(())
    }

    /// The pictures of one post count once against the daily limit, like the
    /// frames of a video. A blocked picture is recorded with its own hash and
    /// named by its position, and nothing of the post is stored.
    pub(crate) async fn check_pictures(
        &self,
        pictures: &[ValidatedImageUpload],
    ) -> Result<(), ApiError> {
        if !self.enabled() {
            return Ok(());
        }
        self.admit_check().await?;
        for (index, picture) in pictures.iter().enumerate() {
            let content_hash = media_content_hash(picture.bytes());
            self.judge(MediaKind::Image, &content_hash, picture.bytes())
                .await
                .map_err(|error| error.for_media_item(index))?;
        }
        Ok(())
    }

    async fn admit_check(&self) -> Result<(), ApiError> {
        if self
            .state
            .moderation_cooldowns
            .is_active(ModerationProvider::OpenAiImage)
            .await
        {
            return Err(ApiError::ModerationUnavailable);
        }
        enforce_action_rate_limit(
            &self.state.db,
            self.context.actor_user_id,
            MEDIA_CHECK_ACTION,
            // The official account posts pictures past the personal limit.
            MEDIA_CHECKS_PER_DAY.max(spot_quota_for(self.context.actor_user_id).per_day),
            ChronoDuration::hours(24),
        )
        .await
    }

    async fn judge(
        &self,
        kind: MediaKind,
        content_hash: &str,
        image: &[u8],
    ) -> Result<(), ApiError> {
        let check = classify_image(self.state, image).await;
        if matches!(check, Ok(ModerationDecision::Blocked(_)))
            && let Err(error) = record_moderation_case(
                self.state,
                &self.context,
                Some(ModeratedField::Media),
                kind.placeholder(),
                content_hash,
                "automatic_block",
            )
            .await
        {
            tracing::error!(
                error = ?error,
                subject_type = self.context.subject_type,
                "Could not record media moderation case"
            );
        }
        image_check_result(&check)
    }
}

/// What the author gets for a picture's check: nothing, the block, or the
/// retryable outage.
pub(crate) fn image_check_result(check: &ProviderCheck) -> Result<(), ApiError> {
    match check {
        Ok(ModerationDecision::Allowed) => Ok(()),
        // The image verdict keeps no category, so no rule is named.
        Ok(ModerationDecision::Blocked(_)) => Err(ApiError::ModerationBlocked(Rejection {
            field: Some(ModeratedField::Media),
            rule: None,
        })),
        Err(_) => Err(ApiError::ModerationUnavailable),
    }
}

/// The picture filter's call, behind its cooldown, cache and concurrency limit.
pub(crate) async fn classify_image(state: &AppState, bytes: &[u8]) -> ProviderCheck {
    let Some(api_key) = state
        .image_moderation
        .as_ref()
        .map(|image| image.api_key.as_str())
    else {
        return Err(ModerationFailure(ModerationOutcome::InvalidResponse));
    };
    let cache_key = format!(
        "openai_image:{}:{}",
        state.openai_model,
        media_content_hash(bytes)
    );
    execute_provider_check(
        state,
        ModerationProvider::OpenAiImage,
        cache_key,
        request_decision(state, api_key, bytes),
    )
    .await
}

async fn request_decision(
    state: &AppState,
    api_key: &str,
    jpeg: &[u8],
) -> Result<ModerationDecision, ModerationFailure> {
    let data_url = format!("data:image/jpeg;base64,{}", STANDARD.encode(jpeg));
    let response = state
        .http_client
        .post(&state.openai_moderation_api_url)
        .bearer_auth(api_key)
        .json(&serde_json::json!({
            "model": state.openai_model,
            "input": [{ "type": "image_url", "image_url": { "url": data_url } }],
        }))
        .timeout(state.moderation_provider_timeout)
        .send()
        .await
        .map_err(|error| ModerationFailure::from_request(&error))?;
    if !response.status().is_success() {
        return Err(ModerationFailure::from_image_status(
            response.status().as_u16(),
        ));
    }
    let payload = response
        .json::<crate::moderation_openai::ModerationResponse>()
        .await
        .map_err(|_| ModerationFailure(ModerationOutcome::InvalidResponse))?;
    if payload.results.is_empty() {
        return Err(ModerationFailure(ModerationOutcome::InvalidResponse));
    }
    record_image_results(&payload.results);
    Ok(crate::moderation_openai::image_verdict(&payload.results).0)
}

tokio::task_local! {
    static IMAGE_RESULTS: RefCell<Option<Vec<ModerationResult>>>;
}

/// Keeps the provider's raw answer for the moderation lab's image tester;
/// outside its scope this does nothing.
fn record_image_results(results: &[ModerationResult]) {
    let _ = IMAGE_RESULTS.try_with(|cell| *cell.borrow_mut() = Some(results.to_vec()));
}

/// Runs `future` with the provider's raw image answer kept, and returns both.
pub(crate) async fn with_image_results<F: Future>(
    future: F,
) -> (F::Output, Option<Vec<ModerationResult>>) {
    IMAGE_RESULTS
        .scope(RefCell::new(None), async {
            let output = future.await;
            let results = IMAGE_RESULTS.with(|cell| cell.borrow_mut().take());
            (output, results)
        })
        .await
}
