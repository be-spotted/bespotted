use crate::*;
use axum::body::HttpBody;
use std::future::Future;

// Every multipart field is held in memory until it is validated, and the API
// container has 2 GiB on the server. The budget also covers decoding the same upload.
pub(crate) const UPLOAD_MEMORY_BUDGET_MIB: usize = 512;
pub(crate) const MAX_PROFILE_IMAGE_MULTIPART_BYTES: usize = MAX_IMAGE_UPLOAD_BYTES + 1024 * 1024;
const MIB: u64 = 1024 * 1024;
const MAX_UPLOAD_PERMITS: u64 = (MAX_MEDIA_MULTIPART_BYTES as u64).div_ceil(MIB);
const UPLOAD_BODY_DEADLINE: StdDuration = StdDuration::from_secs(120);

pub(crate) fn upload_permits(content_length: Option<u64>) -> u32 {
    content_length.map_or(MAX_UPLOAD_PERMITS, |length| {
        length.div_ceil(MIB).clamp(1, MAX_UPLOAD_PERMITS)
    }) as u32
}

pub(crate) async fn reserve_upload_memory(
    State(budget): State<Arc<Semaphore>>,
    request: Request,
    next: Next,
) -> Response {
    if request.method() != axum::http::Method::POST {
        return next.run(request).await;
    }
    // From the body decoder, not the header: a request can carry a small
    // Content-Length next to Transfer-Encoding: chunked.
    let exact_size = request.body().size_hint().exact();
    let Ok(_permit) = budget.try_acquire_many_owned(upload_permits(exact_size)) else {
        return ApiError::TooManyRequests(
            "Trwa wysyłanie wielu plików. Spróbuj ponownie za chwilę.".into(),
        )
        .into_response();
    };
    next.run(request).await
}

/// The first field with one of these names, as its content type and bytes. Takes
/// the whole form reading under the deadline, including the parts before the file.
pub(crate) async fn read_image_field(
    multipart: &mut Multipart,
    names: &[&str],
) -> Result<Option<(String, Vec<u8>)>, ApiError> {
    within_upload_deadline(async {
        while let Some(field) = multipart
            .next_field()
            .await
            .map_err(ApiError::bad_request)?
        {
            if names.contains(&field.name().unwrap_or_default()) {
                let content_type = field.content_type().unwrap_or_default().to_owned();
                let bytes = field.bytes().await.map_err(ApiError::bad_request)?;
                return Ok(Some((content_type, bytes.to_vec())));
            }
        }
        Ok(None)
    })
    .await
}

// A slow client must not hold its share of the budget for as long as it likes.
pub(crate) async fn within_upload_deadline<T>(
    body: impl Future<Output = Result<T, ApiError>>,
) -> Result<T, ApiError> {
    tokio::time::timeout(UPLOAD_BODY_DEADLINE, body)
        .await
        .map_err(|_| ApiError::BadRequest("Wysyłanie pliku trwało zbyt długo.".into()))?
}
