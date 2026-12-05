use crate::*;
use image::{
    DynamicImage, ImageDecoder, ImageFormat, ImageReader, Limits, codecs::jpeg::JpegEncoder,
    imageops::FilterType,
};
use std::io::Cursor;
use std::path::{Component, Path as FilePath};

pub(crate) const MAX_IMAGE_UPLOAD_BYTES: usize = 10 * 1024 * 1024;
const MAX_IMAGE_PIXELS: u64 = 24_000_000;
const MAX_IMAGE_DIMENSION: u32 = 8_000;
const MAX_IMAGE_DECODE_BYTES: u64 = 128 * 1024 * 1024;
const MAX_STORED_IMAGE_DIMENSION: u32 = 2_048;
const STORED_JPEG_QUALITY: u8 = 85;
const IMAGE_PROCESSING_WAIT: StdDuration = StdDuration::from_secs(10);

pub(crate) struct ValidatedImageUpload {
    bytes: Vec<u8>,
    extension: &'static str,
    mime: &'static str,
    width: u32,
    height: u32,
    variants: Vec<ImageVariantFile>,
}

impl ValidatedImageUpload {
    pub(crate) fn mime(&self) -> &'static str {
        self.mime
    }

    pub(crate) fn bytes(&self) -> &[u8] {
        &self.bytes
    }

    pub(crate) fn dimensions(&self) -> (u32, u32) {
        (self.width, self.height)
    }
}

pub(crate) fn image_decode_limits() -> Limits {
    let mut limits = Limits::default();
    limits.max_image_width = Some(MAX_IMAGE_DIMENSION);
    limits.max_image_height = Some(MAX_IMAGE_DIMENSION);
    limits.max_alloc = Some(MAX_IMAGE_DECODE_BYTES);
    limits
}

pub(crate) async fn process_image_upload(
    semaphore: &Arc<Semaphore>,
    content_type: String,
    bytes: Vec<u8>,
) -> Result<ValidatedImageUpload, ApiError> {
    process_image_upload_within(semaphore, IMAGE_PROCESSING_WAIT, content_type, bytes).await
}

pub(crate) async fn process_image_upload_within(
    semaphore: &Arc<Semaphore>,
    wait: StdDuration,
    content_type: String,
    bytes: Vec<u8>,
) -> Result<ValidatedImageUpload, ApiError> {
    let permit = tokio::time::timeout(wait, semaphore.clone().acquire_owned())
        .await
        .map_err(|_| {
            ApiError::TooManyRequests(
                "Trwa przetwarzanie innych zdjęć. Spróbuj ponownie za chwilę.".into(),
            )
        })?
        .map_err(ApiError::internal)?;
    tokio::task::spawn_blocking(move || {
        let _permit = permit;
        validate_image_upload(&content_type, bytes)
    })
    .await
    .map_err(ApiError::internal)?
}

pub(crate) fn validate_image_upload(
    content_type: &str,
    bytes: Vec<u8>,
) -> Result<ValidatedImageUpload, ApiError> {
    if bytes.is_empty() {
        return Err(ApiError::BadRequest("Plik obrazu jest pusty.".into()));
    }
    if bytes.len() > MAX_IMAGE_UPLOAD_BYTES {
        return Err(ApiError::BadRequest(
            "Zdjęcie jest za duże (maksymalnie 10 MB).".into(),
        ));
    }

    let content_type = content_type
        .split(';')
        .next()
        .unwrap_or_default()
        .trim()
        .to_ascii_lowercase();
    let format = match content_type.as_str() {
        "image/jpeg" | "image/jpg" if is_jpeg(&bytes) => ImageFormat::Jpeg,
        "image/png" if is_png(&bytes) => ImageFormat::Png,
        "image/webp" if is_webp(&bytes) => ImageFormat::WebP,
        "image/jpeg" | "image/jpg" | "image/png" | "image/webp" => {
            return Err(ApiError::BadRequest(
                "Zawartość pliku nie odpowiada formatowi obrazu.".into(),
            ));
        }
        _ => {
            return Err(ApiError::BadRequest(
                "Obsługiwane są tylko obrazy JPEG, PNG i WebP.".into(),
            ));
        }
    };

    let mut reader = ImageReader::with_format(Cursor::new(bytes.as_slice()), format);
    reader.limits(image_decode_limits());
    let mut decoder = reader
        .into_decoder()
        .map_err(|_| ApiError::BadRequest("Nie można odczytać wymiarów obrazu.".into()))?;
    let (width, height) = decoder.dimensions();
    let pixels = u64::from(width).saturating_mul(u64::from(height));
    if width == 0 || height == 0 || pixels > MAX_IMAGE_PIXELS {
        return Err(ApiError::BadRequest(
            "Obraz ma nieprawidłowe lub zbyt duże wymiary.".into(),
        ));
    }
    let orientation = decoder
        .orientation()
        .map_err(|_| ApiError::BadRequest("Nie można odczytać orientacji obrazu.".into()))?;
    let decoded = DynamicImage::from_decoder(decoder)
        .map_err(|_| ApiError::BadRequest("Plik obrazu jest uszkodzony.".into()))?;
    let mut normalized =
        if width > MAX_STORED_IMAGE_DIMENSION || height > MAX_STORED_IMAGE_DIMENSION {
            decoded.resize(
                MAX_STORED_IMAGE_DIMENSION,
                MAX_STORED_IMAGE_DIMENSION,
                FilterType::Lanczos3,
            )
        } else {
            decoded
        };
    normalized.apply_orientation(orientation);
    let normalized = normalized.to_rgb8();
    let mut output = Vec::new();
    JpegEncoder::new_with_quality(&mut output, STORED_JPEG_QUALITY)
        .encode(
            normalized.as_raw(),
            normalized.width(),
            normalized.height(),
            image::ExtendedColorType::Rgb8,
        )
        .map_err(|_| ApiError::BadRequest("Nie można bezpiecznie zapisać obrazu.".into()))?;
    if output.len() > MAX_IMAGE_UPLOAD_BYTES {
        return Err(ApiError::BadRequest(
            "Przetworzony obraz przekracza limit 10 MB.".into(),
        ));
    }
    let variants = render_image_variants(&normalized)
        .map_err(|_| ApiError::BadRequest("Nie można bezpiecznie zapisać obrazu.".into()))?;

    Ok(ValidatedImageUpload {
        bytes: output,
        extension: "jpg",
        mime: "image/jpeg",
        width: normalized.width(),
        height: normalized.height(),
        variants,
    })
}

pub(crate) async fn store_image_upload(
    upload: ValidatedImageUpload,
    subdirectory: Option<&str>,
) -> Result<String, ApiError> {
    let filename = format!("{}.{}", Uuid::new_v4(), upload.extension);
    let relative_path = match subdirectory {
        Some(directory) => format!("{directory}/{filename}"),
        None => filename,
    };
    if let Some(store) = media_store() {
        store
            .put(&relative_path, upload.bytes, upload.mime)
            .await
            .map_err(ApiError::internal)?;
    } else {
        let destination = FilePath::new("uploads").join(&relative_path);
        if let Some(parent) = destination.parent() {
            tokio::fs::create_dir_all(parent)
                .await
                .map_err(ApiError::internal)?;
        }
        tokio::fs::write(&destination, upload.bytes)
            .await
            .map_err(ApiError::internal)?;
    }
    store_image_variants(&relative_path, upload.variants).await;
    Ok(format!("/uploads/{relative_path}"))
}

pub(crate) async fn remove_uploaded_file(url: Option<&str>) {
    let Some(relative_path) = url.and_then(|value| value.strip_prefix("/uploads/")) else {
        return;
    };
    let path = FilePath::new(relative_path);
    if relative_path.is_empty()
        || path.is_absolute()
        || path
            .components()
            .any(|component| !matches!(component, Component::Normal(_)))
    {
        return;
    }

    let mut keys = vec![relative_path.to_owned()];
    keys.extend(image_variant_keys(relative_path));
    for key in &keys {
        if let Some(store) = media_store() {
            forget_stored_variant(key);
            if let Err(error) = store.delete(key).await {
                tracing::warn!(%error, key, "Could not remove R2 object");
            }
        }
        match tokio::fs::remove_file(FilePath::new("uploads").join(key)).await {
            Ok(()) => {}
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(error) => tracing::warn!(%error, key, "Could not remove uploaded file"),
        }
    }
}

fn is_jpeg(bytes: &[u8]) -> bool {
    bytes.starts_with(&[0xff, 0xd8, 0xff])
}

fn is_png(bytes: &[u8]) -> bool {
    bytes.starts_with(&[0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a])
}

fn is_webp(bytes: &[u8]) -> bool {
    bytes.len() >= 12 && bytes.starts_with(b"RIFF") && &bytes[8..12] == b"WEBP"
}
