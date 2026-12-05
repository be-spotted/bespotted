use super::*;
use image::{DynamicImage, ImageFormat};
use std::{io::Cursor, process::Command as StdCommand};

mod spot_picture_lifecycle;
mod spot_pictures;

fn encoded_jpeg() -> Vec<u8> {
    let mut output = Cursor::new(Vec::new());
    DynamicImage::new_rgb8(2, 2)
        .write_to(&mut output, ImageFormat::Jpeg)
        .unwrap();
    output.into_inner()
}

#[test]
fn video_upload_checks_size_mime_and_container_signature() {
    let mut mp4 = vec![0_u8; 16];
    mp4[4..8].copy_from_slice(b"ftyp");
    assert!(validate_video_upload("video/mp4", mp4.clone()).is_ok());
    assert!(validate_video_upload("video/webm", mp4).is_err());
    assert!(validate_video_upload("application/octet-stream", vec![0; 16]).is_err());
    assert!(validate_video_upload("video/mp4", vec![0; MAX_VIDEO_UPLOAD_BYTES + 1]).is_err());
}

#[test]
fn probe_metadata_enforces_duration_and_dimensions() {
    let valid = br#"{
        "streams":[{"codec_type":"video","width":1080,"height":1920}],
        "format":{"duration":"29.95","format_name":"mov,mp4,m4a,3gp,3g2,mj2"}
    }"#;
    assert!(parse_probe_payload(valid).is_ok());

    let too_long = br#"{
        "streams":[{"codec_type":"video","width":640,"height":480}],
        "format":{"duration":"30.2","format_name":"mov,mp4"}
    }"#;
    assert!(matches!(
        parse_probe_payload(too_long),
        Err(ApiError::BadRequest(_))
    ));

    let too_large = br#"{
        "streams":[{"codec_type":"video","width":8000,"height":8000}],
        "format":{"duration":"1","format_name":"matroska,webm"}
    }"#;
    assert!(matches!(
        parse_probe_payload(too_large),
        Err(ApiError::BadRequest(_))
    ));
}

#[tokio::test]
async fn image_media_keeps_legacy_image_fallback() {
    let upload = validate_media_upload(&Arc::new(Semaphore::new(1)), "image/jpeg", encoded_jpeg())
        .await
        .unwrap();
    let state = test_state(
        PgPoolOptions::new()
            .connect_lazy("postgres://x:y@127.0.0.1:1/z")
            .unwrap(),
    );
    let media_guard = moderation_media::guard(&state, "media-user");
    let stored = process_media_upload(upload, Arc::new(Semaphore::new(1)), &media_guard)
        .await
        .unwrap();
    assert_eq!(stored.media_kind, "image");
    assert_eq!(stored.media_mime, "image/jpeg");
    assert_eq!(stored.media_url, stored.image_url);
    remove_uploaded_file(Some(&stored.media_url)).await;
}

#[tokio::test]
#[ignore = "requires ffmpeg and ffprobe"]
async fn video_is_transcoded_and_gets_jpeg_thumbnail() {
    let source = std::env::temp_dir().join(format!("bespotted-test-{}.mp4", Uuid::new_v4()));
    let output = StdCommand::new(media_tool_path("FFMPEG_PATH", "ffmpeg"))
        .args([
            "-hide_banner",
            "-loglevel",
            "error",
            "-f",
            "lavfi",
            "-i",
            "color=c=blue:s=64x64:d=1",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-an",
            "-y",
        ])
        .arg(&source)
        .output()
        .expect("ffmpeg must be installed");
    assert!(
        output.status.success(),
        "fixture ffmpeg failed: {}",
        String::from_utf8_lossy(&output.stderr)
    );
    let bytes = tokio::fs::read(&source).await.unwrap();
    let _ = tokio::fs::remove_file(&source).await;
    let upload = validate_media_upload(&Arc::new(Semaphore::new(1)), "video/mp4", bytes)
        .await
        .unwrap();
    let state = test_state(
        PgPoolOptions::new()
            .connect_lazy("postgres://x:y@127.0.0.1:1/z")
            .unwrap(),
    );
    let media_guard = moderation_media::guard(&state, "media-user");
    let stored = process_media_upload(upload, Arc::new(Semaphore::new(1)), &media_guard)
        .await
        .expect("video should be processed");

    assert_eq!(stored.media_kind, "video");
    assert_eq!(stored.media_mime, "video/mp4");
    assert_ne!(stored.media_url, stored.image_url);
    assert!(stored.media_url.ends_with(".mp4"));
    assert!(stored.image_url.ends_with("-thumbnail.jpg"));
    assert!(
        tokio::fs::try_exists(stored.media_url.trim_start_matches('/'))
            .await
            .unwrap()
    );
    assert!(
        tokio::fs::try_exists(stored.image_url.trim_start_matches('/'))
            .await
            .unwrap()
    );
    assert_eq!(stored.dimensions, Some((64, 64)));
    let poster_copy = image_variant_path(
        stored.image_url.trim_start_matches('/'),
        ImageVariant::Small,
    )
    .unwrap();
    assert!(tokio::fs::try_exists(&poster_copy).await.unwrap());

    remove_uploaded_file(Some(&stored.media_url)).await;
    remove_uploaded_file(Some(&stored.image_url)).await;
    assert!(!tokio::fs::try_exists(&poster_copy).await.unwrap());
}

#[tokio::test]
#[ignore = "requires ffmpeg and ffprobe"]
async fn a_one_frame_video_gets_a_thumbnail() {
    let source = std::env::temp_dir().join(format!("bespotted-test-{}.mp4", Uuid::new_v4()));
    let output = StdCommand::new(media_tool_path("FFMPEG_PATH", "ffmpeg"))
        .args([
            "-hide_banner",
            "-loglevel",
            "error",
            "-f",
            "lavfi",
            "-i",
            "color=c=red:s=320x240:r=25",
            "-frames:v",
            "1",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-y",
        ])
        .arg(&source)
        .output()
        .expect("ffmpeg must be installed");
    assert!(output.status.success());
    let bytes = tokio::fs::read(&source).await.unwrap();
    let _ = tokio::fs::remove_file(&source).await;
    let upload = validate_media_upload(&Arc::new(Semaphore::new(1)), "video/mp4", bytes)
        .await
        .unwrap();
    let state = test_state(
        PgPoolOptions::new()
            .connect_lazy("postgres://x:y@127.0.0.1:1/z")
            .unwrap(),
    );
    let media_guard = moderation_media::guard(&state, "media-user");
    let stored = process_media_upload(upload, Arc::new(Semaphore::new(1)), &media_guard)
        .await
        .expect("a one-frame video should be processed");

    assert!(stored.image_url.ends_with("-thumbnail.jpg"));
    remove_uploaded_file(Some(&stored.media_url)).await;
    remove_uploaded_file(Some(&stored.image_url)).await;
}

#[tokio::test]
#[ignore = "requires ffmpeg"]
async fn a_seek_past_the_last_frame_finds_no_frame_instead_of_failing() {
    let source = std::env::temp_dir().join(format!("bespotted-test-{}.mp4", Uuid::new_v4()));
    let output = StdCommand::new(media_tool_path("FFMPEG_PATH", "ffmpeg"))
        .args([
            "-hide_banner",
            "-loglevel",
            "error",
            "-f",
            "lavfi",
            "-i",
            "color=c=blue:s=64x64:d=1",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-y",
        ])
        .arg(&source)
        .output()
        .expect("ffmpeg must be installed");
    assert!(output.status.success());
    let frame = std::env::temp_dir().join(format!("bespotted-frame-{}.jpg", Uuid::new_v4()));

    let past_end = video_processing::frames::extract_frame(&source, &frame, 30.0).await;
    let first = video_processing::frames::extract_frame(&source, &frame, 0.0).await;

    let _ = std::fs::remove_file(&source);
    let _ = std::fs::remove_file(&frame);
    assert!(matches!(past_end, Ok(None)), "{past_end:?}");
    assert!(matches!(first, Ok(Some(bytes)) if !bytes.is_empty()));
}
