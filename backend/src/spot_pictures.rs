//! A post with several pictures. The first one lives in the post's own image
//! columns, so every older client keeps showing one picture; the rest are the
//! ordered `extra_pictures` list. Every picture is a stored JPEG with the same
//! sized copies, signed under the same rule as the first.
use crate::*;

pub(crate) const MAX_SPOT_PICTURES: usize = 4;
// Under the request's own limit (`MAX_MEDIA_MULTIPART_BYTES`), so the upload
// memory budget is the same as for one video.
pub(crate) const MAX_SPOT_PICTURES_BYTES: usize = MAX_VIDEO_UPLOAD_BYTES;

/// A picture after the first, as stored on the post row.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub(crate) struct StoredPicture {
    pub(crate) url: String,
    pub(crate) width: i32,
    pub(crate) height: i32,
}

pub(crate) type StoredPictureList = sqlx::types::Json<Vec<StoredPicture>>;

/// One picture of a post as a client draws it, every link signed like the
/// post's own image.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SpotPicture {
    pub(crate) url: String,
    pub(crate) small_url: String,
    pub(crate) thumb_url: String,
    pub(crate) medium_url: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) width: Option<i32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) height: Option<i32>,
}

fn signed_picture(
    signer: &MediaUrlSigner,
    raw: &str,
    width: Option<i32>,
    height: Option<i32>,
    valid_until: Option<DateTime<Utc>>,
) -> SpotPicture {
    let copy =
        |variant| sign_image_variant(signer, Some(raw), variant, valid_until).unwrap_or_default();
    SpotPicture {
        url: match valid_until {
            Some(until) => signer.sign_url_until(raw, until),
            None => signer.sign_url(raw),
        },
        small_url: copy(ImageVariant::Small),
        thumb_url: copy(ImageVariant::Thumb),
        medium_url: copy(ImageVariant::Medium),
        width,
        height,
    }
}

/// Every picture of a post in order, from its raw, still unsigned fields. A
/// video or a text post has none: a video's poster is not a picture.
pub(crate) fn signed_spot_pictures(
    signer: &MediaUrlSigner,
    image_url: Option<&str>,
    media_kind: Option<&str>,
    first_size: (Option<i32>, Option<i32>),
    extras: &[StoredPicture],
    valid_until: Option<DateTime<Utc>>,
) -> Vec<SpotPicture> {
    let Some(first) = image_url.filter(|_| media_kind == Some("image")) else {
        return Vec::new();
    };
    std::iter::once(signed_picture(
        signer,
        first,
        first_size.0,
        first_size.1,
        valid_until,
    ))
    .chain(extras.iter().map(|picture| {
        signed_picture(
            signer,
            &picture.url,
            Some(picture.width),
            Some(picture.height),
            valid_until,
        )
    }))
    .collect()
}

pub(crate) fn sign_spot_pictures(
    signer: &MediaUrlSigner,
    spot: &mut Spot,
    valid_until: Option<DateTime<Utc>>,
) {
    spot.pictures = signed_spot_pictures(
        signer,
        spot.image_url.as_deref(),
        spot.media_kind.as_deref(),
        (spot.image.image_width, spot.image.image_height),
        &spot.extra_pictures,
        valid_until,
    );
}

fn pixels(value: u32) -> i32 {
    i32::try_from(value).unwrap_or(i32::MAX)
}

/// Checks every picture, then stores them all. A blocked picture stores none;
/// a failed store removes the pictures stored before it.
pub(crate) async fn process_picture_uploads(
    pictures: Vec<ValidatedImageUpload>,
    guard: &MediaGuard<'_>,
) -> Result<(StoredMedia, Vec<StoredPicture>), ApiError> {
    guard.check_pictures(&pictures).await?;
    let mime = pictures
        .first()
        .map(|picture| picture.mime().to_owned())
        .ok_or_else(|| ApiError::internal("A picture post has no pictures"))?;
    let mut stored: Vec<StoredPicture> = Vec::with_capacity(pictures.len());
    for picture in pictures {
        let (width, height) = picture.dimensions();
        match store_image_upload(picture, None).await {
            Ok(url) => stored.push(StoredPicture {
                url,
                width: pixels(width),
                height: pixels(height),
            }),
            Err(error) => {
                remove_picture_files(&stored).await;
                return Err(error);
            }
        }
    }
    let mut stored = stored.into_iter();
    let first = stored
        .next()
        .ok_or_else(|| ApiError::internal("A picture post has no pictures"))?;
    let media = StoredMedia {
        media_kind: "image".into(),
        media_url: first.url.clone(),
        media_mime: mime,
        image_url: first.url,
        dimensions: Some((first.width as u32, first.height as u32)),
    };
    Ok((media, stored.collect()))
}

pub(crate) async fn remove_picture_files(pictures: &[StoredPicture]) {
    for picture in pictures {
        remove_uploaded_file(Some(&picture.url)).await;
    }
}

/// The SQL rows of every stored picture after the first, one URL per row, for
/// queries that collect all files of `table` (`spots` or `scheduled_spots`).
pub(crate) fn extra_picture_urls_sql(table: &str, filter: &str) -> String {
    format!(
        "SELECT picture->>'url' FROM {table}
         CROSS JOIN LATERAL jsonb_array_elements({table}.extra_pictures) AS picture
         WHERE {filter}"
    )
}
