use crate::video_processing::{INPUT_FORMATS, run_tool};
use crate::*;
use std::path::{Path as FilePath, PathBuf};
use tokio::process::Command;

pub(crate) const MODERATION_FRAME_COUNT: usize = 4;
const MODERATION_FRAME_MAX_EDGE: u32 = 640;
const MODERATION_FRAME_TIMEOUT: StdDuration = StdDuration::from_secs(20);
const END_MARGIN_SECONDS: f64 = 0.25;

pub(crate) fn moderation_frame_path(id: &str, index: usize) -> PathBuf {
    PathBuf::from(format!("uploads/.processing/{id}-frame-{index}.jpg"))
}

// UUID v4 bytes 6 and 8 hold fixed version and variant bits, so they are not random.
const RANDOM_BYTE_OFFSETS: [usize; MODERATION_FRAME_COUNT] = [0, 2, 4, 10];

pub(crate) fn random_fractions() -> [f64; MODERATION_FRAME_COUNT] {
    let bytes = Uuid::new_v4().into_bytes();
    RANDOM_BYTE_OFFSETS
        .map(|offset| f64::from(u16::from_be_bytes([bytes[offset], bytes[offset + 1]])) / 65_536.0)
}

pub(crate) fn sample_positions(
    duration_seconds: f64,
    fractions: [f64; MODERATION_FRAME_COUNT],
) -> [f64; MODERATION_FRAME_COUNT] {
    let segment = duration_seconds / MODERATION_FRAME_COUNT as f64;
    let latest = (duration_seconds - END_MARGIN_SECONDS).max(duration_seconds / 2.0);
    std::array::from_fn(|index| {
        ((index as f64 + fractions[index].clamp(0.0, 1.0)) * segment).min(latest)
    })
}

fn unverifiable_video() -> ApiError {
    ApiError::BadRequest("Nie udało się sprawdzić filmu. Spróbuj ponownie lub wybierz inny.".into())
}

pub(crate) async fn collect_moderation_images(
    video: &FilePath,
    thumbnail_bytes: Vec<u8>,
    id: &str,
    duration_seconds: f64,
) -> Result<Vec<Vec<u8>>, ApiError> {
    let mut images = vec![thumbnail_bytes];
    let segment = duration_seconds / MODERATION_FRAME_COUNT as f64;
    let positions = sample_positions(duration_seconds, random_fractions());
    for (index, position) in positions.into_iter().enumerate() {
        let frame = moderation_frame_path(id, index);
        let mut bytes = extract_frame(video, &frame, position).await?;
        if bytes.is_none() {
            bytes = extract_frame(video, &frame, segment * index as f64).await?;
        }
        let Some(bytes) = bytes else {
            tracing::warn!(index, "Video moderation frame could not be extracted");
            return Err(unverifiable_video());
        };
        images.push(bytes);
    }
    Ok(images)
}

pub(crate) async fn extract_frame(
    input: &FilePath,
    output: &FilePath,
    seek_seconds: f64,
) -> Result<Option<Vec<u8>>, ApiError> {
    let mut command = Command::new(media_tool_path("FFMPEG_PATH", "ffmpeg"));
    command.args([
        "-hide_banner",
        "-loglevel",
        "error",
        "-nostdin",
        "-y",
        "-threads",
        "1",
        "-ss",
    ]);
    command.arg(format!("{seek_seconds:.3}"));
    command.args([
        "-protocol_whitelist",
        "file",
        "-format_whitelist",
        INPUT_FORMATS,
    ]);
    command.arg("-i").arg(input);
    command.args(["-map", "0:v:0", "-frames:v", "1", "-vf"]);
    command.arg(format!(
        "scale=w='min({edge},iw)':h='min({edge},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
        edge = MODERATION_FRAME_MAX_EDGE
    ));
    command.args(["-q:v", "4", "-map_metadata", "-1", "-f", "image2"]);
    command.arg(output);
    // ffmpeg exits with an error when the seek lands past the last frame. The
    // caller then tries an earlier position and fails closed if none works.
    match run_tool(command, MODERATION_FRAME_TIMEOUT, "ffmpeg moderation frame").await {
        Ok(_) => {}
        Err(ApiError::BadRequest(_)) => return Ok(None),
        Err(error) => return Err(error),
    }
    Ok(read_worker_output(output)
        .await?
        .filter(|bytes| !bytes.is_empty()))
}
