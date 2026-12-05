use super::*;
use crate::tests::moderation_fake::static_provider;
use axum::body::to_bytes;

fn bielik_self_harm() -> Value {
    serde_json::json!([
        {"label": "hate", "score": -5.0},
        {"label": "vulgar", "score": -5.0},
        {"label": "sex", "score": -5.0},
        {"label": "crime", "score": -5.0},
        {"label": "self-harm", "score": 5.0}
    ])
}

async fn crisis_state(db: PgPool) -> (AppState, impl Sized) {
    let (bielik, _) = static_provider(StatusCode::OK, bielik_self_harm(), StdDuration::ZERO).await;
    let mut state = test_state(db);
    state.polish_guard_api_url = Some(bielik.url.clone());
    state.admin_user_ids = Arc::new(HashSet::from(["operator".to_string()]));
    (state, bielik)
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

async fn queue(state: &AppState) -> Value {
    let response = list_moderation_cases(
        State(state.clone()),
        Extension(UserId("operator".into())),
        Query(ModerationCaseQuery {
            status: None,
            limit: Some(10),
        }),
    )
    .await
    .unwrap();
    let bytes = to_bytes(response.into_body(), 128 * 1024).await.unwrap();
    serde_json::from_slice(&bytes).unwrap()
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_crisis_that_cannot_be_recorded_is_not_published_unseen() {
    let db = setup_test_db().await;
    let (state, _bielik) = crisis_state(db.clone()).await;
    sqlx::query("ALTER TABLE moderation_cases RENAME TO moderation_cases_gone")
        .execute(&db)
        .await
        .unwrap();
    assert!(matches!(
        post(&state, "author", "Nie daję już rady").await,
        Err(ApiError::ModerationUnavailable)
    ));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn every_crisis_alerts_even_while_an_earlier_alert_is_unread() {
    let db = setup_test_db().await;
    let (state, _bielik) = crisis_state(db.clone()).await;
    post(&state, "first", "Nie daję już rady").await.unwrap();
    post(&state, "second", "Mam dość wszystkiego")
        .await
        .unwrap();
    let unread: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM notifications
         WHERE user_id = 'operator' AND kind = $1 AND read_at IS NULL",
    )
    .bind(OPERATOR_HELD_KIND)
    .fetch_one(&db)
    .await
    .unwrap();
    assert_eq!(unread, 2);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_crisis_comes_first_and_closing_it_tells_the_author_nothing() {
    let db = setup_test_db().await;
    let (state, _bielik) = crisis_state(db.clone()).await;
    sqlx::query(
        "INSERT INTO moderation_cases
            (id, actor_user_id, subject_type, content, content_hash, source, created_at)
         VALUES ('held', 'writer', 'spot', 'Tekst', md5('held') || md5('held'),
                 'held_for_review', NOW() - INTERVAL '1 hour')",
    )
    .execute(&db)
    .await
    .unwrap();
    post(&state, "author", "Nie daję już rady").await.unwrap();
    let cases = queue(&state).await;
    assert_eq!(cases[0]["source"], "self_harm_alert");
    let id = cases[0]["id"].as_str().unwrap().to_owned();
    for status in ["reviewing", "approved"] {
        review_moderation_case(
            State(state.clone()),
            Extension(UserId("operator".into())),
            Path(id.clone()),
            Json(ReviewModerationCaseInput {
                status: status.into(),
                note: Some("Rozmowa z autorem".into()),
            }),
        )
        .await
        .unwrap();
    }
    let author_notices: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM notifications WHERE user_id = 'author'")
            .fetch_one(&db)
            .await
            .unwrap();
    assert_eq!(author_notices, 0);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn the_same_crisis_sent_again_alerts_once() {
    let db = setup_test_db().await;
    let (state, _bielik) = crisis_state(db.clone()).await;
    for _ in 0..3 {
        post(&state, "author", "Nie daję już rady").await.unwrap();
    }
    let alerts: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM notifications WHERE user_id = 'operator' AND kind = $1",
    )
    .bind(OPERATOR_HELD_KIND)
    .fetch_one(&db)
    .await
    .unwrap();
    assert_eq!(alerts, 1);
}
