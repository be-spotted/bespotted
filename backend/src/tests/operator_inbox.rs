use super::*;
use crate::tests::moderation_fake::{bielik_safety, hits, static_provider};
use axum::body::to_bytes;

async fn response_value(response: Response) -> Value {
    let bytes = to_bytes(response.into_body(), 128 * 1024).await.unwrap();
    serde_json::from_slice(&bytes).unwrap()
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn blocked_text_reaches_operator_queue_and_approved_text_can_be_retried() {
    let db = setup_isolated_test_db().await;
    run_database_migrations(&db).await.unwrap();
    let (provider, provider_hits) =
        static_provider(StatusCode::OK, bielik_safety(), StdDuration::from_millis(0)).await;
    let mut state = test_state(db);
    state.polish_guard_api_url = Some(provider.url.clone());
    let context = || ModerationAuditContext {
        actor_user_id: "blocked-author",
        subject_type: "spot",
        subject_id: None,
    };

    let blocked = check_user_text_content(
        &state,
        context(),
        "Treść do ręcznej decyzji",
        Some(ModeratedField::Caption),
    )
    .await;
    assert!(matches!(blocked, Err(ApiError::ModerationBlocked(_))));

    let queue = list_moderation_cases(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Query(ModerationCaseQuery {
            status: None,
            limit: Some(10),
        }),
    )
    .await
    .unwrap();
    assert_eq!(queue.headers()[header::CACHE_CONTROL], "no-store");
    let queue = response_value(queue).await;
    let case_id = queue[0]["id"].as_str().unwrap().to_owned();
    assert_eq!(queue[0]["content"], "Treść do ręcznej decyzji");
    assert_eq!(queue[0]["source"], "automatic_block");

    review_moderation_case(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Path(case_id.clone()),
        Json(ReviewModerationCaseInput {
            status: "reviewing".into(),
            note: None,
        }),
    )
    .await
    .unwrap();
    review_moderation_case(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Path(case_id),
        Json(ReviewModerationCaseInput {
            status: "approved".into(),
            note: Some("Fałszywy alarm modelu".into()),
        }),
    )
    .await
    .unwrap();

    check_user_text_content(
        &state,
        context(),
        "Treść do ręcznej decyzji",
        Some(ModeratedField::Caption),
    )
    .await
    .expect("approved identical content should bypass the provider for seven days");
    assert_eq!(hits(&provider_hits), 1);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn feedback_is_private_to_the_admin_queue_and_has_terminal_review() {
    let db = setup_isolated_test_db().await;
    run_database_migrations(&db).await.unwrap();
    let state = test_state(db);
    let _created = create_feedback(
        State(state.clone()),
        Extension(UserId("feedback-author".into())),
        Json(NewFeedbackInput {
            category: "bug".into(),
            message: "Pierwsza linia\nDruga linia".into(),
            app_version: Some("1.0.0".into()),
        }),
    )
    .await
    .unwrap();

    let denied = list_feedback(
        State(state.clone()),
        Extension(UserId("viewer".into())),
        Query(FeedbackQuery {
            status: None,
            limit: None,
        }),
    )
    .await;
    assert!(matches!(denied, Err(ApiError::Forbidden(_))));

    let queue = list_feedback(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Query(FeedbackQuery {
            status: None,
            limit: Some(10),
        }),
    )
    .await
    .unwrap();
    let queue = response_value(queue).await;
    let feedback_id = queue[0]["id"].as_str().unwrap().to_owned();
    assert_eq!(queue[0]["message"], "Pierwsza linia\nDruga linia");

    for (status, note) in [
        ("reviewing", None),
        ("resolved", Some("Naprawione w bieżącej wersji".into())),
    ] {
        review_feedback(
            State(state.clone()),
            Extension(UserId("admin".into())),
            Path(feedback_id.clone()),
            Json(ReviewFeedbackInput {
                status: status.into(),
                note,
            }),
        )
        .await
        .unwrap();
    }
    let status: String = sqlx::query_scalar("SELECT status FROM feedback_items WHERE id = $1")
        .bind(feedback_id)
        .fetch_one(&state.db)
        .await
        .unwrap();
    assert_eq!(status, "resolved");
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn feedback_is_limited_to_five_messages_per_user_and_hour() {
    let db = setup_isolated_test_db().await;
    run_database_migrations(&db).await.unwrap();
    let state = test_state(db);
    let user = "feedback-rate-limit-author";

    for index in 0..FEEDBACK_RATE_LIMIT_PER_HOUR {
        let _response = create_feedback(
            State(state.clone()),
            Extension(UserId(user.into())),
            Json(NewFeedbackInput {
                category: "idea".into(),
                message: format!("Pomysł numer {index}"),
                app_version: Some("1.0.0".into()),
            }),
        )
        .await
        .expect("the first five feedback messages should be accepted");
    }

    let limited = create_feedback(
        State(state),
        Extension(UserId(user.into())),
        Json(NewFeedbackInput {
            category: "bug".into(),
            message: "Szósta wiadomość w tej samej godzinie".into(),
            app_version: Some("1.0.0".into()),
        }),
    )
    .await;
    assert!(matches!(limited, Err(ApiError::TooManyRequests(_))));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn an_outage_backlog_cannot_push_a_real_block_off_the_case_queue() {
    let db = setup_test_db().await;
    for (id, source, created_at) in [
        ("outage", "moderation_unavailable", "2026-07-01T00:00:00Z"),
        ("block", "automatic_block", "2026-07-02T00:00:00Z"),
    ] {
        sqlx::query(
            "INSERT INTO moderation_cases
                (id, actor_user_id, subject_type, content, content_hash, source, created_at)
             VALUES ($1, 'writer', 'spot', 'Tekst', md5($1) || md5($1), $2, $3::timestamptz)",
        )
        .bind(id)
        .bind(source)
        .bind(created_at)
        .execute(&db)
        .await
        .unwrap();
    }
    let response = list_moderation_cases(
        State(test_state(db)),
        Extension(UserId("admin".into())),
        Query(ModerationCaseQuery {
            status: None,
            limit: Some(1),
        }),
    )
    .await
    .unwrap();
    assert_eq!(response_value(response).await[0]["id"], "block");
}
