use super::{ImageVariant, image_variant_path};
use crate::*;

/// A post picture's stored size and the links to its sized copies.
#[derive(Clone, Debug, Default, FromRow, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SpotImageSizes {
    #[sqlx(default)]
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) image_width: Option<i32>,
    #[sqlx(default)]
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) image_height: Option<i32>,
    #[sqlx(skip)]
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) image_small_url: Option<String>,
    #[sqlx(skip)]
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) image_thumb_url: Option<String>,
    #[sqlx(skip)]
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) image_medium_url: Option<String>,
    #[sqlx(skip)]
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) author_avatar_small_url: Option<String>,
    // The map pin's picture (pin_picture_of) as its square pin copy.
    #[sqlx(skip)]
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) pin_picture_url: Option<String>,
}

impl SpotImageSizes {
    pub(crate) fn measured(dimensions: Option<(u32, u32)>) -> Self {
        let pixels = |value: u32| i32::try_from(value).ok();
        Self {
            image_width: dimensions.and_then(|(width, _)| pixels(width)),
            image_height: dimensions.and_then(|(_, height)| pixels(height)),
            ..Self::default()
        }
    }
}

/// The profile's own pictures: the header avatar and cover keep their
/// originals for the photo viewer, these are for drawing them.
#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ProfileImageSizes {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) avatar_small_url: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) avatar_thumb_url: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) cover_medium_url: Option<String>,
}

/// A link to one sized copy of `raw`, signed exactly like `raw` would be. A
/// picture without copies (not a stored JPEG) gets its own link instead.
pub(crate) fn sign_image_variant(
    signer: &MediaUrlSigner,
    raw: Option<&str>,
    variant: ImageVariant,
    valid_until: Option<DateTime<Utc>>,
) -> Option<String> {
    let raw = raw?;
    let variant_path =
        normalize_local_upload_url(raw).and_then(|path| image_variant_path(&path, variant));
    let source = variant_path.as_deref().unwrap_or(raw);
    Some(match valid_until {
        Some(until) => signer.sign_url_until(source, until),
        None => signer.sign_url(source),
    })
}

pub(crate) fn sign_small_avatar(signer: &MediaUrlSigner, raw: Option<&str>) -> Option<String> {
    sign_image_variant(signer, raw, ImageVariant::Small, None)
}

fn filled(value: Option<&str>) -> Option<String> {
    value
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_owned)
}

/// The picture a map pin shows, the same choice as the web pin
/// (src/features/map/spotPinPicture.ts): the post's photo, else the author's
/// picture unless the post is anonymous. Reads the raw, unsigned fields.
pub(crate) fn pin_picture_of(spot: &Spot) -> Option<String> {
    let image = spot
        .media_kind
        .as_deref()
        .filter(|kind| *kind == "image")
        .and(spot.media_url.as_deref());
    filled(spot.image_url.as_deref())
        .or_else(|| filled(image))
        .or_else(|| {
            (!spot.is_anonymous)
                .then(|| filled(spot.author_avatar.as_deref()))
                .flatten()
        })
}

/// Fills the sized links from the raw, still unsigned spot fields.
pub(crate) fn sign_spot_image_sizes(
    signer: &MediaUrlSigner,
    spot: &mut Spot,
    valid_until: Option<DateTime<Utc>>,
) {
    let image = spot.image_url.as_deref();
    spot.image.image_small_url =
        sign_image_variant(signer, image, ImageVariant::Small, valid_until);
    spot.image.image_thumb_url =
        sign_image_variant(signer, image, ImageVariant::Thumb, valid_until);
    spot.image.image_medium_url =
        sign_image_variant(signer, image, ImageVariant::Medium, valid_until);
    spot.image.author_avatar_small_url = sign_image_variant(
        signer,
        spot.author_avatar.as_deref(),
        ImageVariant::Small,
        valid_until,
    );
    spot.image.pin_picture_url = sign_image_variant(
        signer,
        pin_picture_of(spot).as_deref(),
        ImageVariant::Pin,
        valid_until,
    );
}

pub(crate) fn sign_profile_image_sizes(signer: &MediaUrlSigner, profile: &mut UserProfile) {
    let avatar = profile.avatar_url.as_deref();
    profile.images = ProfileImageSizes {
        avatar_small_url: sign_small_avatar(signer, avatar),
        avatar_thumb_url: sign_image_variant(signer, avatar, ImageVariant::Thumb, None),
        cover_medium_url: sign_image_variant(
            signer,
            profile.cover_url.as_deref(),
            ImageVariant::Medium,
            None,
        ),
    };
}
