use super::duplicate_submit::SubmitFingerprint;
use crate::*;
use tokio::sync::Semaphore;

pub(super) struct RawMediaUpload {
    legacy_image_field: bool,
    content_type: String,
    bytes: Vec<u8>,
}

impl RawMediaUpload {
    fn is_picture(&self) -> bool {
        self.legacy_image_field
            || self
                .content_type
                .trim()
                .to_ascii_lowercase()
                .starts_with("image/")
    }
}

/// One video or one picture as before, or several pictures checked and
/// stored together.
pub(super) enum ValidatedSpotMedia {
    Single(ValidatedMediaUpload),
    Pictures(Vec<ValidatedImageUpload>),
}

pub(super) async fn validate_spot_media(
    semaphore: &Arc<Semaphore>,
    mut raw: Vec<RawMediaUpload>,
) -> Result<Option<ValidatedSpotMedia>, ApiError> {
    if raw.len() <= 1 {
        return match raw.pop() {
            Some(single) => validate_raw_media(semaphore, single)
                .await
                .map(|media| Some(ValidatedSpotMedia::Single(media))),
            None => Ok(None),
        };
    }
    let mut pictures = Vec::with_capacity(raw.len());
    for (index, picture) in raw.into_iter().enumerate() {
        let validated = process_image_upload(semaphore, picture.content_type, picture.bytes)
            .await
            .map_err(|error| error.for_media_item(index))?;
        pictures.push(validated);
    }
    Ok(Some(ValidatedSpotMedia::Pictures(pictures)))
}

/// Stores what passed validation, after the media check: the first picture
/// (or the one video) and the pictures after it.
pub(super) async fn store_spot_media(
    state: &AppState,
    media: Option<ValidatedSpotMedia>,
    guard: &MediaGuard<'_>,
) -> Result<(Option<StoredMedia>, Vec<StoredPicture>), ApiError> {
    match media {
        Some(ValidatedSpotMedia::Single(upload)) => {
            let stored =
                process_media_upload(upload, state.media_processing_semaphore.clone(), guard)
                    .await?;
            Ok((Some(stored), Vec::new()))
        }
        Some(ValidatedSpotMedia::Pictures(pictures)) => {
            let (first, extras) = process_picture_uploads(pictures, guard).await?;
            Ok((Some(first), extras))
        }
        None => Ok((None, Vec::new())),
    }
}

fn check_media_set(media: &[RawMediaUpload]) -> Result<(), ApiError> {
    if media.len() <= 1 {
        return Ok(());
    }
    if !media.iter().all(RawMediaUpload::is_picture) {
        return Err(ApiError::BadRequest(
            "Film nie może być w jednym wpisie ze zdjęciami. Dodaj sam film albo same zdjęcia."
                .into(),
        ));
    }
    let total: usize = media.iter().map(|item| item.bytes.len()).sum();
    if total > MAX_SPOT_PICTURES_BYTES {
        return Err(ApiError::BadRequest(
            "Zdjęcia są razem za duże (najwyżej 25 MB na wpis).".into(),
        ));
    }
    Ok(())
}

async fn validate_raw_media(
    semaphore: &Arc<Semaphore>,
    raw: RawMediaUpload,
) -> Result<ValidatedMediaUpload, ApiError> {
    if raw.legacy_image_field {
        process_image_upload(semaphore, raw.content_type, raw.bytes)
            .await
            .map(ValidatedMediaUpload::Image)
    } else {
        validate_media_upload(semaphore, &raw.content_type, raw.bytes).await
    }
}

#[derive(Default)]
pub(super) struct SpotForm {
    pub(super) latitude: Option<f64>,
    pub(super) longitude: Option<f64>,
    pub(super) caption: Option<String>,
    pub(super) topics: String,
    pub(super) is_meetup: bool,
    pub(super) meetup_at: Option<String>,
    pub(super) meetup_starts_at: Option<String>,
    pub(super) author_name: Option<String>,
    pub(super) author_avatar: Option<String>,
    pub(super) raw_media: Vec<RawMediaUpload>,
    pub(super) ttl_hours: Option<String>,
    pub(super) visibility: Option<String>,
    pub(super) is_anonymous: bool,
    pub(super) media_digest: String,
    pub(super) publish_at: Option<String>,
}

impl SpotForm {
    pub(super) async fn read(mut multipart: Multipart) -> Result<Self, ApiError> {
        let mut form = Self::default();
        let mut media_digest = SubmitFingerprint::new("media");
        while let Some(field) = multipart
            .next_field()
            .await
            .map_err(ApiError::bad_request)?
        {
            match field.name().unwrap_or_default() {
                "latitude" => {
                    form.latitude = field.text().await.ok().and_then(|v| v.parse::<f64>().ok())
                }
                "longitude" => {
                    form.longitude = field.text().await.ok().and_then(|v| v.parse::<f64>().ok())
                }
                "caption" => {
                    form.caption = Some(field.text().await.map_err(ApiError::bad_request)?)
                }
                "topics" => form.topics = field.text().await.map_err(ApiError::bad_request)?,
                "is_meetup" => {
                    form.is_meetup = parse_bool(&field.text().await.map_err(ApiError::bad_request)?)
                }
                "meetup_at" => {
                    form.meetup_at = field.text().await.ok().and_then(|value| {
                        let value = value.trim().to_owned();
                        if value.is_empty() { None } else { Some(value) }
                    })
                }
                "meetup_starts_at" | "meetupStartsAt" => {
                    form.meetup_starts_at = Some(field.text().await.map_err(ApiError::bad_request)?)
                }
                "ttl_hours" | "ttlHours" => {
                    form.ttl_hours = Some(field.text().await.map_err(ApiError::bad_request)?)
                }
                "visibility" => {
                    form.visibility = Some(field.text().await.map_err(ApiError::bad_request)?)
                }
                "publish_at" | "publishAt" => {
                    form.publish_at = Some(field.text().await.map_err(ApiError::bad_request)?)
                }
                "is_anonymous" | "isAnonymous" => {
                    form.is_anonymous =
                        parse_bool(&field.text().await.map_err(ApiError::bad_request)?)
                }
                "author_name" => {
                    form.author_name = Some(field.text().await.map_err(ApiError::bad_request)?)
                }
                "author_avatar" => {
                    form.author_avatar = field.text().await.ok().and_then(|value| {
                        let value = value.trim().to_owned();
                        if value.is_empty() { None } else { Some(value) }
                    })
                }
                "image" | "media" => {
                    if form.raw_media.len() >= MAX_SPOT_PICTURES {
                        return Err(ApiError::BadRequest(format!(
                            "Do jednego wpisu można dodać najwyżej {MAX_SPOT_PICTURES} zdjęcia."
                        )));
                    }
                    let legacy_image_field = field.name() == Some("image");
                    let content_type = field.content_type().unwrap_or_default().to_owned();
                    let bytes = field.bytes().await.map_err(ApiError::bad_request)?.to_vec();
                    media_digest = media_digest.field(&bytes);
                    form.raw_media.push(RawMediaUpload {
                        legacy_image_field,
                        content_type,
                        bytes,
                    });
                }
                _ => {}
            }
        }
        check_media_set(&form.raw_media)?;
        if !form.raw_media.is_empty() {
            form.media_digest = media_digest.finish();
        }

        Ok(form)
    }
}
