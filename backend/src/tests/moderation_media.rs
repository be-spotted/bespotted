use super::*;
use crate::tests::duplicate_submit::count;
use crate::tests::moderation_fake::*;
use image::{DynamicImage, ImageFormat, RgbImage};
use std::io::Cursor;
use tracing_subscriber::fmt::MakeWriter;

pub(super) async fn media_state(endpoint: &str) -> AppState {
    let mut state = provider_state();
    state.image_moderation = Some(ImageModeration::new("test-only-image-key".into()));
    state.openai_moderation_api_url = endpoint.to_owned();
    state.moderation_provider_timeout = StdDuration::from_secs(5);
    state.moderation_provider_cooldown = StdDuration::from_secs(30);
    state.db = setup_test_db().await;
    state
}

pub(super) fn unique_png() -> Vec<u8> {
    let seed = Uuid::new_v4().into_bytes();
    let image = RgbImage::from_fn(16, 16, |x, y| {
        let byte = seed[((x + y) % 16) as usize];
        image::Rgb([byte, seed[(x % 16) as usize], seed[(y % 16) as usize]])
    });
    let mut output = Cursor::new(Vec::new());
    DynamicImage::ImageRgb8(image)
        .write_to(&mut output, ImageFormat::Png)
        .unwrap();
    output.into_inner()
}

pub(super) fn unique_image() -> ValidatedImageUpload {
    validate_image_upload("image/png", unique_png()).unwrap()
}

pub(super) fn guard<'a>(state: &'a AppState, user: &'a str) -> MediaGuard<'a> {
    MediaGuard::new(
        state,
        ModerationAuditContext {
            actor_user_id: user,
            subject_type: "spot",
            subject_id: None,
        },
    )
}

#[derive(Clone, Default)]
struct LogBuffer(Arc<std::sync::Mutex<Vec<u8>>>);

impl std::io::Write for LogBuffer {
    fn write(&mut self, buf: &[u8]) -> std::io::Result<usize> {
        self.0.lock().unwrap().extend_from_slice(buf);
        Ok(buf.len())
    }

    fn flush(&mut self) -> std::io::Result<()> {
        Ok(())
    }
}

impl<'a> MakeWriter<'a> for LogBuffer {
    type Writer = LogBuffer;

    fn make_writer(&'a self) -> Self::Writer {
        self.clone()
    }
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn allowed_image_sends_only_the_image_and_is_cached_by_hash() {
    let (provider, request_count, captured) =
        scripted_provider(|_| (StatusCode::OK, openai_allowed())).await;
    let state = media_state(&provider.url).await;
    let image = unique_image();

    guard(&state, "user-1").check_image(&image).await.unwrap();
    guard(&state, "user-2").check_image(&image).await.unwrap();

    assert_eq!(hits(&request_count), 1, "second check must use the cache");
    let requests = captured.lock().unwrap();
    let (authorization, body) = &requests[0];
    assert_eq!(authorization, "Bearer test-only-image-key");
    assert_eq!(body.as_object().unwrap().len(), 2);
    assert_eq!(body["model"], "omni-moderation-latest");
    let input = body["input"].as_array().unwrap();
    assert_eq!(input.len(), 1);
    assert_eq!(input[0]["type"], "image_url");
    assert!(
        input[0]["image_url"]["url"]
            .as_str()
            .unwrap()
            .starts_with("data:image/jpeg;base64,")
    );
    assert!(!body.to_string().contains("user-1"));
    let cache = state.moderation_cache.try_read().unwrap();
    assert!(cache.keys().all(|key| key.starts_with("openai_image:")));
    assert_eq!(cache.len(), 1);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn flagged_image_is_blocked_as_media_and_never_logged() {
    let (provider, request_count, captured) =
        scripted_provider(|_| (StatusCode::OK, openai_flagged())).await;
    let state = media_state(&provider.url).await;
    let image = unique_image();
    let logs = LogBuffer::default();
    let subscriber = tracing_subscriber::fmt()
        .with_writer(logs.clone())
        .with_ansi(false)
        .with_max_level(tracing::Level::TRACE)
        .finish();
    let _default = tracing::subscriber::set_default(subscriber);

    let result = guard(&state, "user-1").check_image(&image).await;

    assert!(matches!(
        result,
        Err(ApiError::ModerationBlocked(Rejection {
            field: Some(ModeratedField::Media),
            ..
        }))
    ));
    assert_eq!(hits(&request_count), 1);
    let sent = captured.lock().unwrap()[0].1.to_string();
    let encoded = sent
        .split("base64,")
        .nth(1)
        .and_then(|rest| rest.split('"').next())
        .unwrap()
        .to_owned();
    let output = String::from_utf8(logs.0.lock().unwrap().clone()).unwrap();
    assert!(!output.contains(&encoded[..64]));
    assert!(!output.contains(&media_content_hash(image.bytes())));
    assert!(!output.contains("test-only-image-key"));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn provider_outage_fails_closed_without_touching_the_text_path() {
    for status in [
        StatusCode::SERVICE_UNAVAILABLE,
        StatusCode::TOO_MANY_REQUESTS,
    ] {
        let (image_provider, image_hits, _) =
            scripted_provider(move |_| (status, serde_json::json!({"error": "test-only"}))).await;
        let (text_provider, text_hits, _) =
            scripted_provider(|_| (StatusCode::OK, bielik_allowed())).await;
        let mut state = media_state(&image_provider.url).await;
        state.polish_guard_api_url = Some(text_provider.url.clone());
        let image = unique_image();

        for _ in 0..2 {
            let result = guard(&state, "user-1").check_image(&image).await;
            assert!(matches!(result, Err(ApiError::ModerationUnavailable)));
        }
        assert_eq!(hits(&image_hits), 1, "cooldown must skip the second call");
        assert!(
            state
                .moderation_cooldowns
                .is_active(ModerationProvider::OpenAiImage)
                .await
        );
        assert!(
            !state
                .moderation_cooldowns
                .is_active(ModerationProvider::Bielik)
                .await
        );

        check_text_content(&state, "zwykły tekst", Some(ModeratedField::Caption))
            .await
            .expect("text-only posting must keep working while media moderation is down");
        assert_eq!(hits(&text_hits), 1);
        assert!(
            state
                .moderation_metrics
                .render()
                .contains("provider=\"openai_image\"")
        );
    }
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn empty_provider_result_fails_closed() {
    let (provider, _, _) =
        scripted_provider(|_| (StatusCode::OK, serde_json::json!({"results": []}))).await;
    let state = media_state(&provider.url).await;

    let result = guard(&state, "user-1").check_image(&unique_image()).await;

    assert!(matches!(result, Err(ApiError::ModerationUnavailable)));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn disabled_mode_makes_zero_outbound_calls() {
    let (provider, request_count, _) =
        scripted_provider(|_| (StatusCode::OK, openai_flagged())).await;
    let mut state = media_state(&provider.url).await;
    state.image_moderation = None;
    let image = unique_image();
    let guard = guard(&state, "user-1");

    assert!(!guard.enabled());
    assert!(guard.content_hash(image.bytes()).is_none());
    guard.check_image(&image).await.unwrap();

    assert_eq!(hits(&request_count), 0);
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM rate_limit_events").await,
        0
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn image_key_leaves_text_moderation_local_only() {
    let (image_provider, image_hits, _) =
        scripted_provider(|_| (StatusCode::OK, openai_flagged())).await;
    let (text_provider, _, _) = scripted_provider(|_| (StatusCode::OK, bielik_allowed())).await;
    let mut state = media_state(&image_provider.url).await;
    state.polish_guard_api_url = Some(text_provider.url.clone());
    assert!(state.openai_api_key.is_none());

    check_text_content(&state, "zwykły tekst", Some(ModeratedField::Caption))
        .await
        .unwrap();

    assert_eq!(hits(&image_hits), 0, "text must never reach the image key");
    let metrics = state.moderation_metrics.render();
    assert!(metrics.contains("mode=\"local_only\""));
    assert!(!metrics.contains("mode=\"ensemble\""));
    assert!(!metrics.contains("provider=\"openai\""));

    let (blocking_text, _, _) = scripted_provider(|_| (StatusCode::OK, bielik_safety())).await;
    state.polish_guard_api_url = Some(blocking_text.url.clone());
    assert!(matches!(
        check_text_content(&state, "inny tekst", Some(ModeratedField::Caption)).await,
        Err(ApiError::ModerationBlocked(Rejection {
            field: Some(ModeratedField::Caption),
            ..
        }))
    ));
}

#[test]
fn image_moderation_flag_accepts_only_exact_booleans() {
    assert!(!crate::moderation_media::parse_image_moderation_enabled(None).unwrap());
    assert!(!crate::moderation_media::parse_image_moderation_enabled(Some("false")).unwrap());
    assert!(crate::moderation_media::parse_image_moderation_enabled(Some("true")).unwrap());
    for invalid in ["", "TRUE", "1", "yes", "on", "True "] {
        assert!(
            crate::moderation_media::parse_image_moderation_enabled(Some(invalid)).is_err(),
            "{invalid:?} must be rejected"
        );
    }
}
