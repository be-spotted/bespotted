use super::*;
use crate::tests::moderation_fake::*;
use crate::tests::moderation_judge::{configure_judge, judge_reply};
use axum::body::to_bytes;

const HELPLINES: [&str; 3] = ["800 70 2222", "116 111", "112"];

fn openai_flag(category: &str) -> Value {
    serde_json::json!({"results": [{"flagged": true, "categories": {category: true}}]})
}

fn bielik_self_harm() -> Value {
    serde_json::json!([
        {"label": "hate", "score": -5.0},
        {"label": "vulgar", "score": -5.0},
        {"label": "sex", "score": -5.0},
        {"label": "crime", "score": -5.0},
        {"label": "self-harm", "score": 5.0}
    ])
}

async fn split_self_harm(mut state: AppState) -> (AppState, impl Sized) {
    let (openai, _) =
        static_provider(StatusCode::OK, openai_flag("harassment"), StdDuration::ZERO).await;
    let (bielik, _) = static_provider(StatusCode::OK, bielik_self_harm(), StdDuration::ZERO).await;
    state.openai_api_key = Some("test-only-key-never-sent-to-real-provider".into());
    state.openai_moderation_api_url = openai.url.clone();
    state.polish_guard_api_url = Some(bielik.url.clone());
    (state, (openai, bielik))
}

async fn post(state: &AppState, author: &str, text: &str) -> Result<(), ApiError> {
    check_user_text_content(
        state,
        ModerationAuditContext {
            actor_user_id: author,
            subject_type: "spot",
            subject_id: None,
        },
        text,
        Some(ModeratedField::Caption),
    )
    .await
}

async fn operator_alerts(db: &PgPool) -> i64 {
    sqlx::query_scalar(
        "SELECT COUNT(*) FROM notifications WHERE user_id = 'operator' AND kind = $1",
    )
    .bind(OPERATOR_HELD_KIND)
    .fetch_one(db)
    .await
    .unwrap()
}

#[tokio::test]
async fn a_block_with_a_self_harm_flag_shows_the_author_helplines() {
    let response =
        ApiError::ModerationSelfHarmBlocked(Some(ModeratedField::Caption)).into_response();
    assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
    let bytes = to_bytes(response.into_body(), 16 * 1024).await.unwrap();
    let payload: Value = serde_json::from_slice(&bytes).unwrap();
    assert_eq!(payload["code"], "moderation_blocked");
    assert_eq!(payload["field"], "caption");
    let message = payload["error"].as_str().unwrap();
    for number in HELPLINES {
        assert!(message.contains(number), "{message}");
    }
}

#[tokio::test]
async fn self_harm_split_across_providers_blocks_with_helplines() {
    let (state, _providers) = split_self_harm(provider_state()).await;
    assert!(matches!(
        moderate_text(&state, "harassment and self harm", None).await,
        Err(ApiError::ModerationSelfHarmBlocked(None))
    ));
}

#[tokio::test]
async fn a_provider_block_the_judge_reads_as_self_harm_shows_helplines() {
    let (judge, _) =
        static_provider(StatusCode::OK, judge_reply("self_harm"), StdDuration::ZERO).await;
    let (bielik, _) = static_provider(StatusCode::OK, bielik_safety(), StdDuration::ZERO).await;
    let mut state = provider_state();
    state.polish_guard_api_url = Some(bielik.url.clone());
    configure_judge(&mut state, &judge.url, 1_000);
    assert!(matches!(
        moderate_text(&state, "Nie chcę już żyć", None).await,
        Err(ApiError::ModerationSelfHarmBlocked(None))
    ));
}

#[tokio::test]
async fn a_safety_block_without_self_harm_stays_a_plain_block() {
    let (judge, _) =
        static_provider(StatusCode::OK, judge_reply("threat"), StdDuration::ZERO).await;
    let (bielik, _) = static_provider(StatusCode::OK, bielik_safety(), StdDuration::ZERO).await;
    let mut state = provider_state();
    state.polish_guard_api_url = Some(bielik.url.clone());
    configure_judge(&mut state, &judge.url, 1_000);
    assert!(matches!(
        moderate_text(&state, "safety", None).await,
        Err(ApiError::ModerationBlocked(Rejection { field: None, .. }))
    ));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_self_harm_block_alerts_an_operator_and_a_plain_block_does_not() {
    let db = setup_test_db().await;
    let mut state = test_state(db.clone());
    state.admin_user_ids = Arc::new(HashSet::from(["operator".to_string()]));

    let (bielik, _) = static_provider(StatusCode::OK, bielik_safety(), StdDuration::ZERO).await;
    let mut plain = state.clone();
    plain.polish_guard_api_url = Some(bielik.url.clone());
    assert!(matches!(
        post(&plain, "author", "niech się powiesi").await,
        Err(ApiError::ModerationBlocked(_))
    ));
    assert_eq!(operator_alerts(&db).await, 0);

    let (split, _providers) = split_self_harm(state).await;
    assert!(matches!(
        post(&split, "author", "harassment and self harm").await,
        Err(ApiError::ModerationSelfHarmBlocked(_))
    ));
    assert_eq!(operator_alerts(&db).await, 1);
    let sources: Vec<String> = sqlx::query_scalar(
        "SELECT source FROM moderation_cases WHERE actor_user_id = 'author' ORDER BY created_at",
    )
    .fetch_all(&db)
    .await
    .unwrap();
    assert_eq!(sources, ["automatic_block", "automatic_block"]);
}
