use super::duplicate_submit::count;
use super::moderation_fake::*;
use super::moderation_media::*;
use super::moderation_media_flow::leftover_frame_files;
use super::*;
use crate::video_processing::frames::{
    collect_moderation_images, random_fractions, sample_positions,
};
use base64::{Engine, engine::general_purpose::STANDARD};
use std::path::Path as FilePath;
use std::process::Command as StdCommand;

fn run_ffmpeg(args: &[&str], output: &FilePath) -> Vec<u8> {
    let result = StdCommand::new(media_tool_path("FFMPEG_PATH", "ffmpeg"))
        .args(["-hide_banner", "-loglevel", "error", "-y"])
        .args(args)
        .arg(output)
        .output()
        .expect("ffmpeg must be installed");
    assert!(
        result.status.success(),
        "{}",
        String::from_utf8_lossy(&result.stderr)
    );
    let bytes = std::fs::read(output).unwrap();
    let _ = std::fs::remove_file(output);
    bytes
}

fn temp_video_path() -> std::path::PathBuf {
    std::env::temp_dir().join(format!("bespotted-hardening-{}.mp4", Uuid::new_v4()))
}

fn ramp_video(seconds: u32) -> Vec<u8> {
    let source = format!("color=c=black:s=64x64:d={seconds}:r=10,geq=r='255*T/{seconds}':g=0:b=0");
    run_ffmpeg(
        &[
            "-f", "lavfi", "-i", &source, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-an",
        ],
        &temp_video_path(),
    )
}

fn short_video_long_audio() -> Vec<u8> {
    run_ffmpeg(
        &[
            "-f",
            "lavfi",
            "-i",
            "testsrc=s=64x64:d=3:r=10",
            "-f",
            "lavfi",
            "-i",
            "sine=d=30",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
        ],
        &temp_video_path(),
    )
}

fn forge_duration(bytes: &[u8], seconds: u32) -> Vec<u8> {
    let mut forged = bytes.to_vec();
    for tag in [b"mvhd", b"mdhd"] {
        let at = forged
            .windows(4)
            .position(|window| window == tag)
            .expect("mp4 header box");
        assert_eq!(forged[at + 4], 0, "only version 0 boxes are forged");
        let timescale = u32::from_be_bytes(forged[at + 16..at + 20].try_into().unwrap());
        forged[at + 20..at + 24].copy_from_slice(&(timescale * seconds).to_be_bytes());
    }
    forged
}

fn ramp_second(request: &Value, total_seconds: f64) -> f64 {
    let url = request["input"][0]["image_url"]["url"].as_str().unwrap();
    let jpeg = STANDARD
        .decode(url.strip_prefix("data:image/jpeg;base64,").unwrap())
        .unwrap();
    let image = image::load_from_memory(&jpeg).unwrap().to_rgb8();
    let sum: u64 = image.pixels().map(|pixel| u64::from(pixel[0])).sum();
    sum as f64 / f64::from(image.width() * image.height()) / 255.0 * total_seconds
}

async fn run_video(state: &AppState, user: &str, bytes: Vec<u8>) -> Result<StoredMedia, ApiError> {
    process_media_upload(
        validate_media_upload(&Arc::new(Semaphore::new(1)), "video/mp4", bytes)
            .await
            .unwrap(),
        Arc::new(Semaphore::new(1)),
        &guard(state, user),
    )
    .await
}

#[test]
fn sample_positions_stay_inside_their_segment_and_the_stream() {
    for duration in [0.1, 0.5, 2.0, 3.0, 29.9] {
        for fractions in [[0.0; 4], [0.5; 4], [0.999; 4], [1.0; 4]] {
            let positions = sample_positions(duration, fractions);
            for (index, position) in positions.iter().enumerate() {
                let start = duration * index as f64 / 4.0;
                let end = duration * (index as f64 + 1.0) / 4.0;
                assert!(*position >= 0.0 && *position <= duration, "{duration}");
                assert!(*position <= end + 1e-9, "{duration} {index}");
                assert!(*position >= start.min(duration - 0.25).min(duration / 2.0) - 1e-9);
            }
        }
    }
    let first = sample_positions(20.0, [0.1, 0.2, 0.3, 0.4]);
    let second = sample_positions(20.0, [0.9, 0.8, 0.7, 0.6]);
    assert_ne!(first, second, "positions must follow the random fractions");
}

#[test]
fn random_fractions_reach_the_whole_of_every_segment() {
    let mut lowest = [1.0_f64; 4];
    let mut highest = [0.0_f64; 4];
    for _ in 0..5_000 {
        for (index, fraction) in random_fractions().into_iter().enumerate() {
            lowest[index] = lowest[index].min(fraction);
            highest[index] = highest[index].max(fraction);
        }
    }
    for index in 0..4 {
        assert!(lowest[index] < 0.05, "segment {index}: {}", lowest[index]);
        assert!(highest[index] > 0.95, "segment {index}: {}", highest[index]);
    }
}

#[test]
fn stored_duration_over_the_limit_or_unreadable_is_rejected() {
    let parse = |duration: &str| {
        crate::video_processing::parse_stored_duration(
            format!(r#"{{"streams":[{{"codec_type":"video","duration":"{duration}"}}]}}"#)
                .as_bytes(),
        )
    };
    assert_eq!(parse("29.95").unwrap(), 29.95);
    assert!(matches!(parse("30.2"), Err(ApiError::BadRequest(_))));
    assert!(matches!(parse("N/A"), Err(ApiError::BadRequest(_))));
    assert!(matches!(parse("0"), Err(ApiError::BadRequest(_))));
    assert!(matches!(
        crate::video_processing::parse_stored_duration(br#"{"streams":[]}"#),
        Err(ApiError::BadRequest(_))
    ));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL and ffmpeg"]
async fn forged_duration_still_samples_the_whole_video() {
    let (provider, request_count, captured) =
        scripted_provider(|_| (StatusCode::OK, openai_allowed())).await;
    let state = media_state(&provider.url).await;
    let forged = forge_duration(&ramp_video(10), 1);

    let stored = run_video(&state, "forger", forged).await.unwrap();

    assert_eq!(hits(&request_count), 5);
    let seconds: Vec<f64> = captured.lock().unwrap()[1..]
        .iter()
        .map(|(_, body)| ramp_second(body, 10.0))
        .collect();
    for (index, second) in seconds.iter().enumerate() {
        let low = index as f64 * 2.5 - 0.6;
        let high = (index as f64 + 1.0) * 2.5 + 0.6;
        assert!(
            (low..=high).contains(second),
            "frame {index} came from second {second}, expected {low}..{high}"
        );
    }
    assert_eq!(leftover_frame_files().await, 0);
    remove_uploaded_file(Some(&stored.media_url)).await;
    remove_uploaded_file(Some(&stored.image_url)).await;
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL and ffmpeg"]
async fn short_video_with_long_audio_is_checked_in_full() {
    let (provider, request_count, _) =
        scripted_provider(|_| (StatusCode::OK, openai_allowed())).await;
    let state = media_state(&provider.url).await;

    let stored = run_video(&state, "long-audio", short_video_long_audio())
        .await
        .expect("a valid short video must pass");

    assert_eq!(hits(&request_count), 5);
    assert_eq!(leftover_frame_files().await, 0);
    remove_uploaded_file(Some(&stored.media_url)).await;
    remove_uploaded_file(Some(&stored.image_url)).await;
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL and ffmpeg"]
async fn very_short_videos_pass_every_time() {
    let (provider, _, _) = scripted_provider(|_| (StatusCode::OK, openai_allowed())).await;
    let state = media_state(&provider.url).await;
    for _ in 0..4 {
        let video = run_ffmpeg(
            &[
                "-f",
                "lavfi",
                "-i",
                "testsrc=s=64x64:d=0.4:r=5",
                "-c:v",
                "libx264",
                "-pix_fmt",
                "yuv420p",
                "-an",
            ],
            &temp_video_path(),
        );
        let stored = run_video(&state, "tiny", video)
            .await
            .expect("a valid very short video must pass");
        remove_uploaded_file(Some(&stored.media_url)).await;
        remove_uploaded_file(Some(&stored.image_url)).await;
    }
}

#[tokio::test]
#[ignore = "requires ffmpeg"]
async fn a_missing_frame_fails_closed() {
    let staged = std::env::temp_dir().join(format!("bespotted-staged-{}.mp4", Uuid::new_v4()));
    let bytes = ramp_video(2);
    std::fs::write(&staged, bytes).unwrap();
    tokio::fs::create_dir_all("uploads/.processing")
        .await
        .unwrap();

    let result =
        collect_moderation_images(&staged, vec![1, 2, 3], "missing-frame-test", 40.0).await;

    assert!(matches!(result, Err(ApiError::BadRequest(_))));
    for index in 0..4 {
        let _ = std::fs::remove_file(format!(
            "uploads/.processing/missing-frame-test-frame-{index}.jpg"
        ));
    }
    let _ = std::fs::remove_file(&staged);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL and ffmpeg"]
async fn disabled_mode_stores_videos_without_any_provider_call_or_hash() {
    let (provider, request_count, _) =
        scripted_provider(|_| (StatusCode::OK, openai_flagged())).await;
    let mut state = media_state(&provider.url).await;
    state.image_moderation = None;
    assert!(
        guard(&state, "off")
            .content_hash(b"not hashed when disabled")
            .is_none()
    );

    let stored = run_video(&state, "off", ramp_video(2)).await.unwrap();

    assert_eq!(hits(&request_count), 0);
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM rate_limit_events").await,
        0
    );
    remove_uploaded_file(Some(&stored.media_url)).await;
    remove_uploaded_file(Some(&stored.image_url)).await;
}

#[test]
fn image_provider_cooldown_matrix() {
    use ModerationOutcome::*;
    for (outcome, expected) in [
        (Upstream4xx, true),
        (RateLimited, true),
        (Upstream5xx, true),
        (NetworkError, true),
        (Rejected, false),
        (Timeout, false),
        (InvalidResponse, false),
    ] {
        assert_eq!(
            failure_starts_cooldown(ModerationProvider::OpenAiImage, outcome),
            expected,
            "{outcome:?}"
        );
    }
    assert!(failure_starts_cooldown(ModerationProvider::Bielik, Timeout));
    assert!(failure_starts_cooldown(
        ModerationProvider::Bielik,
        Upstream4xx
    ));
    assert!(!failure_starts_cooldown(
        ModerationProvider::Bielik,
        RateLimited
    ));
    for (status, expected) in [
        (400, Rejected),
        (404, Rejected),
        (401, Upstream4xx),
        (403, Upstream4xx),
        (429, RateLimited),
        (503, Upstream5xx),
    ] {
        assert_eq!(ModerationFailure::from_image_status(status).0, expected);
    }
    assert_eq!(ModerationFailure::from_status(400).0, Upstream4xx);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn only_outages_start_the_image_cooldown() {
    for (status, cooldown) in [
        (StatusCode::BAD_REQUEST, false),
        (StatusCode::UNPROCESSABLE_ENTITY, false),
        (StatusCode::UNAUTHORIZED, true),
        (StatusCode::FORBIDDEN, true),
        (StatusCode::TOO_MANY_REQUESTS, true),
        (StatusCode::INTERNAL_SERVER_ERROR, true),
    ] {
        let (provider, request_count, _) =
            scripted_provider(move |_| (status, serde_json::json!({"error": "test-only"}))).await;
        let state = media_state(&provider.url).await;

        for _ in 0..2 {
            let result = guard(&state, "cooldown").check_image(&unique_image()).await;
            assert!(matches!(result, Err(ApiError::ModerationUnavailable)));
        }

        assert_eq!(
            state
                .moderation_cooldowns
                .is_active(ModerationProvider::OpenAiImage)
                .await,
            cooldown,
            "{status}"
        );
        assert_eq!(
            hits(&request_count),
            if cooldown { 1 } else { 2 },
            "{status}"
        );
    }
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_timeout_fails_only_that_file() {
    let (provider, request_count) = static_provider(
        StatusCode::OK,
        openai_allowed(),
        StdDuration::from_millis(400),
    )
    .await;
    let mut state = media_state(&provider.url).await;
    state.moderation_provider_timeout = StdDuration::from_millis(60);

    for _ in 0..2 {
        let result = guard(&state, "slow").check_image(&unique_image()).await;
        assert!(matches!(result, Err(ApiError::ModerationUnavailable)));
    }

    assert_eq!(hits(&request_count), 2);
    assert!(
        !state
            .moderation_cooldowns
            .is_active(ModerationProvider::OpenAiImage)
            .await
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn the_daily_budget_blocks_before_any_provider_call() {
    let (provider, request_count, _) =
        scripted_provider(|_| (StatusCode::OK, openai_allowed())).await;
    let state = media_state(&provider.url).await;
    for _ in 0..39 {
        sqlx::query(
            "INSERT INTO rate_limit_events (id, user_id, action, created_at)
             VALUES ($1, 'budget-user', 'media_moderation_check', NOW())",
        )
        .bind(Uuid::new_v4().to_string())
        .execute(&state.db)
        .await
        .unwrap();
    }

    guard(&state, "budget-user")
        .check_image(&unique_image())
        .await
        .expect("the 40th check of the day is allowed");
    assert_eq!(hits(&request_count), 1);

    let over = guard(&state, "budget-user")
        .check_image(&unique_image())
        .await;

    assert!(matches!(over, Err(ApiError::TooManyRequests(_))));
    assert_eq!(hits(&request_count), 1, "no provider call over budget");
    guard(&state, "other-user")
        .check_image(&unique_image())
        .await
        .expect("the budget is per account");
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_provider_cooldown_does_not_use_up_the_daily_budget() {
    let (provider, request_count, _) =
        scripted_provider(|_| (StatusCode::OK, openai_allowed())).await;
    let state = media_state(&provider.url).await;
    state
        .moderation_cooldowns
        .start(ModerationProvider::OpenAiImage, StdDuration::from_secs(60))
        .await;

    let result = guard(&state, "cooldown-user")
        .check_image(&unique_image())
        .await;

    assert!(matches!(result, Err(ApiError::ModerationUnavailable)));
    assert_eq!(hits(&request_count), 0);
    let charged: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM rate_limit_events WHERE user_id = 'cooldown-user'",
    )
    .fetch_one(&state.db)
    .await
    .unwrap();
    assert_eq!(charged, 0);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn media_cases_can_never_be_approved_or_used_as_an_override() {
    let (provider, _, _) = scripted_provider(|_| (StatusCode::OK, openai_flagged())).await;
    let state = media_state(&provider.url).await;
    let image = unique_image();
    let context = ModerationAuditContext {
        actor_user_id: "appeal",
        subject_type: "spot",
        subject_id: None,
    };
    let blocked = guard(&state, "appeal").check_image(&image).await;
    assert!(matches!(blocked, Err(ApiError::ModerationBlocked(_))));
    let hash = media_content_hash(image.bytes());
    let case_id: String =
        sqlx::query_scalar("SELECT id FROM moderation_cases WHERE actor_user_id = 'appeal'")
            .fetch_one(&state.db)
            .await
            .unwrap();
    let review = |status: &str| {
        review_moderation_case(
            State(state.clone()),
            Extension(UserId("admin".into())),
            Path(case_id.clone()),
            Json(ReviewModerationCaseInput {
                status: status.into(),
                note: Some("notatka".into()),
            }),
        )
    };
    review("reviewing").await.unwrap();

    let approve = review("approved").await;
    assert!(matches!(approve, Err(ApiError::Conflict(_))));
    let status: String = sqlx::query_scalar("SELECT status FROM moderation_cases WHERE id = $1")
        .bind(&case_id)
        .fetch_one(&state.db)
        .await
        .unwrap();
    assert_eq!(status, "reviewing");

    sqlx::query("UPDATE moderation_cases SET status = 'approved', reviewed_at = NOW()")
        .execute(&state.db)
        .await
        .unwrap();
    assert!(!has_approved_override(&state, &context, Some(ModeratedField::Media), &hash).await);
    sqlx::query("UPDATE moderation_cases SET field = 'caption'")
        .execute(&state.db)
        .await
        .unwrap();
    assert!(
        has_approved_override(&state, &context, Some(ModeratedField::Caption), &hash).await,
        "text overrides keep working"
    );

    sqlx::query("UPDATE moderation_cases SET field = 'media', status = 'reviewing'")
        .execute(&state.db)
        .await
        .unwrap();
    review("confirmed").await.expect("confirm stays available");
}
