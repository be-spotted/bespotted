use crate::*;
use frames::{MODERATION_FRAME_COUNT, collect_moderation_images, moderation_frame_path};
use std::path::{Path as FilePath, PathBuf};
use tokio::{process::Command, sync::Semaphore, time::timeout};

pub(crate) mod frames;

const MAX_VIDEO_DURATION_SECONDS: f64 = 30.0;
const MAX_VIDEO_PIXELS: u64 = 12_000_000;
const PROBE_TIMEOUT: StdDuration = StdDuration::from_secs(10);
const TRANSCODE_TIMEOUT: StdDuration = StdDuration::from_secs(60);
const THUMBNAIL_TIMEOUT: StdDuration = StdDuration::from_secs(20);
// Content decides the demuxer, so without this a file could pick a playlist or
// concat demuxer. The upload check only looks at the first bytes.
pub(crate) const INPUT_FORMATS: &str = "mov,matroska";

#[derive(Debug, Deserialize)]
struct ProbePayload {
    #[serde(default)]
    streams: Vec<ProbeStream>,
    format: Option<ProbeFormat>,
}

#[derive(Debug, Deserialize)]
struct ProbeStream {
    codec_type: Option<String>,
    width: Option<u32>,
    height: Option<u32>,
    duration: Option<String>,
}

#[derive(Debug, Deserialize)]
struct ProbeFormat {
    duration: Option<String>,
    format_name: Option<String>,
}

pub(crate) async fn process_video_upload(
    upload: ValidatedVideoUpload,
    semaphore: Arc<Semaphore>,
    guard: &MediaGuard<'_>,
) -> Result<StoredMedia, ApiError> {
    let _permit = semaphore.try_acquire_owned().map_err(|_| {
        ApiError::TooManyRequests(
            "Trwa przetwarzanie innych filmów. Spróbuj ponownie za chwilę.".into(),
        )
    })?;
    tokio::fs::create_dir_all("uploads/media")
        .await
        .map_err(ApiError::internal)?;
    tokio::fs::create_dir_all("uploads/.processing")
        .await
        .map_err(ApiError::internal)?;

    let id = Uuid::new_v4().to_string();
    let input = PathBuf::from(format!(
        "uploads/.processing/{id}-input.{}",
        upload.extension
    ));
    let staged_video = PathBuf::from(format!("uploads/.processing/{id}.mp4"));
    let staged_thumbnail = PathBuf::from(format!("uploads/.processing/{id}.jpg"));
    let (bytes, content_hash) = if guard.enabled() {
        tokio::task::spawn_blocking(move || {
            let hash = media_content_hash(&upload.bytes);
            (upload.bytes, Some(hash))
        })
        .await
        .map_err(ApiError::internal)?
    } else {
        (upload.bytes, None)
    };
    let moderation = content_hash.as_deref().map(|hash| (guard, hash));
    tokio::fs::write(&input, bytes)
        .await
        .map_err(ApiError::internal)?;

    let result =
        process_video_files(&input, &staged_video, &staged_thumbnail, &id, moderation).await;
    for index in 0..MODERATION_FRAME_COUNT {
        remove_path_if_present(&moderation_frame_path(&id, index)).await;
    }
    remove_path_if_present(&input).await;
    remove_path_if_present(&staged_video).await;
    remove_path_if_present(&staged_thumbnail).await;
    result
}

async fn process_video_files(
    input: &FilePath,
    staged_video: &FilePath,
    staged_thumbnail: &FilePath,
    id: &str,
    moderation: Option<(&MediaGuard<'_>, &str)>,
) -> Result<StoredMedia, ApiError> {
    probe_video(input).await?;
    transcode_video(input, staged_video).await?;
    let duration_seconds = probe_stored_duration(staged_video).await?;
    let seek_seconds = (duration_seconds / 3.0).clamp(0.0, 1.0);
    // A video of one frame has nothing at duration / 3, so take the first frame.
    if create_thumbnail(staged_video, staged_thumbnail, seek_seconds)
        .await
        .is_err()
    {
        create_thumbnail(staged_video, staged_thumbnail, 0.0).await?;
    }

    let processing_failed = || ApiError::BadRequest("Przetworzony film jest pusty.".into());
    let video_bytes = read_worker_output(staged_video)
        .await?
        .filter(|bytes| !bytes.is_empty())
        .ok_or_else(processing_failed)?;
    let thumbnail_bytes = read_worker_output(staged_thumbnail)
        .await?
        .filter(|bytes| !bytes.is_empty())
        .ok_or_else(processing_failed)?;

    if let Some((guard, content_hash)) = moderation {
        let images =
            collect_moderation_images(staged_video, thumbnail_bytes.clone(), id, duration_seconds)
                .await?;
        guard
            .check_images(MediaKind::Video, content_hash, &images)
            .await?;
    }

    let sized_poster = size_stored_jpeg_blocking(thumbnail_bytes.clone()).await;
    let final_video = PathBuf::from(format!("uploads/media/{id}.mp4"));
    let final_thumbnail = PathBuf::from(format!("uploads/media/{id}-thumbnail.jpg"));
    tokio::fs::write(&final_video, video_bytes)
        .await
        .map_err(ApiError::internal)?;
    if let Err(error) = tokio::fs::write(&final_thumbnail, thumbnail_bytes).await {
        remove_path_if_present(&final_video).await;
        return Err(ApiError::internal(error));
    }

    store_video_files(id, &final_video, &final_thumbnail)
        .await
        .map_err(ApiError::internal)?;
    let poster_key = format!("media/{id}-thumbnail.jpg");
    let dimensions = match sized_poster {
        Some(sized) => {
            store_image_variants(&poster_key, sized.variants).await;
            Some((sized.width, sized.height))
        }
        None => None,
    };

    Ok(StoredMedia {
        media_kind: "video".into(),
        media_url: format!("/uploads/media/{id}.mp4"),
        media_mime: "video/mp4".into(),
        image_url: format!("/uploads/{poster_key}"),
        dimensions,
    })
}

async fn probe_video(input: &FilePath) -> Result<(), ApiError> {
    let mut command = Command::new(media_tool_path("FFPROBE_PATH", "ffprobe"));
    command.args([
        "-v",
        "error",
        "-protocol_whitelist",
        "file",
        "-format_whitelist",
        INPUT_FORMATS,
        "-select_streams",
        "v:0",
        "-show_entries",
        "stream=codec_type,width,height,duration:format=duration,format_name",
        "-of",
        "json",
    ]);
    command.arg(input);
    let output = run_tool(command, PROBE_TIMEOUT, "ffprobe").await?;
    parse_probe_payload(output.stdout.as_bytes())
}

pub(crate) fn parse_probe_payload(bytes: &[u8]) -> Result<(), ApiError> {
    let payload: ProbePayload = serde_json::from_slice(bytes)
        .map_err(|_| ApiError::BadRequest("Nie można odczytać metadanych filmu.".into()))?;
    let stream = payload
        .streams
        .iter()
        .find(|stream| stream.codec_type.as_deref() == Some("video"))
        .ok_or_else(|| ApiError::BadRequest("Plik nie zawiera obrazu wideo.".into()))?;
    let width = stream.width.unwrap_or(0);
    let height = stream.height.unwrap_or(0);
    let pixels = u64::from(width).saturating_mul(u64::from(height));
    if width == 0 || height == 0 || pixels > MAX_VIDEO_PIXELS {
        return Err(ApiError::BadRequest(
            "Film ma nieprawidłową lub zbyt dużą rozdzielczość.".into(),
        ));
    }
    let format_name = payload
        .format
        .as_ref()
        .and_then(|format| format.format_name.as_deref())
        .unwrap_or_default();
    if !format_name.split(',').any(|name| {
        matches!(
            name,
            "mov" | "mp4" | "m4a" | "3gp" | "3g2" | "mj2" | "matroska" | "webm"
        )
    }) {
        return Err(ApiError::BadRequest(
            "Nieobsługiwany kontener wideo.".into(),
        ));
    }
    let duration_seconds = payload
        .format
        .as_ref()
        .and_then(|format| format.duration.as_deref())
        .or(stream.duration.as_deref());
    check_duration(duration_seconds)?;
    Ok(())
}

async fn probe_stored_duration(video: &FilePath) -> Result<f64, ApiError> {
    let mut command = Command::new(media_tool_path("FFPROBE_PATH", "ffprobe"));
    command.args([
        "-v",
        "error",
        "-protocol_whitelist",
        "file",
        "-format_whitelist",
        INPUT_FORMATS,
        "-select_streams",
        "v:0",
        "-show_entries",
        "stream=codec_type,duration",
        "-of",
        "json",
    ]);
    command.arg(video);
    let output = run_tool(command, PROBE_TIMEOUT, "ffprobe stored video").await?;
    parse_stored_duration(output.stdout.as_bytes())
}

pub(crate) fn parse_stored_duration(bytes: &[u8]) -> Result<f64, ApiError> {
    let payload: ProbePayload = serde_json::from_slice(bytes)
        .map_err(|_| ApiError::BadRequest("Nie można odczytać metadanych filmu.".into()))?;
    let stream = payload
        .streams
        .iter()
        .find(|stream| stream.codec_type.as_deref() == Some("video"))
        .ok_or_else(|| ApiError::BadRequest("Plik nie zawiera obrazu wideo.".into()))?;
    check_duration(stream.duration.as_deref())
}

fn check_duration(raw: Option<&str>) -> Result<f64, ApiError> {
    let duration_seconds = raw
        .and_then(|value| value.parse::<f64>().ok())
        .filter(|value| value.is_finite() && *value > 0.0)
        .ok_or_else(|| ApiError::BadRequest("Nie można odczytać długości filmu.".into()))?;
    if duration_seconds > MAX_VIDEO_DURATION_SECONDS + 0.05 {
        return Err(ApiError::BadRequest(
            "Film może mieć maksymalnie 30 sekund.".into(),
        ));
    }
    Ok(duration_seconds)
}

async fn transcode_video(input: &FilePath, output: &FilePath) -> Result<(), ApiError> {
    let mut command = Command::new(media_tool_path("FFMPEG_PATH", "ffmpeg"));
    command.args([
        "-hide_banner",
        "-loglevel",
        "error",
        "-nostdin",
        "-y",
        "-protocol_whitelist",
        "file",
        "-format_whitelist",
        INPUT_FORMATS,
    ]);
    command.arg("-i").arg(input);
    command.args([
        "-map",
        "0:v:0",
        "-map",
        "0:a:0?",
        "-sn",
        "-dn",
        "-map_metadata",
        "-1",
        "-map_chapters",
        "-1",
        "-vf",
        "scale=w='min(1080,iw)':h='min(1920,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,format=yuv420p",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "24",
        "-threads",
        "2",
        "-t",
        "30",
        "-c:a",
        "aac",
        "-b:a",
        "128k",
        "-movflags",
        "+faststart",
        "-f",
        "mp4",
    ]);
    command.arg(output);
    run_tool(command, TRANSCODE_TIMEOUT, "ffmpeg transcode").await?;
    Ok(())
}

async fn create_thumbnail(
    input: &FilePath,
    output: &FilePath,
    seek_seconds: f64,
) -> Result<(), ApiError> {
    let mut command = Command::new(media_tool_path("FFMPEG_PATH", "ffmpeg"));
    command.args([
        "-hide_banner",
        "-loglevel",
        "error",
        "-nostdin",
        "-y",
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
    command.args([
        "-map",
        "0:v:0",
        "-frames:v",
        "1",
        "-vf",
        "scale=w='min(720,iw)':h='min(1280,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
        "-q:v",
        "3",
        "-map_metadata",
        "-1",
        "-f",
        "image2",
    ]);
    command.arg(output);
    run_tool(command, THUMBNAIL_TIMEOUT, "ffmpeg thumbnail").await?;
    Ok(())
}

pub(crate) async fn run_tool(
    command: Command,
    deadline: StdDuration,
    label: &str,
) -> Result<ToolOutput, ApiError> {
    let command = command.as_std();
    let request = ToolRequest {
        // By role, not by file name: FFMPEG_PATH may point at any build.
        tool: if command.get_program().to_string_lossy().contains("ffprobe") {
            "ffprobe".to_owned()
        } else {
            "ffmpeg".to_owned()
        },
        args: command
            .get_args()
            .map(|argument| argument.to_string_lossy().into_owned())
            .collect(),
    };
    let socket = env::var_os(MEDIA_WORKER_SOCKET_ENV).filter(|value| !value.is_empty());
    let run = async {
        match socket {
            Some(socket) => run_tool_on_worker(FilePath::new(&socket), &request).await,
            None => run_tool_process(&request).await,
        }
    };
    let output = timeout(deadline, run)
        .await
        .map_err(|_| ApiError::internal(format!("{label} przekroczył limit czasu")))?
        .map_err(ApiError::internal)?;
    if !output.success {
        tracing::warn!(tool = label, summary = %output.stderr, "Media processing command failed");
        return Err(ApiError::BadRequest(
            "Nie udało się bezpiecznie przetworzyć filmu.".into(),
        ));
    }
    Ok(output)
}

async fn remove_path_if_present(path: &FilePath) {
    if let Err(error) = tokio::fs::remove_file(path).await
        && error.kind() != std::io::ErrorKind::NotFound
    {
        tracing::warn!(%error, path = %path.display(), "Could not remove media staging file");
    }
}
