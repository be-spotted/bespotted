use super::*;
use axum::body::to_bytes;

async fn response_payload(error: ApiError) -> (Response<Body>, Value) {
    let response = error.into_response();
    let (parts, body) = response.into_parts();
    let bytes = to_bytes(body, 16 * 1024).await.unwrap();
    let payload = serde_json::from_slice(&bytes).unwrap();
    (Response::from_parts(parts, Body::empty()), payload)
}

#[tokio::test]
async fn moderation_errors_have_stable_status_codes_and_machine_fields() {
    let (blocked, payload) = response_payload(ApiError::ModerationBlocked(Rejection {
        field: Some(ModeratedField::Caption),
        rule: Some(THREATS_RULE),
    }))
    .await;
    assert_eq!(blocked.status(), StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(payload["code"], "moderation_blocked");
    assert_eq!(payload["reason"], "content_rejected");
    assert_eq!(payload["rule"], "threats_harassment");
    assert_eq!(payload["field"], "caption");
    assert_eq!(payload["retryable"], false);
    assert!(payload["error"].is_string());

    let (_, payload) = response_payload(ApiError::ModerationBlocked(Rejection {
        field: Some(ModeratedField::Media),
        rule: None,
    }))
    .await;
    assert!(payload.get("rule").is_none(), "{payload}");

    let (_, payload) = response_payload(ApiError::ModerationSelfHarmBlocked(None)).await;
    assert_eq!(payload["reason"], "content_rejected_self_harm");
    assert_eq!(payload["rule"], "self_harm_encouragement");

    let (_, payload) = response_payload(ApiError::ModerationHeld(None)).await;
    assert_eq!(payload["reason"], "held_for_review");
    assert!(payload.get("rule").is_none(), "a hold is no decision yet");
    let (_, payload) = response_payload(ApiError::ModerationCrisisHeld(None)).await;
    assert_eq!(payload["reason"], "crisis_held");

    let (unavailable, payload) = response_payload(ApiError::ModerationUnavailable).await;
    assert_eq!(unavailable.status(), StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(unavailable.headers()[header::RETRY_AFTER], "5");
    assert_eq!(payload["code"], "moderation_unavailable");
    assert_eq!(payload["retryable"], true);
}

#[tokio::test]
async fn validation_and_rate_limit_keep_backward_compatible_error_text() {
    let (validation, payload) = response_payload(ApiError::BadRequest("Błędne pole".into())).await;
    assert_eq!(validation.status(), StatusCode::BAD_REQUEST);
    assert_eq!(payload["error"], "Błędne pole");
    assert_eq!(payload["code"], "validation_error");

    let (limited, payload) = response_payload(ApiError::TooManyRequests("Zwolnij".into())).await;
    assert_eq!(limited.status(), StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(payload["error"], "Zwolnij");
    assert_eq!(payload["code"], "rate_limited");
    assert_eq!(payload["retryable"], true);
}

#[tokio::test]
async fn known_errors_carry_a_stable_reason_and_the_rest_none() {
    let (_, payload) = response_payload(rate_limit_exceeded_error()).await;
    assert_eq!(payload["reason"], "too_many_actions");
    assert_eq!(payload["code"], "rate_limited");
    let (_, payload) =
        response_payload(ApiError::Conflict("Ten tag jest już zajęty.".into())).await;
    assert_eq!(payload["reason"], "handle_taken");
    assert_eq!(payload["error"], "Ten tag jest już zajęty.");
    let (_, payload) = response_payload(ApiError::BadRequest("Błędne pole".into())).await;
    assert!(payload.get("reason").is_none(), "{payload}");
}

#[test]
fn every_reason_fragment_is_in_a_message_the_backend_sends() {
    let mut sources = String::new();
    let mut directories = vec![std::path::PathBuf::from(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/src"
    ))];
    while let Some(directory) = directories.pop() {
        for entry in std::fs::read_dir(&directory).unwrap() {
            let path = entry.unwrap().path();
            if path.ends_with("tests") || path.ends_with("error_reason.rs") {
                continue;
            }
            if path.is_dir() {
                directories.push(path);
            } else if path.extension().is_some_and(|extension| extension == "rs") {
                sources.push_str(&std::fs::read_to_string(&path).unwrap());
            }
        }
    }
    for (fragment, reason) in crate::error_reason::ERROR_REASONS {
        assert!(
            sources.contains(fragment),
            "{reason}: no message contains {fragment:?}; update error_reason.rs"
        );
    }
}

#[test]
fn rejection_rules_are_terms_rules() {
    for rule in [THREATS_RULE, SELF_HARM_RULE, FRAUD_RULE] {
        assert!(MODERATION_RULES.contains(&rule), "{rule}");
    }
}
