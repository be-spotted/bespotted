use crate::*;
use tokio::sync::Semaphore;

pub(crate) const MAX_VIDEO_UPLOAD_BYTES: usize = 25 * 1024 * 1024;
pub(crate) const MAX_MEDIA_MULTIPART_BYTES: usize = MAX_VIDEO_UPLOAD_BYTES + 2 * 1024 * 1024;

pub(crate) enum ValidatedMediaUpload {
    Image(ValidatedImageUpload),
    Video(ValidatedVideoUpload),
}

pub(crate) struct ValidatedVideoUpload {
    pub(crate) bytes: Vec<u8>,
    pub(crate) extension: &'static str,
}

pub(crate) struct StoredMedia {
    pub(crate) media_kind: String,
    pub(crate) media_url: String,
    pub(crate) media_mime: String,
    pub(crate) image_url: String,
    pub(crate) dimensions: Option<(u32, u32)>,
}

pub(crate) type SpotMediaFields = (
    Option<String>,
    Option<String>,
    Option<String>,
    Option<String>,
);

pub(crate) fn into_spot_media_fields(media: Option<StoredMedia>) -> SpotMediaFields {
    match media {
        Some(media) => (
            Some(media.image_url),
            Some(media.media_kind),
            Some(media.media_url),
            Some(media.media_mime),
        ),
        None => (None, None, None, None),
    }
}

pub(crate) async fn remove_spot_media_files(
    image_url: Option<&str>,
    media_url: Option<&str>,
    extra_pictures: &[StoredPicture],
) {
    remove_uploaded_file(image_url).await;
    if media_url != image_url {
        remove_uploaded_file(media_url).await;
    }
    remove_picture_files(extra_pictures).await;
}

/// Every stored file of one post, for removing them after its row is gone.
#[derive(FromRow)]
pub(crate) struct SpotMediaFiles {
    pub(crate) image_url: Option<String>,
    pub(crate) media_url: Option<String>,
    pub(crate) extra_pictures: StoredPictureList,
}

impl SpotMediaFiles {
    pub(crate) async fn remove(&self) {
        remove_spot_media_files(
            self.image_url.as_deref(),
            self.media_url.as_deref(),
            &self.extra_pictures,
        )
        .await;
    }
}

pub(crate) async fn find_owned_spot_media_files(
    db: &PgPool,
    spot_id: &str,
    user_id: &str,
) -> Result<Option<SpotMediaFiles>, ApiError> {
    sqlx::query_as(
        "SELECT image_url, media_url, extra_pictures FROM spots WHERE id = $1 AND author_id = $2",
    )
    .bind(spot_id)
    .bind(user_id)
    .fetch_optional(db)
    .await
    .map_err(ApiError::internal)
}

pub(crate) async fn validate_media_upload(
    semaphore: &Arc<Semaphore>,
    content_type: &str,
    bytes: Vec<u8>,
) -> Result<ValidatedMediaUpload, ApiError> {
    let mime = normalized_mime(content_type);
    if mime.starts_with("image/") {
        return process_image_upload(semaphore, mime, bytes)
            .await
            .map(ValidatedMediaUpload::Image);
    }
    validate_video_upload(&mime, bytes).map(ValidatedMediaUpload::Video)
}

pub(crate) fn validate_video_upload(
    content_type: &str,
    bytes: Vec<u8>,
) -> Result<ValidatedVideoUpload, ApiError> {
    if bytes.is_empty() {
        return Err(ApiError::BadRequest("Plik wideo jest pusty.".into()));
    }
    if bytes.len() > MAX_VIDEO_UPLOAD_BYTES {
        return Err(ApiError::BadRequest(
            "Film jest za duży (maksymalnie 25 MB).".into(),
        ));
    }

    let mime = normalized_mime(content_type);
    let extension = match mime.as_str() {
        "video/mp4" | "video/3gpp" if is_iso_base_media(&bytes) => "mp4",
        "video/quicktime" if is_iso_base_media(&bytes) => "mov",
        "video/webm" if is_ebml(&bytes) => "webm",
        "video/x-matroska" if is_ebml(&bytes) => "mkv",
        "video/mp4" | "video/3gpp" | "video/quicktime" | "video/webm" | "video/x-matroska" => {
            return Err(ApiError::BadRequest(
                "Zawartość pliku nie odpowiada formatowi wideo.".into(),
            ));
        }
        _ => {
            return Err(ApiError::BadRequest(
                "Obsługiwane są filmy MP4, MOV i WebM do 30 sekund.".into(),
            ));
        }
    };

    Ok(ValidatedVideoUpload { bytes, extension })
}

pub(crate) async fn process_media_upload(
    upload: ValidatedMediaUpload,
    semaphore: Arc<Semaphore>,
    guard: &MediaGuard<'_>,
) -> Result<StoredMedia, ApiError> {
    match upload {
        ValidatedMediaUpload::Image(image) => {
            guard.check_image(&image).await?;
            let mime = image.mime().to_owned();
            let dimensions = Some(image.dimensions());
            let url = store_image_upload(image, None).await?;
            Ok(StoredMedia {
                media_kind: "image".into(),
                media_url: url.clone(),
                media_mime: mime,
                image_url: url,
                dimensions,
            })
        }
        ValidatedMediaUpload::Video(video) => process_video_upload(video, semaphore, guard).await,
    }
}

fn normalized_mime(value: &str) -> String {
    value
        .split(';')
        .next()
        .unwrap_or_default()
        .trim()
        .to_ascii_lowercase()
}

fn is_iso_base_media(bytes: &[u8]) -> bool {
    bytes.len() >= 12 && &bytes[4..8] == b"ftyp"
}

fn is_ebml(bytes: &[u8]) -> bool {
    bytes.starts_with(&[0x1a, 0x45, 0xdf, 0xa3])
}

pub(crate) fn media_tool_path(variable: &str, fallback: &str) -> String {
    env::var(variable)
        .ok()
        .map(|value| value.trim().to_owned())
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| fallback.to_owned())
}
