use super::*;
use base64::{Engine as _, engine::general_purpose::URL_SAFE_NO_PAD};
use ring::signature::{ECDSA_P256_SHA256_FIXED, EcdsaKeyPair, UnparsedPublicKey};

pub(super) fn test_vapid_private_key() -> String {
    let rng = ring::rand::SystemRandom::new();
    let pkcs8 =
        EcdsaKeyPair::generate_pkcs8(&ring::signature::ECDSA_P256_SHA256_FIXED_SIGNING, &rng)
            .unwrap();
    URL_SAFE_NO_PAD.encode(pkcs8.as_ref())
}
const EXPO_TOKEN: &str = "ExponentPushToken[abcDEF123_-]";

fn registration(platform: &str, token: &str) -> PushRegistrationInput {
    PushRegistrationInput {
        platform: platform.into(),
        token: Some(token.into()),
        endpoint: None,
        keys: None,
        locale: None,
    }
}

#[test]
fn expo_push_token_format_is_strict() {
    assert!(is_expo_push_token(EXPO_TOKEN));
    assert!(is_expo_push_token("ExpoPushToken[xyz]"));
    for token in [
        "",
        "ExponentPushToken[]",
        "ExponentPushToken[abc",
        "ExponentPushToken[a b]",
        "fcm-raw-token",
        "ExponentPushToken[abc]extra",
    ] {
        assert!(!is_expo_push_token(token), "{token} should be rejected");
    }
}

#[test]
fn web_push_endpoints_are_limited_to_known_push_services() {
    let allowed = |url: &str| web_push_host_allowed(&reqwest::Url::parse(url).unwrap(), false);
    assert!(allowed("https://fcm.googleapis.com/fcm/send/abc"));
    assert!(allowed(
        "https://updates.push.services.mozilla.com/wpush/v2/abc"
    ));
    assert!(allowed("https://web.push.apple.com/QH4"));
    assert!(allowed("https://wns2-db5p.notify.windows.com/w/?token=abc"));
    for url in [
        "http://fcm.googleapis.com/fcm/send/abc",
        "https://fcm.googleapis.com:8443/fcm/send/abc",
        "https://fcm.googleapis.com.attacker.example/x",
        "https://user:pass@fcm.googleapis.com/x",
        "https://127.0.0.1/x",
        "https://localhost/x",
        "https://pushapple.com/x",
    ] {
        assert!(!allowed(url), "{url} should be rejected");
    }
}

#[test]
fn vapid_key_signs_a_verifiable_es256_token() {
    let key =
        VapidKey::from_base64url(&test_vapid_private_key(), "mailto:ops@bespotted.app").unwrap();
    let public = URL_SAFE_NO_PAD.decode(&key.public_key).unwrap();
    assert_eq!(public.len(), 65);
    assert_eq!(public[0], 4);

    let endpoint = reqwest::Url::parse("https://fcm.googleapis.com/fcm/send/abc").unwrap();
    let header = key.authorization(&endpoint).unwrap();
    let (token, k) = header
        .strip_prefix("vapid t=")
        .and_then(|rest| rest.split_once(", k="))
        .unwrap();
    assert_eq!(k, key.public_key);
    let (signing_input, signature) = token.rsplit_once('.').unwrap();
    let claims = signing_input.split('.').nth(1).unwrap();
    let claims: Value = serde_json::from_slice(&URL_SAFE_NO_PAD.decode(claims).unwrap()).unwrap();
    assert_eq!(claims["aud"], "https://fcm.googleapis.com");
    assert_eq!(claims["sub"], "mailto:ops@bespotted.app");
    assert!(claims["exp"].as_i64().unwrap() > Utc::now().timestamp());

    UnparsedPublicKey::new(&ECDSA_P256_SHA256_FIXED, &public)
        .verify(
            signing_input.as_bytes(),
            &URL_SAFE_NO_PAD.decode(signature).unwrap(),
        )
        .unwrap();
}

#[test]
fn vapid_config_rejects_bad_subject_or_key() {
    assert!(VapidKey::from_base64url(&test_vapid_private_key(), "ops@bespotted.app").is_err());
    assert!(VapidKey::from_base64url("not-a-key", "mailto:ops@bespotted.app").is_err());
}

#[test]
fn delivery_outcomes_map_provider_errors() {
    assert_eq!(
        expo_ticket_outcome(&serde_json::json!({"status": "ok", "id": "t1"})),
        DeliveryOutcome::Sent {
            ticket_id: Some("t1".into())
        }
    );
    assert_eq!(
        expo_ticket_outcome(&serde_json::json!({
            "status": "error", "details": {"error": "DeviceNotRegistered"}
        })),
        DeliveryOutcome::InvalidSubscription
    );
    assert_eq!(
        expo_ticket_outcome(&serde_json::json!({
            "status": "error", "details": {"error": "MessageRateExceeded"}
        })),
        DeliveryOutcome::Retry
    );
    assert_eq!(
        expo_ticket_outcome(&serde_json::json!({"status": "error"})),
        DeliveryOutcome::Drop
    );
    assert_eq!(
        web_push_status_outcome(StatusCode::CREATED),
        DeliveryOutcome::Sent { ticket_id: None }
    );
    assert_eq!(
        web_push_status_outcome(StatusCode::GONE),
        DeliveryOutcome::InvalidSubscription
    );
    assert_eq!(
        web_push_status_outcome(StatusCode::NOT_FOUND),
        DeliveryOutcome::InvalidSubscription
    );
    assert_eq!(
        web_push_status_outcome(StatusCode::SERVICE_UNAVAILABLE),
        DeliveryOutcome::Retry
    );
    assert_eq!(
        web_push_status_outcome(StatusCode::BAD_REQUEST),
        DeliveryOutcome::Drop
    );
}

#[tokio::test]
async fn web_registration_requires_vapid_and_valid_keys() {
    let db = PgPoolOptions::new()
        .connect_lazy("postgres://bespotted:test@127.0.0.1:1/test")
        .unwrap();
    let mut state = test_state(db);
    let web = |endpoint: &str, p256dh: &str| PushRegistrationInput {
        platform: "web".into(),
        token: None,
        endpoint: Some(endpoint.into()),
        keys: Some(WebPushKeysInput {
            p256dh: p256dh.into(),
            auth: URL_SAFE_NO_PAD.encode([5u8; 16]),
        }),
        locale: Some("en-US".into()),
    };
    let p256dh =
        "BLn9b-VR0ca83knDNZ32dCHGyjJp-1riX9ZTN40MqV8K_LpQmLqxC_DoHvqvFXO_nGdAB4W9dogZb_sM-uV4JbY";
    assert!(matches!(
        validate_push_registration(&state, web("https://fcm.googleapis.com/x", p256dh)),
        Err(ApiError::FeatureDisabled(_))
    ));

    let mut config = test_push_config("http://127.0.0.1:1");
    config.vapid = Some(
        VapidKey::from_base64url(&test_vapid_private_key(), "mailto:ops@bespotted.app").unwrap(),
    );
    state.push = Arc::new(PushService::new(config).unwrap());
    let valid =
        validate_push_registration(&state, web("https://fcm.googleapis.com/x", p256dh)).unwrap();
    assert_eq!(valid.platform, "web");
    assert_eq!(valid.locale, "en");
    assert!(validate_push_registration(&state, web("https://evil.example/x", p256dh)).is_err());
    assert!(
        validate_push_registration(&state, web("https://fcm.googleapis.com/x", "AAAA")).is_err()
    );
    assert!(validate_push_registration(&state, registration("windows", EXPO_TOKEN)).is_err());
    assert!(validate_push_registration(&state, registration("android", "bad")).is_err());
}

async fn subscription_owner(db: &PgPool, token: &str) -> Option<String> {
    sqlx::query_scalar("SELECT user_id FROM push_subscriptions WHERE token = $1")
        .bind(token)
        .fetch_optional(db)
        .await
        .unwrap()
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn registration_upserts_moves_and_caps_device_tokens() {
    let db = setup_test_db().await;
    let state = test_state(db.clone());
    let register = |user: &str, token: &str| {
        register_push_subscription(
            State(state.clone()),
            Extension(UserId(user.into())),
            Json(registration("android", token)),
        )
    };

    assert_eq!(
        register("alice", EXPO_TOKEN).await.unwrap(),
        StatusCode::NO_CONTENT
    );
    assert_eq!(
        register("alice", EXPO_TOKEN).await.unwrap(),
        StatusCode::NO_CONTENT
    );
    let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM push_subscriptions")
        .fetch_one(&db)
        .await
        .unwrap();
    assert_eq!(count, 1);

    register("bob", EXPO_TOKEN).await.unwrap();
    assert_eq!(
        subscription_owner(&db, EXPO_TOKEN).await.as_deref(),
        Some("bob")
    );

    for index in 0..12 {
        register("carol", &format!("ExponentPushToken[carol{index}]"))
            .await
            .unwrap();
    }
    let carol: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM push_subscriptions WHERE user_id = 'carol'")
            .fetch_one(&db)
            .await
            .unwrap();
    assert_eq!(carol, 10);
    assert!(
        subscription_owner(&db, "ExponentPushToken[carol11]")
            .await
            .is_some()
    );

    unregister_push_subscription(
        State(state.clone()),
        Json(PushUnregisterInput {
            token: Some(EXPO_TOKEN.into()),
            endpoint: None,
        }),
    )
    .await
    .unwrap();
    assert_eq!(subscription_owner(&db, EXPO_TOKEN).await, None);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn account_deletion_removes_push_subscriptions() {
    let db = setup_test_db().await;
    let state = test_state(db.clone());
    register_push_subscription(
        State(state.clone()),
        Extension(UserId("leaver".into())),
        Json(registration("ios", EXPO_TOKEN)),
    )
    .await
    .unwrap();

    let _ = delete_current_user_data(State(state.clone()), Extension(UserId("leaver".into())))
        .await
        .unwrap();

    assert_eq!(subscription_owner(&db, EXPO_TOKEN).await, None);
}

// RFC 8291 Appendix A, in order: auth secret, receiver public, sender public,
// ECDH result, salt, expected content encryption key, expected nonce.
const RFC8291_APPENDIX_A: [&str; 7] = [
    "BTBZMqHH6r4Tts7J_aSIgg",
    "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
    "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
    "kyrL1jIIOHEzg3sM2ZWRHDRB62YACZhhSlknJ672kSs",
    "DGv6ra1nlYgDCS1FRnbzlw",
    "oIhVW04MRdy2XN9CiKLxTg",
    "4h_95klXJ5E_qnoN",
];

#[test]
fn web_push_key_derivation_matches_rfc8291_appendix_a() {
    let [
        auth,
        receiver,
        sender,
        shared,
        salt,
        expected_key,
        expected_nonce,
    ] = RFC8291_APPENDIX_A.map(|value| URL_SAFE_NO_PAD.decode(value).unwrap());
    let keys = derive_content_keys(&shared, &auth, &receiver, &sender, &salt);
    assert_eq!(keys.key.as_slice(), expected_key.as_slice());
    assert_eq!(keys.nonce.as_slice(), expected_nonce.as_slice());
    assert!(web_push_public_key_is_valid(&receiver));
    assert!(!web_push_public_key_is_valid(&receiver[1..]));
}
