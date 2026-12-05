use super::*;

#[test]
fn legal_input_accepts_only_server_versions_and_age() {
    assert!(
        validate_requested_legal_terms(
            Some(CURRENT_LEGAL_VERSION),
            Some(CURRENT_PRIVACY_VERSION),
            Some(CURRENT_MINIMUM_AGE),
        )
        .is_ok()
    );
    assert!(validate_requested_legal_terms(None, None, None).is_err());
    assert!(validate_requested_legal_terms(Some("terms-old"), None, None).is_err());
    assert!(validate_requested_legal_terms(None, Some("privacy-old"), None).is_err());
    assert!(validate_requested_legal_terms(None, None, Some(18)).is_err());
    assert_eq!(
        normalize_legal_locale(Some("pl-PL".into())).unwrap(),
        Some("pl-PL".into())
    );
    assert!(normalize_legal_locale(Some("x".repeat(36))).is_err());
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn legal_guard_rejects_missing_and_stale_acceptance() {
    let db = setup_test_db().await;
    let missing = require_current_legal_acceptance(&db, "legal-user").await;
    assert!(matches!(missing, Err(ApiError::Forbidden(_))));

    sqlx::query(
        "INSERT INTO legal_acceptances
            (user_id, accepted_at, legal_version, privacy_version, age_confirmed, minimum_age, locale, updated_at)
         VALUES ('legal-user', NOW(), 'terms-old', 'privacy-old', TRUE, 16, 'pl', NOW())",
    )
    .execute(&db)
    .await
    .unwrap();
    let stale = require_current_legal_acceptance(&db, "legal-user").await;
    assert!(matches!(stale, Err(ApiError::Forbidden(_))));

    seed_current_legal_acceptance(&db, "legal-user").await;
    require_current_legal_acceptance(&db, "legal-user")
        .await
        .expect("Current acceptance should pass");
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn privacy_version_bump_forces_reacceptance_and_keeps_analytics_choice() {
    assert_ne!(CURRENT_PRIVACY_VERSION, "privacy-2026-07-20-beta-4");
    let db = setup_test_db().await;
    let state = test_state(db.clone());
    let user = || Extension(UserId("u-bump".to_string()));
    sqlx::query(
        "INSERT INTO legal_acceptances
            (user_id, accepted_at, legal_version, privacy_version, age_confirmed, minimum_age, locale, analytics_consent, updated_at)
         VALUES ('u-bump', NOW(), $1, 'privacy-2026-07-20-beta-4', TRUE, 16, 'pl', TRUE, NOW())",
    )
    .bind(CURRENT_LEGAL_VERSION)
    .execute(&db)
    .await
    .unwrap();

    let stale = require_current_legal_acceptance(&db, "u-bump").await;
    assert!(matches!(stale, Err(ApiError::Forbidden(_))));
    let status = get_legal_acceptance(State(state.clone()), user())
        .await
        .expect("Stale acceptance should load");
    assert_eq!(status.0["accepted"].as_bool(), Some(false));
    assert_eq!(status.0["analyticsConsent"].as_bool(), Some(true));

    let accepted = accept_legal(
        State(state.clone()),
        user(),
        Json(LegalAcceptanceInput {
            legal_version: Some(CURRENT_LEGAL_VERSION.to_string()),
            privacy_version: Some(CURRENT_PRIVACY_VERSION.to_string()),
            age_confirmed: true,
            minimum_age: Some(CURRENT_MINIMUM_AGE),
            locale: Some("pl".to_string()),
            analytics_consent: None,
        }),
    )
    .await
    .expect("Re-acceptance should be saved");
    assert_eq!(accepted.0["analyticsConsent"].as_bool(), Some(true));

    require_current_legal_acceptance(&db, "u-bump")
        .await
        .expect("Re-acceptance should pass the guard");
    let status = get_legal_acceptance(State(state), user())
        .await
        .expect("Acceptance should load");
    assert_eq!(status.0["accepted"].as_bool(), Some(true));
    assert_eq!(status.0["analyticsConsent"].as_bool(), Some(true));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn legal_acceptance_and_analytics_consent_follow_the_account() {
    let db = setup_test_db().await;
    let state = test_state(db);
    let user = || Extension(UserId("u-consent".to_string()));

    let missing = get_legal_acceptance(State(state.clone()), user())
        .await
        .expect("Missing acceptance should load");
    assert_eq!(missing.0["accepted"].as_bool(), Some(false));
    assert!(missing.0["analyticsConsent"].is_null());

    let before_acceptance = set_analytics_consent(
        State(state.clone()),
        user(),
        Json(AnalyticsConsentInput { granted: true }),
    )
    .await
    .expect("Consent without acceptance should not fail");
    assert_eq!(before_acceptance.0["saved"].as_bool(), Some(false));

    let accepted = accept_legal(
        State(state.clone()),
        user(),
        Json(LegalAcceptanceInput {
            legal_version: Some(CURRENT_LEGAL_VERSION.to_string()),
            privacy_version: Some(CURRENT_PRIVACY_VERSION.to_string()),
            age_confirmed: true,
            minimum_age: Some(CURRENT_MINIMUM_AGE),
            locale: Some("pl".to_string()),
            analytics_consent: Some(true),
        }),
    )
    .await
    .expect("Legal acceptance should be saved");
    assert_eq!(accepted.0["analyticsConsent"].as_bool(), Some(true));

    let reaccepted = accept_legal(
        State(state.clone()),
        user(),
        Json(LegalAcceptanceInput {
            legal_version: Some(CURRENT_LEGAL_VERSION.to_string()),
            privacy_version: Some(CURRENT_PRIVACY_VERSION.to_string()),
            age_confirmed: true,
            minimum_age: Some(CURRENT_MINIMUM_AGE),
            locale: None,
            analytics_consent: None,
        }),
    )
    .await
    .expect("Repeated acceptance should be saved");
    assert_eq!(reaccepted.0["analyticsConsent"].as_bool(), Some(true));

    let denied = set_analytics_consent(
        State(state.clone()),
        user(),
        Json(AnalyticsConsentInput { granted: false }),
    )
    .await
    .expect("Consent should be updated");
    assert_eq!(denied.0["saved"].as_bool(), Some(true));

    let loaded = get_legal_acceptance(State(state.clone()), user())
        .await
        .expect("Acceptance should load");
    assert_eq!(loaded.0["accepted"].as_bool(), Some(true));
    assert_eq!(
        loaded.0["privacyVersion"].as_str(),
        Some(CURRENT_PRIVACY_VERSION)
    );
    assert_eq!(loaded.0["analyticsConsent"].as_bool(), Some(false));

    sqlx::query("UPDATE legal_acceptances SET privacy_version = 'old' WHERE user_id = $1")
        .bind("u-consent")
        .execute(&state.db)
        .await
        .expect("Could not age the acceptance");
    let stale = get_legal_acceptance(State(state), user())
        .await
        .expect("Stale acceptance should load");
    assert_eq!(stale.0["accepted"].as_bool(), Some(false));
    assert_eq!(stale.0["analyticsConsent"].as_bool(), Some(false));
}

#[test]
fn backend_texts_use_the_public_contact_address() {
    assert!(restricted_write_message().ends_with(&format!("napisz na {CONTACT_EMAIL}.")));
    let old_address = ["old-contact", "example.com"].join("@");
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR"));
    let mut pending = vec![root.join("src"), root.join("migrations")];
    while let Some(path) = pending.pop() {
        if path.is_dir() {
            pending.extend(
                std::fs::read_dir(&path)
                    .unwrap()
                    .map(|entry| entry.unwrap().path()),
            );
        } else if let Ok(text) = std::fs::read_to_string(&path) {
            assert!(
                !text.contains(&old_address),
                "{} names the old private address",
                path.display()
            );
        }
    }
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn like_save_and_follow_need_the_current_rules() {
    let db = setup_test_db().await;
    let state = test_state(db.clone());
    sqlx::query(
        "INSERT INTO spots (id, latitude, longitude, caption, topics, is_meetup, meetup_at, image_url, author_id, author_name, author_avatar, created_at)
         VALUES ('rules-spot', 52.0, 21.0, 'Kawa', '', FALSE, NULL, NULL, 'rules-author', 'Author', NULL, NOW())",
    )
    .execute(&db)
    .await
    .unwrap();
    let user = || Extension(UserId("rules-reader".to_string()));

    let like = toggle_like(State(state.clone()), user(), Path("rules-spot".into())).await;
    assert!(matches!(like, Err(ApiError::Forbidden(_))));
    let save = toggle_save(State(state.clone()), user(), Path("rules-spot".into())).await;
    assert!(matches!(save, Err(ApiError::Forbidden(_))));
    let follow = follow_user(State(state.clone()), user(), Path("rules-author".into())).await;
    assert!(matches!(follow, Err(ApiError::Forbidden(_))));

    seed_current_legal_acceptance(&db, "rules-reader").await;
    let liked = toggle_like(State(state.clone()), user(), Path("rules-spot".into()))
        .await
        .expect("A like works once the rules are accepted");
    assert_eq!(liked.0["liked"].as_bool(), Some(true));
}
