use axum::http::{Extensions, HeaderMap, Version};
use tower_http::compression::{
    CompressionLayer, CompressionLevel, Predicate,
    predicate::{NotForContentType, SizeAbove},
};

use crate::*;

const MIN_COMPRESSED_BODY_BYTES: u16 = 1024;

pub(crate) fn api_compression_layer() -> CompressionLayer<impl Predicate> {
    // Media is already compressed, and compressing video would drop
    // Accept-Ranges, so only text-like payloads are eligible. The fastest level
    // keeps most of the size gain on JSON for a fraction of the host CPU.
    CompressionLayer::new()
        .gzip(true)
        .quality(CompressionLevel::Fastest)
        .compress_when(
            SizeAbove::new(MIN_COMPRESSED_BODY_BYTES)
                .and(NotForContentType::SSE)
                .and(compressible_content_type),
        )
}

pub(crate) fn compressible_content_type(
    _status: StatusCode,
    _version: Version,
    headers: &HeaderMap,
    _extensions: &Extensions,
) -> bool {
    let Some(content_type) = headers
        .get(header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
    else {
        return false;
    };
    let mime = content_type
        .split(';')
        .next()
        .unwrap_or_default()
        .trim()
        .to_ascii_lowercase();
    mime == "application/json"
        || mime.ends_with("+json")
        || mime.starts_with("text/")
        || mime == "application/javascript"
}
