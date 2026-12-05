use super::*;
use axum::body::to_bytes;

async fn seed_report(db: &PgPool, id: &str, status: &str, created_at: &str) {
    sqlx::query(
        "INSERT INTO reports
            (id, reporter_user_id, target_type, target_id, reason, status, created_at)
         VALUES ($1, $2, 'spot', $3, $4, $5, $6::timestamptz)",
    )
    .bind(id)
    .bind(format!("reporter-{id}"))
    .bind(format!("target-{id}"))
    .bind(format!("reason-{id}"))
    .bind(status)
    .bind(created_at)
    .execute(db)
    .await
    .unwrap();
}

async fn response_json<T: DeserializeOwned>(response: Response) -> T {
    let bytes = to_bytes(response.into_body(), 64 * 1024).await.unwrap();
    serde_json::from_slice(&bytes).unwrap()
}

fn queue_query(limit: i64) -> AdminReportQuery {
    AdminReportQuery {
        status: None,
        limit: Some(limit),
        cursor_priority: None,
        cursor_after: None,
        cursor_id: None,
    }
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn admin_queue_requires_allowlisted_user_and_paginates_stably() {
    let db = setup_test_db().await;
    seed_report(&db, "a", "pending", "2026-07-01T00:00:00Z").await;
    seed_report(&db, "b", "reviewing", "2026-07-01T00:00:00Z").await;
    seed_report(&db, "c", "dismissed", "2026-06-30T00:00:00Z").await;
    let state = test_state(db);

    let denied = list_admin_reports(
        State(state.clone()),
        Extension(UserId("viewer".into())),
        Query(queue_query(10)),
    )
    .await;
    assert!(matches!(denied, Err(ApiError::Forbidden(_))));

    let first_response = list_admin_reports(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Query(queue_query(1)),
    )
    .await
    .unwrap();
    assert_eq!(first_response.headers()[header::CACHE_CONTROL], "no-store");
    let first: Vec<ModerationReportItem> = response_json(first_response).await;
    assert_eq!(first.len(), 1);
    assert_eq!(first[0].id, "a");

    let second_response = list_admin_reports(
        State(state),
        Extension(UserId("admin".into())),
        Query(AdminReportQuery {
            status: None,
            limit: Some(1),
            cursor_priority: Some(2),
            cursor_after: Some(first[0].created_at.to_rfc3339()),
            cursor_id: Some(first[0].id.clone()),
        }),
    )
    .await
    .unwrap();
    let second: Vec<ModerationReportItem> = response_json(second_response).await;
    assert_eq!(
        second
            .iter()
            .map(|report| report.id.as_str())
            .collect::<Vec<_>>(),
        ["b"]
    );
}

async fn set_reason(db: &PgPool, id: &str, reason: &str) {
    sqlx::query("UPDATE reports SET reason = $2 WHERE id = $1")
        .bind(id)
        .bind(reason)
        .execute(db)
        .await
        .unwrap();
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn urgent_reports_are_on_the_first_page_behind_a_full_old_backlog() {
    let db = setup_test_db().await;
    for index in 0..100 {
        let id = format!("old-{index:03}");
        seed_report(&db, &id, "pending", "2026-07-01T00:00:00Z").await;
        set_reason(&db, &id, "Spam").await;
    }
    seed_report(&db, "new-abuse", "pending", "2026-07-03T00:00:00Z").await;
    set_reason(&db, "new-abuse", "Treść obraźliwa lub nękanie").await;
    seed_report(&db, "new-child", "pending", "2026-07-03T00:00:00Z").await;
    set_reason(&db, "new-child", "Child safety or sexual exploitation").await;
    let state = test_state(db);

    let response = list_admin_reports(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Query(queue_query(100)),
    )
    .await
    .unwrap();
    let page: Vec<Value> = response_json(response).await;
    assert_eq!(page.len(), 100);
    assert_eq!(page[0]["id"], "new-child");
    assert_eq!(page[0]["priority"], 0);
    assert_eq!(page[1]["id"], "new-abuse");
    assert_eq!(page[1]["priority"], 1);
    assert_eq!(page[2]["id"], "old-000");

    let last = &page[99];
    let response = list_admin_reports(
        State(state),
        Extension(UserId("admin".into())),
        Query(AdminReportQuery {
            status: None,
            limit: Some(100),
            cursor_priority: Some(last["priority"].as_i64().unwrap() as i32),
            cursor_after: Some(last["createdAt"].as_str().unwrap().to_owned()),
            cursor_id: Some(last["id"].as_str().unwrap().to_owned()),
        }),
    )
    .await
    .unwrap();
    let rest: Vec<Value> = response_json(response).await;
    assert_eq!(rest.len(), 2, "the second page holds exactly the rest");
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn admin_report_transitions_are_atomic_bounded_and_terminal() {
    let db = setup_test_db().await;
    seed_report(&db, "report", "pending", "2026-07-01T00:00:00Z").await;
    let state = test_state(db);

    let denied = review_admin_report(
        State(state.clone()),
        Extension(UserId("viewer".into())),
        Path("report".into()),
        Json(ReviewReportInput {
            status: "reviewing".into(),
            note: None,
            action: None,
            notify_author: None,
            rule: None,
            legal_basis: None,
        }),
    )
    .await;
    assert!(matches!(denied, Err(ApiError::Forbidden(_))));

    let invalid = review_admin_report(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Path("report".into()),
        Json(ReviewReportInput {
            status: "actioned".into(),
            note: Some("operator action reference".into()),
            action: Some("hide_target".into()),
            notify_author: None,
            rule: Some("spam".into()),
            legal_basis: None,
        }),
    )
    .await;
    assert!(matches!(invalid, Err(ApiError::Conflict(_))));

    let reviewing = review_admin_report(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Path("report".into()),
        Json(ReviewReportInput {
            status: "reviewing".into(),
            note: None,
            action: None,
            notify_author: None,
            rule: None,
            legal_basis: None,
        }),
    )
    .await
    .unwrap();
    let reviewing: ModerationReportItem = response_json(reviewing).await;
    assert_eq!(reviewing.status, "reviewing");
    assert_eq!(reviewing.reviewer_id.as_deref(), Some("admin"));
    assert!(reviewing.reviewed_at.is_none());

    let missing_note = review_admin_report(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Path("report".into()),
        Json(ReviewReportInput {
            status: "pending".into(),
            note: None,
            action: None,
            notify_author: None,
            rule: None,
            legal_basis: None,
        }),
    )
    .await;
    assert!(matches!(missing_note, Err(ApiError::BadRequest(_))));

    let too_long = review_admin_report(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Path("report".into()),
        Json(ReviewReportInput {
            status: "dismissed".into(),
            note: Some("x".repeat(501)),
            action: None,
            notify_author: None,
            rule: None,
            legal_basis: None,
        }),
    )
    .await;
    assert!(matches!(too_long, Err(ApiError::BadRequest(_))));

    let dismissed = review_admin_report(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Path("report".into()),
        Json(ReviewReportInput {
            status: "dismissed".into(),
            note: Some("review completed; no operator action".into()),
            action: None,
            notify_author: None,
            rule: None,
            legal_basis: None,
        }),
    )
    .await
    .unwrap();
    let dismissed: ModerationReportItem = response_json(dismissed).await;
    assert_eq!(dismissed.status, "dismissed");
    assert!(dismissed.reviewed_at.is_some());

    let terminal = review_admin_report(
        State(state),
        Extension(UserId("admin".into())),
        Path("report".into()),
        Json(ReviewReportInput {
            status: "reviewing".into(),
            note: None,
            action: None,
            notify_author: None,
            rule: None,
            legal_basis: None,
        }),
    )
    .await;
    assert!(matches!(terminal, Err(ApiError::Conflict(_))));
}

fn review_input(status: &str, note: &str) -> Json<ReviewReportInput> {
    Json(ReviewReportInput {
        status: status.into(),
        note: Some(note.into()),
        action: None,
        notify_author: None,
        rule: None,
        legal_basis: None,
    })
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn returning_a_report_to_pending_clears_reviewed_at() {
    let db = setup_test_db().await;
    seed_report(&db, "back", "reviewing", "2026-07-01T00:00:00Z").await;
    let state = test_state(db);

    let response = review_admin_report(
        State(state),
        Extension(UserId("admin".into())),
        Path("back".into()),
        review_input("pending", "returned to the queue for a second look"),
    )
    .await
    .unwrap();
    let report: ModerationReportItem = response_json(response).await;
    assert_eq!(report.status, "pending");
    assert!(report.reviewed_at.is_none());
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_report_cannot_close_around_a_proposal_made_at_the_same_time() {
    let db = setup_test_db().await;
    register_authenticated_account(&db, "race-target")
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO reports
            (id, reporter_user_id, target_type, target_id, reason, status,
             reviewer_user_id, created_at, updated_at)
         VALUES ('race', 'reporter', 'user', 'race-target', 'policy report', 'reviewing',
                 'admin', NOW(), NOW())",
    )
    .execute(&db)
    .await
    .unwrap();
    let state = test_state(db);

    let mut proposal = state.db.begin().await.unwrap();
    sqlx::query("SELECT id FROM reports WHERE id = 'race' FOR UPDATE")
        .execute(&mut *proposal)
        .await
        .unwrap();
    insert_account_action(
        &mut proposal,
        "race-proposal",
        "propose_restriction",
        "ban",
        "race-target",
        AccountActionOrigin::Report("race"),
        "admin",
        "repeated targeted harassment",
        "evidence reviewed against policy section 4",
        None,
        Some(&test_ban_ground()),
    )
    .await
    .unwrap();
    sqlx::query(
        "UPDATE user_account_states SET pending_restriction_action_id = 'race-proposal'
         WHERE user_id = 'race-target'",
    )
    .execute(&mut *proposal)
    .await
    .unwrap();

    let review = tokio::spawn(review_admin_report(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Path("race".into()),
        review_input("dismissed", "closing while a proposal lands"),
    ));
    tokio::time::sleep(StdDuration::from_millis(300)).await;
    proposal.commit().await.unwrap();

    let result = review.await.unwrap();
    assert!(matches!(result, Err(ApiError::Conflict(_))));
    let status: String = sqlx::query_scalar("SELECT status FROM reports WHERE id = 'race'")
        .fetch_one(&state.db)
        .await
        .unwrap();
    assert_eq!(status, "reviewing");
}
