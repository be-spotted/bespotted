use super::*;
use crate::moderation_lab::{dry_run_image, image_view, lab_state};
use crate::routes::admin_moderation_lab::moderation_lab_router;
use crate::tests::duplicate_submit::{count, spot_fields, spot_state, submit_spot};
use crate::tests::moderation_fake::{openai_allowed, openai_flagged, static_provider};
use crate::tests::moderation_media::unique_png;
use axum::body::to_bytes;
use tower::ServiceExt;

const BOUNDARY: &str = "lab-image-boundary";

fn scores(sexual: f64, violence: f64) -> Value {
    serde_json::json!({"results": [{
        "flagged": false,
        "categories": {"sexual": false, "violence": false, "self-harm": false},
        "category_scores": {"sexual": sexual, "violence": violence, "self-harm": 0.001},
        "category_applied_input_types": {"sexual": ["image"], "violence": ["image"], "self-harm": ["image"]},
    }]})
}

fn with_image_filter(state: &mut AppState, url: &str) {
    state.image_moderation = Some(ImageModeration::new("test-only-image-key".into()));
    state.openai_moderation_api_url = url.to_owned();
    state.moderation_provider_timeout = StdDuration::from_secs(5);
    state.moderation_provider_cooldown = StdDuration::from_secs(30);
}

/// The answer a real post would get, as the dry run names it.
fn decision_of(result: &Result<(StatusCode, Json<Spot>), ApiError>) -> &'static str {
    match result {
        Ok(_) => "published",
        Err(ApiError::ModerationBlocked(_)) => "blocked",
        Err(ApiError::ModerationUnavailable) => "unavailable",
        Err(ApiError::BadRequest(_)) => "invalid",
        Err(_) => "other",
    }
}

async fn dry(state: &AppState, content_type: &str, bytes: Vec<u8>) -> Value {
    let lab = lab_state(state);
    let trace = dry_run_image(&lab, content_type.to_owned(), bytes)
        .await
        .unwrap();
    image_view(&lab, trace, 0).await
}

/// Each provider answer and a broken file, through the lab and through a real
/// post with the same picture: the same decision and the same answer.
#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn the_image_dry_run_decides_like_a_real_upload() {
    let cases: [(&str, StatusCode, Value, bool); 6] = [
        ("allowed", StatusCode::OK, openai_allowed(), true),
        ("flagged", StatusCode::OK, openai_flagged(), true),
        (
            "over a score limit",
            StatusCode::OK,
            scores(0.38, 0.01),
            true,
        ),
        ("under every limit", StatusCode::OK, scores(0.2, 0.5), true),
        (
            "outage",
            StatusCode::INTERNAL_SERVER_ERROR,
            Value::Null,
            true,
        ),
        ("broken file", StatusCode::OK, openai_allowed(), false),
    ];
    for (name, status, body, valid) in cases {
        let (provider, _) = static_provider(status, body, StdDuration::ZERO).await;
        let mut state = spot_state(&["author"]).await;
        with_image_filter(&mut state, &provider.url);
        let picture = if valid {
            unique_png()
        } else {
            b"\x89PNG not really".to_vec()
        };
        let view = dry(&state, "image/png", picture.clone()).await;
        let real = submit_spot(
            &state,
            "author",
            &spot_fields(name, "52.2297"),
            Some(&picture),
        )
        .await;
        assert_eq!(view["decision"], decision_of(&real), "{name}: {view}");
        if let Err(error) = real {
            let expected = error.into_response();
            let status = expected.status().as_u16();
            let body: Value =
                serde_json::from_slice(&to_bytes(expected.into_body(), 64 * 1024).await.unwrap())
                    .unwrap();
            assert_eq!(view["authorAnswer"]["status"], status, "{name}");
            assert_eq!(
                view["authorAnswer"]["body"]["error"], body["error"],
                "{name}"
            );
            assert_eq!(
                view["authorAnswer"]["body"]["field"], body["field"],
                "{name}"
            );
        }
    }
}

#[tokio::test]
async fn the_dry_run_names_every_score_and_what_decided() {
    let (provider, _) =
        static_provider(StatusCode::OK, scores(0.38, 0.01), StdDuration::ZERO).await;
    let mut state = crate::tests::moderation_fake::provider_state();
    with_image_filter(&mut state, &provider.url);
    let view = dry(&state, "image/png", unique_png()).await;
    assert_eq!(view["decision"], "blocked");
    assert_eq!(view["providerOutcome"], "flagged");
    assert_eq!(view["decidedBy"]["kind"], "score_limit");
    assert_eq!(view["decidedBy"]["category"], "sexual");
    assert_eq!(view["decidedBy"]["limit"], 0.25);
    let categories = view["categories"].as_array().unwrap();
    assert_eq!(categories[0]["name"], "sexual");
    assert_eq!(categories[0]["overLimit"], true);
    assert_eq!(categories[0]["appliesToImage"], true);
    assert_eq!(view["image"]["width"], 16);
    assert_eq!(view["image"]["mime"], "image/jpeg");
    assert!(
        !state.moderation_metrics.render().contains("openai_image"),
        "lab checks stay out of metrics"
    );
}

fn multipart_request(png: &[u8]) -> Request<Body> {
    let mut body = format!(
        "--{BOUNDARY}\r\nContent-Disposition: form-data; name=\"media\"; filename=\"a.png\"\r\nContent-Type: image/png\r\n\r\n"
    )
    .into_bytes();
    body.extend_from_slice(png);
    body.extend_from_slice(format!("\r\n--{BOUNDARY}--\r\n").as_bytes());
    Request::builder()
        .method("POST")
        .uri("/api/admin/moderation/lab/image-check")
        .header(
            header::CONTENT_TYPE,
            format!("multipart/form-data; boundary={BOUNDARY}"),
        )
        .body(Body::from(body))
        .unwrap()
}

async fn post_image(state: &AppState, actor: &str, png: &[u8]) -> StatusCode {
    moderation_lab_router()
        .layer(Extension(UserId(actor.into())))
        .with_state(state.clone())
        .oneshot(multipart_request(png))
        .await
        .unwrap()
        .status()
}

async fn holds_bytes(directory: &str, expected: &[u8]) -> bool {
    let Ok(mut entries) = tokio::fs::read_dir(directory).await else {
        return false;
    };
    while let Ok(Some(entry)) = entries.next_entry().await {
        if tokio::fs::read(entry.path())
            .await
            .is_ok_and(|bytes| bytes == expected)
        {
            return true;
        }
    }
    false
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn image_checks_are_operator_only_rate_limited_and_store_nothing() {
    let (provider, hits) =
        static_provider(StatusCode::OK, openai_flagged(), StdDuration::ZERO).await;
    let mut state = spot_state(&["viewer"]).await;
    with_image_filter(&mut state, &provider.url);
    let png = unique_png();
    assert_eq!(
        post_image(&state, "viewer", &png).await,
        StatusCode::FORBIDDEN
    );
    assert_eq!(crate::tests::moderation_fake::hits(&hits), 0);
    for _ in 0..crate::moderation_lab::IMAGE_CHECKS_PER_MINUTE {
        assert_eq!(post_image(&state, "admin", &png).await, StatusCode::OK);
    }
    assert_eq!(
        post_image(&state, "admin", &png).await,
        StatusCode::TOO_MANY_REQUESTS
    );
    assert_eq!(
        crate::tests::moderation_fake::hits(&hits),
        crate::moderation_lab::IMAGE_CHECKS_PER_MINUTE
    );
    for table in ["moderation_cases", "rate_limit_events", "spots"] {
        assert_eq!(
            count(&state.db, &format!("SELECT COUNT(*) FROM {table}")).await,
            0,
            "{table}"
        );
    }
    let stored = validate_image_upload("image/png", png.clone())
        .unwrap()
        .bytes()
        .to_vec();
    for directory in ["uploads", "uploads/media", "uploads/.processing"] {
        assert!(!holds_bytes(directory, &stored).await, "{directory}");
    }
}

#[tokio::test]
async fn one_image_check_at_a_time_and_only_while_real_checks_leave_room() {
    let (provider, _) = static_provider(
        StatusCode::OK,
        openai_allowed(),
        StdDuration::from_millis(300),
    )
    .await;
    let mut state = crate::tests::moderation_fake::provider_state();
    with_image_filter(&mut state, &provider.url);
    let image = state.image_moderation.clone().unwrap();
    let real_check = image.semaphore.clone().acquire_owned().await.unwrap();
    let first_state = state.clone();
    let first = tokio::spawn(async move {
        let started = Instant::now();
        let view = dry(&first_state, "image/png", unique_png()).await;
        (view, started.elapsed())
    });
    tokio::time::sleep(StdDuration::from_millis(50)).await;
    let lab = lab_state(&state);
    let second = dry_run_image(&lab, "image/png".into(), unique_png()).await;
    assert!(
        matches!(second, Err(ApiError::TooManyRequests(_))),
        "one at a time"
    );
    tokio::time::sleep(StdDuration::from_millis(200)).await;
    drop(real_check);
    let (view, took) = first.await.unwrap();
    assert_eq!(view["decision"], "published");
    assert!(
        took >= StdDuration::from_millis(500),
        "waited for the real check: {took:?}"
    );
}
