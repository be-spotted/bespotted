use super::*;

#[tokio::test]
async fn solo_mode_rejects_new_restriction_routes_before_database_access() {
    let db = PgPoolOptions::new()
        .connect_lazy("postgres://bespotted:test@127.0.0.1:1/test")
        .unwrap();
    let mut state = test_state(db);
    state.account_restrictions_enabled = false;

    let proposed = propose_account_restriction(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Path("report".into()),
        Json(ProposeAccountRestrictionInput {
            reason: "policy match".into(),
            note: "reviewed evidence".into(),
            kind: None,
            rule: Some("threats_harassment".into()),
            legal_basis: None,
        }),
    )
    .await;
    assert!(matches!(proposed, Err(ApiError::Forbidden(_))));

    let approved = approve_account_restriction(
        State(state),
        Extension(UserId("admin".into())),
        Path("proposal".into()),
        Json(ResolveAccountRestrictionInput {
            note: "must remain unavailable".into(),
        }),
    )
    .await;
    assert!(matches!(approved, Err(ApiError::Forbidden(_))));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn solo_mode_can_only_restore_an_existing_restriction_with_audit() {
    let db = setup_test_db().await;
    register_authenticated_account(&db, "solo-target")
        .await
        .unwrap();
    seed_user_profile(&db, "solo-target", "Solo target").await;
    sqlx::query(
        "INSERT INTO reports
            (id, reporter_user_id, target_type, target_id, reason, status,
             reviewer_user_id, created_at, updated_at)
         VALUES ('solo-report', 'reporter', 'user', 'solo-target', 'policy report',
                 'reviewing', 'admin', NOW(), NOW())",
    )
    .execute(&db)
    .await
    .unwrap();
    let proposal = propose_restriction(
        &db,
        "solo-report",
        "admin",
        "historic policy match",
        "historic evidence review",
        &test_ban_ground(),
    )
    .await
    .unwrap();
    resolve_restriction_proposal(
        &db,
        &proposal.id,
        "admin2",
        "historic independent approval",
        true,
    )
    .await
    .unwrap();

    let mut state = test_state(db);
    state.account_restrictions_enabled = false;
    restore_account_restriction(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Path("solo-target".into()),
        Json(RestoreAccountRestrictionInput {
            reason: "solo beta safety mode".into(),
            note: "new restrictions disabled and historic restriction removed".into(),
        }),
    )
    .await
    .unwrap();

    let restored = get_restriction_state(&state.db, "solo-target")
        .await
        .unwrap();
    assert_eq!(restored.status, "unrestricted");
    assert_eq!(restored.actions.len(), 3);
    assert_eq!(restored.actions[2].action_type, "restore_account");
    assert_eq!(restored.actions[2].actor_user_id, "admin");
}
