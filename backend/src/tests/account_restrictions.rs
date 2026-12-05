use super::*;

async fn seed_known_account(db: &PgPool, user_id: &str) {
    register_authenticated_account(db, user_id).await.unwrap();
    seed_user_profile(db, user_id, &format!("User {user_id}")).await;
}

async fn seed_user_report(db: &PgPool, report_id: &str, target: &str, reviewer: &str) {
    sqlx::query(
        "INSERT INTO reports
            (id, reporter_user_id, target_type, target_id, reason, status,
             reviewer_user_id, created_at, updated_at)
         VALUES ($1, $2, 'user', $3, 'policy report', 'reviewing', $4, NOW(), NOW())",
    )
    .bind(report_id)
    .bind(format!("reporter-{report_id}"))
    .bind(target)
    .bind(reviewer)
    .execute(db)
    .await
    .unwrap();
}

async fn propose(state: &AppState, report_id: &str) -> AccountModerationActionItem {
    propose_restriction(
        &state.db,
        report_id,
        "admin",
        "repeated targeted harassment",
        "evidence reviewed against policy section 4",
        &test_ban_ground(),
    )
    .await
    .unwrap()
}

async fn put_cache_entry(state: &AppState, key: &str) {
    state.response_cache.write().await.insert(
        key.into(),
        CachedJsonPayload {
            bytes: b"[]".to_vec(),
            expires_at: Instant::now() + StdDuration::from_secs(60),
        },
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn account_restriction_requires_distinct_second_reviewer_and_restores_with_audit() {
    let db = setup_test_db().await;
    seed_known_account(&db, "target").await;
    seed_user_report(&db, "user-report", "target", "admin").await;
    let state = test_state(db);
    let proposal = propose(&state, "user-report").await;

    let first_reviewer = resolve_restriction_proposal(
        &state.db,
        &proposal.id,
        "admin",
        "attempted self approval",
        true,
    )
    .await;
    assert!(matches!(first_reviewer, Err(ApiError::Conflict(_))));
    let target_approval = resolve_restriction_proposal(
        &state.db,
        &proposal.id,
        "target",
        "target attempted approval",
        true,
    )
    .await;
    assert!(matches!(target_approval, Err(ApiError::Conflict(_))));

    put_cache_entry(&state, "before-activation").await;
    let response = approve_account_restriction(
        State(state.clone()),
        Extension(UserId("admin2".into())),
        Path(proposal.id.clone()),
        Json(ResolveAccountRestrictionInput {
            note: "independent review confirmed the policy match".into(),
        }),
    )
    .await
    .unwrap();
    assert_eq!(response.headers()[header::CACHE_CONTROL], "no-store");
    assert!(state.response_cache.read().await.is_empty());

    let active = get_restriction_state(&state.db, "target").await.unwrap();
    assert_eq!(active.status, "restricted");
    assert_eq!(active.actions.len(), 2);
    assert_eq!(active.actions[0].actor_user_id, "admin");
    assert_eq!(active.actions[1].actor_user_id, "admin2");
    assert_eq!(active.actions[1].related_action_id, Some(proposal.id));
    let report: (String, Option<String>) =
        sqlx::query_as("SELECT status, reviewer_user_id FROM reports WHERE id = 'user-report'")
            .fetch_one(&state.db)
            .await
            .unwrap();
    assert_eq!(report, ("actioned".into(), Some("admin2".into())));

    for original_reviewer in ["admin", "admin2"] {
        let denied_restore = restore_restriction(
            &state.db,
            "target",
            original_reviewer,
            "appeal review",
            "original reviewer attempted rollback",
            true,
        )
        .await;
        assert!(matches!(denied_restore, Err(ApiError::Conflict(_))));
    }
    put_cache_entry(&state, "before-restore").await;
    restore_account_restriction(
        State(state.clone()),
        Extension(UserId("admin3".into())),
        Path("target".into()),
        Json(RestoreAccountRestrictionInput {
            reason: "appeal upheld".into(),
            note: "independent appeal review found the restriction disproportionate".into(),
        }),
    )
    .await
    .unwrap();
    assert!(state.response_cache.read().await.is_empty());
    let restored = get_restriction_state(&state.db, "target").await.unwrap();
    assert_eq!(restored.status, "unrestricted");
    assert_eq!(restored.actions.len(), 3);
    assert_eq!(restored.actions[2].action_type, "restore_account");
    assert_eq!(restored.actions[2].actor_user_id, "admin3");
    assert_eq!(
        sqlx::query_scalar::<_, String>("SELECT status FROM reports WHERE id = 'user-report'")
            .fetch_one(&state.db)
            .await
            .unwrap(),
        "actioned"
    );
    assert!(
        sqlx::query("UPDATE account_moderation_actions SET note = 'rewritten'")
            .execute(&state.db)
            .await
            .is_err()
    );
    assert!(
        sqlx::query("DELETE FROM account_moderation_actions")
            .execute(&state.db)
            .await
            .is_err()
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn concurrent_approvals_activate_exactly_once() {
    let db = setup_test_db().await;
    seed_known_account(&db, "race-target").await;
    seed_user_report(&db, "race-user-report", "race-target", "admin").await;
    let state = test_state(db);
    let proposal = propose(&state, "race-user-report").await;

    let (first, second) = tokio::join!(
        resolve_restriction_proposal(
            &state.db,
            &proposal.id,
            "admin2",
            "independent approval one",
            true,
        ),
        resolve_restriction_proposal(
            &state.db,
            &proposal.id,
            "admin3",
            "independent approval two",
            true,
        )
    );
    assert_ne!(first.is_ok(), second.is_ok());
    let counts: (i64, i64, bool) = sqlx::query_as(
        "SELECT
            (SELECT COUNT(*) FROM account_moderation_actions
             WHERE action_type = 'activate_restriction' AND related_action_id = $1),
            (SELECT COUNT(*) FROM account_moderation_actions WHERE target_user_id = 'race-target'),
            bespotted_account_is_restricted('race-target')",
    )
    .bind(&proposal.id)
    .fetch_one(&state.db)
    .await
    .unwrap();
    assert_eq!(counts, (1, 2, true));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn pending_proposal_must_be_cancelled_before_report_transition() {
    let db = setup_test_db().await;
    seed_known_account(&db, "cancel-target").await;
    seed_user_report(&db, "cancel-report", "cancel-target", "admin").await;
    let state = test_state(db);
    let proposal = propose(&state, "cancel-report").await;

    let blocked = review_admin_report(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Path("cancel-report".into()),
        Json(ReviewReportInput {
            status: "dismissed".into(),
            note: Some("cannot close around an active proposal".into()),
            action: None,
            notify_author: None,
            rule: None,
            legal_basis: None,
        }),
    )
    .await;
    assert!(matches!(blocked, Err(ApiError::Conflict(_))));

    cancel_account_restriction(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Path(proposal.id),
        Json(ResolveAccountRestrictionInput {
            note: "proposal withdrawn after evidence correction".into(),
        }),
    )
    .await
    .unwrap();
    assert_eq!(
        get_restriction_state(&state.db, "cancel-target")
            .await
            .unwrap()
            .status,
        "unrestricted"
    );
    review_admin_report(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Path("cancel-report".into()),
        Json(ReviewReportInput {
            status: "dismissed".into(),
            note: Some("corrected evidence does not meet policy".into()),
            action: None,
            notify_author: None,
            rule: None,
            legal_basis: None,
        }),
    )
    .await
    .unwrap();

    seed_known_account(&state.db, "admin").await;
    seed_user_report(&state.db, "self-report", "admin", "admin").await;
    let self_proposal = propose_restriction(
        &state.db,
        "self-report",
        "admin",
        "invalid self action",
        "must never be accepted",
        &test_ban_ground(),
    )
    .await;
    assert!(matches!(self_proposal, Err(ApiError::Conflict(_))));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn restricted_account_keeps_report_export_and_hard_delete_but_loses_mutations() {
    let db = setup_test_db().await;
    seed_known_account(&db, "restricted").await;
    seed_current_legal_acceptance(&db, "restricted").await;
    seed_known_account(&db, "other").await;
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup,
             author_id, author_name, created_at)
         VALUES
            ('restricted-spot', 52, 21, 'owned', '', FALSE, 'restricted', 'Restricted', NOW()),
            ('reportable-spot', 52, 21, 'other', '', FALSE, 'other', 'Other', NOW())",
    )
    .execute(&db)
    .await
    .unwrap();
    seed_user_report(&db, "restriction-report", "restricted", "admin").await;
    let state = test_state(db);
    let proposal = propose(&state, "restriction-report").await;
    resolve_restriction_proposal(
        &state.db,
        &proposal.id,
        "admin2",
        "second reviewer approval",
        true,
    )
    .await
    .unwrap();

    let like = toggle_like(
        State(state.clone()),
        Extension(UserId("restricted".into())),
        Path("reportable-spot".into()),
    )
    .await;
    assert!(matches!(like, Err(ApiError::AccountRestricted(_))));
    let profile_write = update_current_user_profile(
        State(state.clone()),
        Extension(UserId("restricted".into())),
        Json(UpdateProfile {
            handle: None,
            display_name: Some("Changed".into()),
            status: None,
            bio: None,
        }),
    )
    .await;
    assert!(matches!(profile_write, Err(ApiError::AccountRestricted(_))));

    let report = create_report(
        State(state.clone()),
        Extension(UserId("restricted".into())),
        Json(NewReport {
            target_type: "spot".into(),
            target_id: "reportable-spot".into(),
            reason: "visible policy concern".into(),
            details: None,
            illegal: None,
            good_faith: None,
        }),
    )
    .await
    .unwrap();
    assert_eq!(report.0, StatusCode::CREATED);
    let export =
        export_current_user_data(State(state.clone()), Extension(UserId("restricted".into())))
            .await
            .unwrap();
    assert_eq!(export.0["spots"].as_array().unwrap().len(), 1);

    let _ = delete_current_user_data(State(state.clone()), Extension(UserId("restricted".into())))
        .await
        .unwrap();
    let remaining: (i64, i64, bool) = sqlx::query_as(
        "SELECT
            (SELECT COUNT(*) FROM spots WHERE author_id = 'restricted'),
            (SELECT COUNT(*) FROM user_profiles WHERE user_id = 'restricted'),
            bespotted_account_is_restricted('restricted')",
    )
    .fetch_one(&state.db)
    .await
    .unwrap();
    assert_eq!(remaining, (0, 0, true));
    assert_eq!(
        sqlx::query_scalar::<_, i64>(
            "SELECT COUNT(*) FROM account_moderation_actions
             WHERE target_user_id = 'restricted'",
        )
        .fetch_one(&state.db)
        .await
        .unwrap(),
        2
    );
}
