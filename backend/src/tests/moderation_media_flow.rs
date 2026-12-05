use super::duplicate_submit::*;
use super::moderation_fake::*;
use super::moderation_media::*;
use super::*;
use std::path::Path as FilePath;
use std::process::Command as StdCommand;

async fn media_flow_state(users: &[&str], endpoint: &str) -> AppState {
    let mut state = spot_state(users).await;
    state.image_moderation = Some(ImageModeration::new("test-only-image-key".into()));
    state.openai_moderation_api_url = endpoint.to_owned();
    state.moderation_provider_timeout = StdDuration::from_secs(5);
    state.moderation_provider_cooldown = StdDuration::from_millis(80);
    state
}

async fn directory_holds_bytes(directory: &str, expected: &[u8]) -> bool {
    let Ok(mut entries) = tokio::fs::read_dir(directory).await else {
        return false;
    };
    while let Ok(Some(entry)) = entries.next_entry().await {
        if entry.file_type().await.is_ok_and(|kind| kind.is_file())
            && tokio::fs::read(entry.path())
                .await
                .is_ok_and(|bytes| bytes == expected)
        {
            return true;
        }
    }
    false
}

async fn image_was_stored(png: &[u8]) -> bool {
    let expected = validate_image_upload("image/png", png.to_vec())
        .unwrap()
        .bytes()
        .to_vec();
    for directory in [
        "uploads",
        "uploads/avatars",
        "uploads/covers",
        "uploads/media",
    ] {
        if directory_holds_bytes(directory, &expected).await {
            return true;
        }
    }
    false
}

async fn media_cases(
    db: &PgPool,
    actor: &str,
) -> Vec<(String, Option<String>, String, String, String, String)> {
    sqlx::query_as(
        "SELECT subject_type, subject_id, content, content_hash, source, field
         FROM moderation_cases WHERE actor_user_id = $1 ORDER BY created_at",
    )
    .bind(actor)
    .fetch_all(db)
    .await
    .unwrap()
}

fn caption(text: &str) -> Vec<(&str, &str)> {
    spot_fields(text, "52.2297")
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn blocked_spot_image_is_not_stored_and_records_a_hashed_placeholder_case() {
    let (provider, request_count, _) =
        scripted_provider(|_| (StatusCode::OK, openai_flagged())).await;
    let state = media_flow_state(&["blocked-author"], &provider.url).await;
    let png = unique_png();

    for _ in 0..2 {
        let result = submit_spot(
            &state,
            "blocked-author",
            &caption("Zdjecie na mapie"),
            Some(&png),
        )
        .await;
        assert!(matches!(
            result,
            Err(ApiError::ModerationBlocked(Rejection {
                field: Some(ModeratedField::Media),
                ..
            }))
        ));
    }

    assert_eq!(
        hits(&request_count),
        1,
        "the repeat is answered from the cache"
    );
    assert_eq!(count(&state.db, "SELECT COUNT(*) FROM spots").await, 0);
    assert!(!image_was_stored(&png).await);
    let expected_hash = media_content_hash(
        validate_image_upload("image/png", png.clone())
            .unwrap()
            .bytes(),
    );
    let cases = media_cases(&state.db, "blocked-author").await;
    assert_eq!(cases.len(), 1, "a repeat must not add a second active case");
    let (subject, subject_id, content, hash, source, field) = &cases[0];
    assert_eq!(subject, "spot");
    assert_eq!(subject_id, &None);
    assert_eq!(content, "[zdjęcie, plik nie jest zapisywany]");
    assert_eq!(hash, &expected_hash);
    assert_eq!(source, "automatic_block");
    assert_eq!(field, "media");
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn allowed_spot_image_publishes() {
    let (provider, request_count, _) =
        scripted_provider(|_| (StatusCode::OK, openai_allowed())).await;
    let state = media_flow_state(&["image-author"], &provider.url).await;

    let (status, Json(spot)) = submit_spot(
        &state,
        "image-author",
        &caption("Ladny widok"),
        Some(&unique_png()),
    )
    .await
    .unwrap();

    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(spot.media_kind.as_deref(), Some("image"));
    assert_eq!(hits(&request_count), 1);
    assert!(media_cases(&state.db, "image-author").await.is_empty());
    remove_uploaded_file(
        spot.media_url
            .as_deref()
            .and_then(|url| url.split('?').next()),
    )
    .await;
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn provider_down_blocks_media_with_a_retryable_error_but_not_text_posts() {
    let (provider, request_count, _) = scripted_provider(|_| {
        (
            StatusCode::SERVICE_UNAVAILABLE,
            serde_json::json!({"error": "test-only"}),
        )
    })
    .await;
    let state = media_flow_state(&["outage-author"], &provider.url).await;
    let png = unique_png();

    let media = submit_spot(&state, "outage-author", &caption("Ze zdjeciem"), Some(&png)).await;
    let error = media.expect_err("media must fail closed");
    assert!(matches!(error, ApiError::ModerationUnavailable));
    let response = error.into_response();
    assert_eq!(response.status(), StatusCode::SERVICE_UNAVAILABLE);
    assert!(response.headers().contains_key(header::RETRY_AFTER));
    assert!(!image_was_stored(&png).await);
    assert_eq!(count(&state.db, "SELECT COUNT(*) FROM spots").await, 0);
    assert!(media_cases(&state.db, "outage-author").await.is_empty());

    let calls_before = hits(&request_count);
    let (status, _) = submit_spot(&state, "outage-author", &caption("Sam tekst"), None)
        .await
        .expect("text-only posts must keep publishing");
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(hits(&request_count), calls_before);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn an_approved_media_case_never_lets_the_same_file_skip_the_check() {
    let (provider, request_count, _) =
        scripted_provider(|_| (StatusCode::OK, openai_flagged())).await;
    let state = media_flow_state(&["appeal-author"], &provider.url).await;
    let png = unique_png();
    let first = submit_spot(
        &state,
        "appeal-author",
        &caption("Pierwsza proba"),
        Some(&png),
    )
    .await;
    assert!(matches!(first, Err(ApiError::ModerationBlocked(_))));
    sqlx::query(
        "UPDATE moderation_cases
         SET status = 'approved', reviewer_user_id = 'admin', reviewer_note = 'x',
             reviewed_at = NOW()
         WHERE actor_user_id = 'appeal-author'",
    )
    .execute(&state.db)
    .await
    .unwrap();
    let calls_before = hits(&request_count);

    let second = submit_spot(&state, "appeal-author", &caption("Druga proba"), Some(&png)).await;

    assert!(matches!(second, Err(ApiError::ModerationBlocked(_))));
    assert_eq!(hits(&request_count), calls_before, "decision cache answers");
    assert!(!image_was_stored(&png).await);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn blocked_avatar_and_cover_are_not_stored_or_applied() {
    let (provider, _, _) = scripted_provider(|_| (StatusCode::OK, openai_flagged())).await;
    let state = media_flow_state(&["profile-author"], &provider.url).await;

    for (field, cover) in [("avatar", false), ("cover", true)] {
        let png = unique_png();
        let form = multipart_files(&state, &[], &[(field, &png)]).await;
        let user = Extension(UserId("profile-author".into()));
        let result = if cover {
            update_current_user_cover(State(state.clone()), user, form).await
        } else {
            update_current_user_avatar(State(state.clone()), user, form).await
        };
        assert!(
            matches!(
                result,
                Err(ApiError::ModerationBlocked(Rejection {
                    field: Some(ModeratedField::Media),
                    ..
                }))
            ),
            "{field} must be blocked"
        );
        assert!(
            !image_was_stored(&png).await,
            "{field} bytes must not be stored"
        );
    }

    let (avatar, cover): (Option<String>, Option<String>) = sqlx::query_as(
        "SELECT avatar_url, cover_url FROM user_profiles WHERE user_id = 'profile-author'",
    )
    .fetch_one(&state.db)
    .await
    .unwrap();
    assert_eq!((avatar, cover), (None, None));
    let cases = media_cases(&state.db, "profile-author").await;
    assert_eq!(cases.len(), 2);
    assert!(cases.iter().all(|case| case.0 == "profile"
        && case.1.as_deref() == Some("profile-author")
        && case.5 == "media"));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn allowed_avatar_is_applied() {
    let (provider, request_count, _) =
        scripted_provider(|_| (StatusCode::OK, openai_allowed())).await;
    let state = media_flow_state(&["avatar-author"], &provider.url).await;
    let png = unique_png();
    let form = multipart_files(&state, &[], &[("avatar", &png)]).await;

    let _ = update_current_user_avatar(
        State(state.clone()),
        Extension(UserId("avatar-author".into())),
        form,
    )
    .await
    .unwrap();

    assert_eq!(hits(&request_count), 1);
    let avatar: Option<String> =
        sqlx::query_scalar("SELECT avatar_url FROM user_profiles WHERE user_id = 'avatar-author'")
            .fetch_one(&state.db)
            .await
            .unwrap();
    remove_uploaded_file(avatar.as_deref()).await;
    assert!(avatar.is_some());
}

fn make_video(width: u32, height: u32) -> Vec<u8> {
    let path = std::env::temp_dir().join(format!("bespotted-moderation-{}.mp4", Uuid::new_v4()));
    let output = StdCommand::new(media_tool_path("FFMPEG_PATH", "ffmpeg"))
        .args(["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i"])
        .arg(format!("testsrc=size={width}x{height}:rate=10:duration=2"))
        .args(["-c:v", "libx264", "-pix_fmt", "yuv420p", "-an", "-y"])
        .arg(&path)
        .output()
        .expect("ffmpeg must be installed");
    assert!(
        output.status.success(),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    let bytes = std::fs::read(&path).unwrap();
    let _ = std::fs::remove_file(&path);
    bytes
}

pub(super) async fn leftover_frame_files() -> usize {
    let mut found = 0;
    if let Ok(mut entries) = tokio::fs::read_dir("uploads/.processing").await {
        while let Ok(Some(entry)) = entries.next_entry().await {
            if entry.file_name().to_string_lossy().contains("-frame-") {
                found += 1;
            }
        }
    }
    found
}

async fn thumbnail_with_size_exists(width: u32, height: u32) -> bool {
    let Ok(mut entries) = tokio::fs::read_dir("uploads/media").await else {
        return false;
    };
    while let Ok(Some(entry)) = entries.next_entry().await {
        let path = entry.path();
        if path.to_string_lossy().ends_with("-thumbnail.jpg")
            && image::image_dimensions(FilePath::new(&path))
                .is_ok_and(|size| size == (width, height))
        {
            return true;
        }
    }
    false
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL and ffmpeg"]
async fn one_flagged_video_frame_blocks_the_video_and_frames_are_always_removed() {
    let (provider, request_count, captured) = scripted_provider(|attempt| {
        if attempt == 3 {
            (StatusCode::OK, openai_flagged())
        } else {
            (StatusCode::OK, openai_allowed())
        }
    })
    .await;
    let state = media_flow_state(&["video-author"], &provider.url).await;
    let guard = guard(&state, "video-author");

    let blocked = process_media_upload(
        validate_media_upload(
            &Arc::new(Semaphore::new(1)),
            "video/mp4",
            make_video(98, 62),
        )
        .await
        .unwrap(),
        Arc::new(Semaphore::new(1)),
        &guard,
    )
    .await;
    assert!(matches!(
        blocked,
        Err(ApiError::ModerationBlocked(Rejection {
            field: Some(ModeratedField::Media),
            ..
        }))
    ));
    assert_eq!(
        hits(&request_count),
        4,
        "thumbnail plus frames until the flagged one"
    );
    assert_eq!(leftover_frame_files().await, 0);
    assert!(
        !thumbnail_with_size_exists(98, 62).await,
        "blocked video must not be stored"
    );
    let cases = media_cases(&state.db, "video-author").await;
    assert_eq!(cases.len(), 1);
    assert_eq!(cases[0].2, "[film, plik nie jest zapisywany]");
    assert_eq!(cases[0].5, "media");
    for (_, body) in captured.lock().unwrap().iter() {
        assert_eq!(body["input"][0]["type"], "image_url");
    }

    let calls_before = hits(&request_count);
    let (clean, _, _) = scripted_provider(|_| (StatusCode::OK, openai_allowed())).await;
    let clean_state = media_flow_state(&["video-author"], &clean.url).await;
    let clean_guard = super::moderation_media::guard(&clean_state, "video-author");
    let stored = process_media_upload(
        validate_media_upload(
            &Arc::new(Semaphore::new(1)),
            "video/mp4",
            make_video(102, 58),
        )
        .await
        .unwrap(),
        Arc::new(Semaphore::new(1)),
        &clean_guard,
    )
    .await
    .expect("a video with only allowed frames must be stored");
    assert_eq!(stored.media_kind, "video");
    assert_eq!(hits(&request_count), calls_before);
    assert_eq!(leftover_frame_files().await, 0);
    remove_uploaded_file(Some(&stored.media_url)).await;
    remove_uploaded_file(Some(&stored.image_url)).await;
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL and ffmpeg"]
async fn video_checks_thumbnail_and_four_frames_and_fails_closed_when_provider_is_down() {
    let (down, down_hits, _) = scripted_provider(|_| {
        (
            StatusCode::SERVICE_UNAVAILABLE,
            serde_json::json!({"error": "test-only"}),
        )
    })
    .await;
    let state = media_flow_state(&["video-down"], &down.url).await;

    let result = process_media_upload(
        validate_media_upload(
            &Arc::new(Semaphore::new(1)),
            "video/mp4",
            make_video(106, 54),
        )
        .await
        .unwrap(),
        Arc::new(Semaphore::new(1)),
        &guard(&state, "video-down"),
    )
    .await;

    assert!(matches!(result, Err(ApiError::ModerationUnavailable)));
    assert_eq!(hits(&down_hits), 1);
    assert_eq!(leftover_frame_files().await, 0);
    assert!(!thumbnail_with_size_exists(106, 54).await);

    let (up, up_hits, _) = scripted_provider(|_| (StatusCode::OK, openai_allowed())).await;
    let ok_state = media_flow_state(&["video-up"], &up.url).await;
    let stored = process_media_upload(
        validate_media_upload(
            &Arc::new(Semaphore::new(1)),
            "video/mp4",
            make_video(110, 50),
        )
        .await
        .unwrap(),
        Arc::new(Semaphore::new(1)),
        &guard(&ok_state, "video-up"),
    )
    .await
    .unwrap();
    assert_eq!(hits(&up_hits), 5, "thumbnail plus four frames");
    assert_eq!(leftover_frame_files().await, 0);
    remove_uploaded_file(Some(&stored.media_url)).await;
    remove_uploaded_file(Some(&stored.image_url)).await;
}
