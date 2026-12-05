use crate::moderation_lab::{dry_run_image, image_view, lab_state};
use crate::*;

pub(crate) fn image_router() -> Router<AppState> {
    Router::new().route(
        "/api/admin/moderation/lab/image-check",
        post(check_image).layer(DefaultBodyLimit::max(MAX_PROFILE_IMAGE_MULTIPART_BYTES)),
    )
}

/// One picture, as the `media` field of a post would carry it, checked like a
/// real upload and never stored. The bytes stay in this request's memory: the
/// multipart body is read into a buffer, decoded and re-encoded in memory and
/// sent to the filter as a data URL, then dropped with the response.
async fn check_image(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    mut multipart: Multipart,
) -> Result<Response, ApiError> {
    require_admin(&state, &user)?;
    let started = Instant::now();
    let mut upload: Option<(String, Vec<u8>)> = None;
    while let Some(field) = multipart
        .next_field()
        .await
        .map_err(ApiError::bad_request)?
    {
        if field.name() != Some("media") || upload.is_some() {
            continue;
        }
        let content_type = field.content_type().unwrap_or_default().to_owned();
        if !content_type
            .trim()
            .to_ascii_lowercase()
            .starts_with("image/")
        {
            return Err(ApiError::BadRequest(
                "Tester sprawdza tylko zdjęcia: JPEG, PNG albo WebP.".into(),
            ));
        }
        let bytes = field.bytes().await.map_err(ApiError::bad_request)?.to_vec();
        upload = Some((content_type, bytes));
    }
    let (content_type, bytes) =
        upload.ok_or_else(|| ApiError::BadRequest("Dodaj zdjęcie w polu media.".into()))?;
    let lab = lab_state(&state);
    let trace = dry_run_image(&lab, content_type, bytes).await?;
    let total = u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX);
    Ok(no_store_json(image_view(&lab, trace, total).await))
}
