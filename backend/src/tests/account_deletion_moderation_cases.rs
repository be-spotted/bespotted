use super::*;
use axum::body::to_bytes;

async fn seed_case(db: &PgPool, id: &str, source: &str, status: &str) {
    sqlx::query(
        "INSERT INTO moderation_cases
            (id, actor_user_id, subject_type, subject_id, field, content, content_hash,
             source, status, reviewer_note, reviewed_at, target_id, created_at, updated_at)
         VALUES ($1, 'leaver', 'spot', 'leaver-spot', 'caption', 'Jan Testowy, tel. 600',
                 repeat(md5($1), 2), $2, $3, 'note about Jan',
                 CASE WHEN $3 IN ('approved', 'confirmed') THEN NOW() END,
                 'leaver-spot', NOW(), NOW())",
    )
    .bind(id)
    .bind(source)
    .bind(status)
    .execute(db)
    .await
    .unwrap();
}

async fn open_queue(state: &AppState) -> Vec<Value> {
    let response = list_moderation_cases(
        State(state.clone()),
        Extension(UserId("operator".into())),
        Query(ModerationCaseQuery {
            status: None,
            limit: Some(20),
        }),
    )
    .await
    .unwrap();
    let bytes = to_bytes(response.into_body(), 128 * 1024).await.unwrap();
    serde_json::from_slice(&bytes).unwrap()
}

async fn review(state: &AppState, id: &str, status: &str) {
    review_moderation_case(
        State(state.clone()),
        Extension(UserId("operator".into())),
        Path(id.into()),
        Json(ReviewModerationCaseInput {
            status: status.into(),
            note: Some("closed after deletion".into()),
        }),
    )
    .await
    .unwrap();
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn deleting_an_account_keeps_open_alerted_cases_without_the_person() {
    let db = setup_test_db().await;
    seed_case(&db, "held-open", "held_for_review", "pending").await;
    seed_case(&db, "crisis-open", "crisis_held", "reviewing").await;
    seed_case(&db, "harm-open", "self_harm_alert", "pending").await;
    seed_case(&db, "held-closed", "held_for_review", "approved").await;
    seed_case(&db, "alert-open", "model_alert", "pending").await;
    seed_case(&db, "block-open", "automatic_block", "pending").await;
    let mut state = test_state(db.clone());
    state.admin_user_ids = Arc::new(HashSet::from(["operator".to_string()]));

    let deleted =
        delete_current_user_data(State(state.clone()), Extension(UserId("leaver".into())))
            .await
            .expect("deletion must succeed");
    assert_eq!(deleted.0["dataDeleted"].as_bool(), Some(true));

    let kept: Vec<(String, String)> =
        sqlx::query_as("SELECT id, actor_user_id FROM moderation_cases ORDER BY id")
            .fetch_all(&db)
            .await
            .unwrap();
    assert_eq!(
        kept,
        [
            (
                "crisis-open".to_string(),
                "deleted-account:crisis-open".to_string()
            ),
            (
                "harm-open".to_string(),
                "deleted-account:harm-open".to_string()
            ),
            (
                "held-open".to_string(),
                "deleted-account:held-open".to_string()
            ),
        ]
    );
    let mentions_person: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM moderation_cases
         WHERE content LIKE '%Jan%' OR reviewer_note IS NOT NULL
            OR subject_id IS NOT NULL OR target_id IS NOT NULL
            OR content_hash = repeat(md5(id), 2)",
    )
    .fetch_one(&db)
    .await
    .unwrap();
    assert_eq!(mentions_person, 0);

    let queue = open_queue(&state).await;
    let ids: Vec<&str> = queue
        .iter()
        .filter_map(|case| case["id"].as_str())
        .collect();
    assert_eq!(ids, ["crisis-open", "harm-open", "held-open"]);
    for case in &queue {
        assert_eq!(case["targetExists"], false, "{case}");
    }

    review(&state, "held-open", "reviewing").await;
    review(&state, "held-open", "approved").await;
    review(&state, "crisis-open", "confirmed").await;
    review(&state, "harm-open", "reviewing").await;
    review(&state, "harm-open", "confirmed").await;
    assert!(open_queue(&state).await.is_empty());
    let orphan_notices: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM notifications WHERE user_id LIKE 'deleted-account:%'",
    )
    .fetch_one(&db)
    .await
    .unwrap();
    assert_eq!(
        orphan_notices, 0,
        "a deleted author gets no approval notice"
    );
}
