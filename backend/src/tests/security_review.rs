use super::*;
use crate::ip_rate_limit::AccountRateLimiter;

#[test]
fn each_account_has_its_own_request_budget() {
    let limiter = AccountRateLimiter::new(2, 60, 10);
    let now = Instant::now();
    assert!(limiter.check_key("a".into(), now).is_ok());
    assert!(limiter.check_key("a".into(), now).is_ok());
    assert!(limiter.check_key("a".into(), now).is_err());
    assert!(limiter.check_key("b".into(), now).is_ok());
}

#[test]
fn nobody_can_wear_the_anonymous_author_name() {
    assert!(validate_profile_handle("anonimowy").is_err());
    assert!(validate_profile_handle("@Anonymous").is_err());
    assert!(validate_profile_display_name("Anonimowy wpis").is_err());
    assert!(validate_profile_display_name("  anonimowy WPIS ").is_err());
    assert!(validate_profile_display_name("Anonimowy\u{a0} wpis").is_err());
    assert!(validate_profile_display_name("Anonim\u{43e}wy wpis").is_err());
    assert!(validate_profile_display_name("Anonimowa Ania").is_ok());
}

async fn held_alerts(state: &AppState) -> i64 {
    sqlx::query_scalar("SELECT COUNT(*) FROM notifications WHERE kind = $1")
        .bind(OPERATOR_HELD_KIND)
        .fetch_one(&state.db)
        .await
        .unwrap()
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn one_author_varying_a_held_text_cannot_flood_the_operator() {
    let mut state = test_state(setup_test_db().await);
    state.admin_user_ids = Arc::new(HashSet::from(["operator".to_string()]));
    for attempt in 0..6 {
        let held = check_user_text_content(
            &state,
            ModerationAuditContext {
                actor_user_id: "spammer",
                subject_type: "spot",
                subject_id: None,
            },
            &format!("Tylko nie mów rodzicom że piszemy, to nasza tajemnica {attempt}"),
            Some(ModeratedField::Caption),
        )
        .await;
        assert!(matches!(held, Err(ApiError::ModerationHeld(_))), "{held:?}");
    }
    let cases: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM moderation_cases")
        .fetch_one(&state.db)
        .await
        .unwrap();
    assert_eq!(cases, 6);
    assert_eq!(held_alerts(&state).await, 3);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_provider_outage_opens_no_case() {
    let mut state = test_state(setup_test_db().await);
    state.polish_guard_api_url = Some("http://127.0.0.1:9/predict".into());
    let result = check_user_text_content(
        &state,
        ModerationAuditContext {
            actor_user_id: "author",
            subject_type: "spot",
            subject_id: None,
        },
        "Kawa pod biblioteką o 10",
        Some(ModeratedField::Caption),
    )
    .await;
    assert!(
        matches!(result, Err(ApiError::ModerationUnavailable)),
        "{result:?}"
    );
    let cases: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM moderation_cases")
        .fetch_one(&state.db)
        .await
        .unwrap();
    assert_eq!(cases, 0);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn alert_cases_of_a_post_that_was_never_stored_are_removed() {
    let state = test_state(setup_test_db().await);
    let opened: DateTime<Utc> = "2026-11-09T10:00:00Z".parse().unwrap();
    for (id, source, target, updated_at) in [
        ("orphan", "model_alert", None, opened),
        (
            "joined",
            "model_alert",
            None,
            opened + ChronoDuration::seconds(1),
        ),
        ("linked", "model_alert", Some("spot-1"), opened),
        ("person", "self_harm_alert", None, opened),
    ] {
        sqlx::query(
            "INSERT INTO moderation_cases
                (id, actor_user_id, subject_type, content, content_hash, source, target_id, updated_at)
             VALUES ($1, 'author', 'spot', 'Tekst', md5($1) || md5($1), $2, $3, $4)",
        )
        .bind(id)
        .bind(source)
        .bind(target)
        .bind(updated_at)
        .execute(&state.db)
        .await
        .unwrap();
    }
    let mut alerts = PendingAlertCases::new(&state.db);
    for id in ["orphan", "joined", "linked", "person"] {
        alerts.add(Some(AlertCase {
            id: id.into(),
            opened_at: Some(opened),
        }));
    }
    drop(alerts);
    let mut remaining = Vec::new();
    for _ in 0..50 {
        remaining = sqlx::query_scalar::<_, String>("SELECT id FROM moderation_cases ORDER BY id")
            .fetch_all(&state.db)
            .await
            .unwrap();
        if remaining.len() == 3 {
            break;
        }
        tokio::time::sleep(StdDuration::from_millis(20)).await;
    }
    assert_eq!(remaining, ["joined", "linked", "person"]);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn the_same_caption_with_other_spacing_is_still_a_duplicate() {
    let state = test_state(setup_test_db().await);
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, author_id, author_name, created_at)
         VALUES ('first', 52, 21, $1, '', FALSE, 'seller', 'Sprzedawca', NOW())",
    )
    .bind("Kup\u{a0}  teraz\ttanio")
    .execute(&state.db)
    .await
    .unwrap();
    assert!(matches!(
        ensure_spot_human_pace(&state.db, "seller", "kup teraz tanio").await,
        Err(ApiError::BadRequest(_))
    ));
}
