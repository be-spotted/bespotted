//! Smaller copies of every stored JPEG picture, made by the server next to the
//! original: `x.jpg` gets `x.small.jpg`, `x.thumb.jpg`, `x.medium.jpg` and
//! the square `x.pin.jpg`. A
//! copy is only ever reached through a link signed for it under the same rules
//! as its original, and every path that removes an original removes its copies.
use crate::*;
use image::{ImageFormat, ImageReader, RgbImage, codecs::jpeg::JpegEncoder, imageops::FilterType};
use std::io::Cursor;
use std::path::Path as FilePath;

mod backfill;
mod serving;
mod signing;
pub(crate) use backfill::*;
pub(crate) use serving::*;
pub(crate) use signing::*;

const VARIANT_JPEG_QUALITY: u8 = 80;
// Avatars in rows (28 to 54 px, phones at 3x) and map pins (74 px).
const SMALL_SHORT_SIDE: u32 = 160;
// Cards (about 110 px at 2x), operator panel tiles and the 88 px profile avatar.
const THUMB_LONG_SIDE: u32 = 320;
// A feed row or an open post on a 360 px wide phone at 3x, portrait included.
const MEDIUM_WIDTH: u32 = 1080;
const MEDIUM_HEIGHT: u32 = 1440;
// The face of a round map pin in the app (about 30 dp at 3x). The app's map
// draws pictures only as they are, so this copy is cut square from the middle.
const PIN_SIDE: u32 = 96;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum ImageVariant {
    Small,
    Thumb,
    Medium,
    Pin,
}

impl ImageVariant {
    // Largest first, so a smaller copy can be rendered from a larger one.
    pub(crate) const ALL: [Self; 4] = [Self::Medium, Self::Thumb, Self::Small, Self::Pin];

    pub(crate) fn name(self) -> &'static str {
        match self {
            Self::Small => "small",
            Self::Thumb => "thumb",
            Self::Medium => "medium",
            Self::Pin => "pin",
        }
    }

    // A missing pin copy is not answered with its original: the app draws it
    // as a square, so a wide original would spill out of the pin. The app
    // keeps the pin's letter under it instead.
    pub(crate) fn falls_back_to_original(self) -> bool {
        self != Self::Pin
    }

    // A small copy covers a square (it is cropped round or square when drawn),
    // a thumb fits its longer side and a medium fits a phone screen's box.
    // A pin copy is the middle square. Nothing is ever enlarged.
    pub(crate) fn size_for(self, width: u32, height: u32) -> (u32, u32) {
        let fit = |target: u32, side: u32| f64::from(target) / f64::from(side);
        let scale = match self {
            Self::Pin => {
                let side = PIN_SIDE.min(width.min(height)).max(1);
                return (side, side);
            }
            Self::Small => fit(SMALL_SHORT_SIDE, width.min(height)),
            Self::Thumb => fit(THUMB_LONG_SIDE, width.max(height)),
            Self::Medium => fit(MEDIUM_WIDTH, width).min(fit(MEDIUM_HEIGHT, height)),
        };
        if scale >= 1.0 {
            return (width, height);
        }
        let scaled = |value: u32| ((f64::from(value) * scale).round() as u32).max(1);
        (scaled(width), scaled(height))
    }
}

pub(crate) struct ImageVariantFile {
    pub(crate) variant: ImageVariant,
    pub(crate) bytes: Vec<u8>,
}

pub(crate) struct SizedImage {
    pub(crate) width: u32,
    pub(crate) height: u32,
    pub(crate) variants: Vec<ImageVariantFile>,
}

/// `/uploads/a/b.jpg` (or the storage key `a/b.jpg`) to the path of one copy.
/// Only JPEG originals have copies; the server stores every photo as JPEG.
pub(crate) fn image_variant_path(original: &str, variant: ImageVariant) -> Option<String> {
    if original_for_variant(original).is_some() {
        return None;
    }
    let stem = original.strip_suffix(".jpg")?;
    if stem.is_empty() || stem.ends_with('/') {
        return None;
    }
    Some(format!("{stem}.{}.jpg", variant.name()))
}

/// The original a copy was made from, or `None` for a path that is no copy.
pub(crate) fn original_for_variant(path: &str) -> Option<String> {
    variant_of(path).map(|(_, original)| original)
}

/// Which copy a path is, with its original.
pub(crate) fn variant_of(path: &str) -> Option<(ImageVariant, String)> {
    ImageVariant::ALL.into_iter().find_map(|variant| {
        let stem = path.strip_suffix(&format!(".{}.jpg", variant.name()))?;
        (!stem.is_empty() && !stem.ends_with('/')).then(|| (variant, format!("{stem}.jpg")))
    })
}

// The middle square of `source`, scaled to `side`.
fn middle_square(source: &RgbImage, side: u32) -> RgbImage {
    let short = source.width().min(source.height());
    let x = (source.width() - short) / 2;
    let y = (source.height() - short) / 2;
    let square = image::imageops::crop_imm(source, x, y, short, short).to_image();
    if short == side {
        return square;
    }
    image::imageops::resize(&square, side, side, FilterType::Lanczos3)
}

pub(crate) fn image_variant_keys(original: &str) -> Vec<String> {
    ImageVariant::ALL
        .into_iter()
        .filter_map(|variant| image_variant_path(original, variant))
        .collect()
}

pub(crate) fn render_image_variants(
    image: &RgbImage,
) -> Result<Vec<ImageVariantFile>, image::ImageError> {
    let mut rendered: Vec<RgbImage> = Vec::with_capacity(ImageVariant::ALL.len());
    let mut files = Vec::with_capacity(ImageVariant::ALL.len());
    for variant in ImageVariant::ALL {
        let (width, height) = variant.size_for(image.width(), image.height());
        let source = rendered
            .iter()
            .rev()
            .find(|copy| copy.width() >= width && copy.height() >= height)
            .unwrap_or(image);
        let copy = if variant == ImageVariant::Pin {
            middle_square(source, width)
        } else if (source.width(), source.height()) == (width, height) {
            source.clone()
        } else {
            image::imageops::resize(source, width, height, FilterType::Lanczos3)
        };
        let mut bytes = Vec::new();
        JpegEncoder::new_with_quality(&mut bytes, VARIANT_JPEG_QUALITY).encode(
            copy.as_raw(),
            copy.width(),
            copy.height(),
            image::ExtendedColorType::Rgb8,
        )?;
        files.push(ImageVariantFile { variant, bytes });
        rendered.push(copy);
    }
    Ok(files)
}

/// Measures and sizes a JPEG the server stored earlier (a video poster, or an
/// original during the backfill), under the same decode limits as an upload.
pub(crate) fn size_stored_jpeg(bytes: &[u8]) -> Result<SizedImage, image::ImageError> {
    let mut reader = ImageReader::with_format(Cursor::new(bytes), ImageFormat::Jpeg);
    reader.limits(image_decode_limits());
    let image = reader.decode()?.to_rgb8();
    Ok(SizedImage {
        width: image.width(),
        height: image.height(),
        variants: render_image_variants(&image)?,
    })
}

pub(crate) async fn size_stored_jpeg_blocking(bytes: Vec<u8>) -> Option<SizedImage> {
    match tokio::task::spawn_blocking(move || size_stored_jpeg(&bytes)).await {
        Ok(Ok(sized)) => Some(sized),
        Ok(Err(error)) => {
            tracing::warn!(%error, "Could not size a stored picture");
            None
        }
        Err(error) => {
            tracing::warn!(%error, "Sizing a stored picture stopped");
            None
        }
    }
}

/// Stores the copies of `original_key` (a storage key such as `media/x.jpg`).
/// A copy that fails to store is only logged: its link falls back to the
/// original when served.
pub(crate) async fn store_image_variants(original_key: &str, variants: Vec<ImageVariantFile>) {
    for file in variants {
        let Some(key) = image_variant_path(original_key, file.variant) else {
            continue;
        };
        if let Err(error) = store_variant_file(&key, file.bytes).await {
            tracing::warn!(%error, key, "Could not store a sized picture");
        }
    }
}

pub(super) async fn store_variant_file(key: &str, bytes: Vec<u8>) -> Result<()> {
    if let Some(store) = media_store() {
        store.put(key, bytes, "image/jpeg").await?;
        remember_variant_stored(key);
        return Ok(());
    }
    let destination = FilePath::new("uploads").join(key);
    if let Some(parent) = destination.parent() {
        tokio::fs::create_dir_all(parent).await?;
    }
    tokio::fs::write(destination, bytes).await?;
    Ok(())
}
