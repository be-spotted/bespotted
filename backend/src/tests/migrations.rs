use super::*;

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn migrations_create_complete_schema_and_are_idempotent() {
    let db = setup_isolated_test_db().await;

    run_database_migrations(&db)
        .await
        .expect("Initial migration should succeed");
    run_database_migrations(&db)
        .await
        .expect("Repeated migration should be idempotent");

    for table in [
        "spots",
        "spot_topics",
        "replies",
        "user_profiles",
        "notifications",
        "legal_acceptances",
        "rate_limit_events",
        "reports",
        "moderation_actions",
        "user_account_states",
        "account_moderation_actions",
        "moderation_cases",
        "feedback_items",
    ] {
        let exists: bool = sqlx::query_scalar("SELECT to_regclass($1) IS NOT NULL")
            .bind(table)
            .fetch_one(&db)
            .await
            .unwrap();
        assert!(exists, "migration should create {table}");
    }

    let applied: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM _sqlx_migrations")
        .fetch_one(&db)
        .await
        .unwrap();
    assert_eq!(applied, MIGRATOR.iter().count() as i64);

    for column in [
        "media_kind",
        "media_url",
        "media_mime",
        "submit_fingerprint",
    ] {
        let exists: bool = sqlx::query_scalar(
            "SELECT EXISTS(
                SELECT 1 FROM information_schema.columns
                WHERE table_schema = current_schema()
                  AND table_name = 'spots'
                  AND column_name = $1
            )",
        )
        .bind(column)
        .fetch_one(&db)
        .await
        .unwrap();
        assert!(exists, "migration should create spots.{column}");
    }

    for (table, column) in [
        ("spots", "moderation_hidden_at"),
        ("spots", "moderation_hidden_by_action_id"),
        ("replies", "moderation_hidden_at"),
        ("replies", "moderation_hidden_by_action_id"),
    ] {
        let exists: bool = sqlx::query_scalar(
            "SELECT EXISTS(
                SELECT 1 FROM information_schema.columns
                WHERE table_schema = current_schema()
                  AND table_name = $1
                  AND column_name = $2
            )",
        )
        .bind(table)
        .bind(column)
        .fetch_one(&db)
        .await
        .unwrap();
        assert!(exists, "migration should create {table}.{column}");
    }

    for index in ["idx_replies_spot_root_cursor", "idx_replies_parent_cursor"] {
        let exists: bool = sqlx::query_scalar("SELECT to_regclass($1) IS NOT NULL")
            .bind(index)
            .fetch_one(&db)
            .await
            .unwrap();
        assert!(exists, "migration should create {index}");
    }

    let handle_column_exists: bool = sqlx::query_scalar(
        "SELECT EXISTS(
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = current_schema()
              AND table_name = 'user_profiles'
              AND column_name = 'handle'
        )",
    )
    .fetch_one(&db)
    .await
    .unwrap();
    assert!(handle_column_exists);
    let handle_index_exists: bool =
        sqlx::query_scalar("SELECT to_regclass('idx_user_profiles_handle_unique') IS NOT NULL")
            .fetch_one(&db)
            .await
            .unwrap();
    assert!(handle_index_exists);

    for column in [
        "status",
        "reviewer_user_id",
        "reviewed_at",
        "reviewer_note",
        "updated_at",
    ] {
        let exists: bool = sqlx::query_scalar(
            "SELECT EXISTS(
                SELECT 1 FROM information_schema.columns
                WHERE table_schema = current_schema()
                  AND table_name = 'reports'
                  AND column_name = $1
            )",
        )
        .bind(column)
        .fetch_one(&db)
        .await
        .unwrap();
        assert!(exists, "migration should create reports.{column}");
    }

    for index in [
        "idx_reports_active_reporter_target",
        "idx_reports_queue_status_created",
        "idx_reports_target_history",
        "idx_reports_reviewer_activity",
    ] {
        let exists: bool = sqlx::query_scalar("SELECT to_regclass($1) IS NOT NULL")
            .bind(index)
            .fetch_one(&db)
            .await
            .unwrap();
        assert!(exists, "migration should create {index}");
    }

    for index in [
        "account_moderation_actions_one_child",
        "account_moderation_actions_target_history",
        "account_moderation_actions_report_history",
    ] {
        let exists: bool = sqlx::query_scalar("SELECT to_regclass($1) IS NOT NULL")
            .bind(index)
            .fetch_one(&db)
            .await
            .unwrap();
        assert!(exists, "migration should create {index}");
    }

    for index in [
        "idx_moderation_actions_one_restore_per_hide",
        "idx_moderation_actions_target_history",
        "idx_moderation_actions_report_history",
        "idx_spots_active_created_id",
        "idx_spots_location_expiry_gist",
        "idx_replies_moderation_visible",
    ] {
        let exists: bool = sqlx::query_scalar("SELECT to_regclass($1) IS NOT NULL")
            .bind(index)
            .fetch_one(&db)
            .await
            .unwrap();
        assert!(exists, "migration should create {index}");
    }

    let invalid_profile = sqlx::query(
        "INSERT INTO user_profiles (user_id, display_name, bio, updated_at)
         VALUES ('invalid', $1, '', NOW())",
    )
    .bind("x".repeat(65))
    .execute(&db)
    .await;
    assert!(
        invalid_profile.is_err(),
        "database should enforce profile limits"
    );

    let invalid_report_status = sqlx::query(
        "INSERT INTO reports
            (id, reporter_user_id, target_type, target_id, reason, status, created_at)
         VALUES ('invalid-status', 'reporter', 'spot', 'target', 'reason', 'closed', NOW())",
    )
    .execute(&db)
    .await;
    assert!(
        invalid_report_status.is_err(),
        "database should enforce moderation report statuses"
    );

    sqlx::query(
        "INSERT INTO moderation_actions
            (id, action_type, target_type, target_id, report_id, actor_user_id, note)
         VALUES ('hide-no-rule', 'hide_target', 'spot', 'target', 'report', 'admin', 'note')",
    )
    .execute(&db)
    .await
    .expect_err("a new hide must state its rule");
    let illegal_without_basis = sqlx::query(
        "INSERT INTO moderation_actions
            (id, action_type, target_type, target_id, report_id, actor_user_id, note, rule)
         VALUES ('hide-illegal', 'hide_target', 'spot', 'target', 'report', 'admin', 'note',
                 'illegal_content')",
    )
    .execute(&db)
    .await;
    assert!(
        illegal_without_basis.is_err(),
        "illegal content needs a legal basis"
    );
    sqlx::query(
        "INSERT INTO moderation_actions
            (id, action_type, target_type, target_id, report_id, actor_user_id, note, rule)
         VALUES ('hide-audit', 'hide_target', 'spot', 'target', 'report', 'admin', 'note', 'spam')",
    )
    .execute(&db)
    .await
    .unwrap();
    let update_audit = sqlx::query("UPDATE moderation_actions SET note = 'changed'")
        .execute(&db)
        .await;
    let delete_audit = sqlx::query("DELETE FROM moderation_actions")
        .execute(&db)
        .await;
    assert!(
        update_audit.is_err(),
        "moderation audit must be append-only"
    );
    assert!(
        delete_audit.is_err(),
        "moderation audit must be append-only"
    );

    sqlx::query(
        "INSERT INTO moderation_actions
            (id, action_type, target_type, target_id, report_id,
             actor_user_id, note, related_action_id)
         VALUES ('restore-audit', 'restore_target', 'spot', 'target', 'report',
                 'admin', 'appeal', 'hide-audit')",
    )
    .execute(&db)
    .await
    .unwrap();
    let second_restore = sqlx::query(
        "INSERT INTO moderation_actions
            (id, action_type, target_type, target_id, report_id,
             actor_user_id, note, related_action_id)
         VALUES ('restore-again', 'restore_target', 'spot', 'target', 'report',
                 'admin', 'again', 'hide-audit')",
    )
    .execute(&db)
    .await;
    assert!(
        second_restore.is_err(),
        "one hide action can have only one restore"
    );

    sqlx::query(
        "INSERT INTO account_moderation_actions
            (id, action_type, target_user_id, report_id, actor_user_id, reason, note, rule)
         VALUES ('account-proposal', 'propose_restriction', 'account-target',
                 'account-report', 'admin', 'policy reason', 'review note', 'threats_harassment')",
    )
    .execute(&db)
    .await
    .unwrap();
    let invalid_same_line = sqlx::query(
        "INSERT INTO account_moderation_actions
            (id, action_type, target_user_id, report_id, actor_user_id, reason, note)
         VALUES ('bad-account-action', 'propose_restriction', 'target',
                 'report', 'admin', E'line one\\nline two', 'note')",
    )
    .execute(&db)
    .await;
    assert!(
        invalid_same_line.is_err(),
        "audit reason must reject controls"
    );
    assert!(
        sqlx::query("UPDATE account_moderation_actions SET note = 'changed'")
            .execute(&db)
            .await
            .is_err(),
        "account moderation audit must be append-only"
    );
    assert!(
        sqlx::query("DELETE FROM account_moderation_actions")
            .execute(&db)
            .await
            .is_err(),
        "account moderation audit must reject deletes"
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn moderation_migration_consolidates_legacy_active_duplicates() {
    let db = setup_isolated_test_db().await;
    sqlx::query(
        "CREATE TABLE reports (
            id TEXT PRIMARY KEY,
            reporter_user_id TEXT NOT NULL,
            target_type TEXT NOT NULL,
            target_id TEXT NOT NULL,
            reason TEXT NOT NULL,
            created_at TIMESTAMPTZ NOT NULL
        )",
    )
    .execute(&db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO reports
            (id, reporter_user_id, target_type, target_id, reason, created_at)
         VALUES
            ('oldest', 'reporter', 'spot', 'target', 'one', '2026-07-01T00:00:00Z'),
            ('newer', 'reporter', 'spot', 'target', 'two', '2026-07-01T00:00:01Z')",
    )
    .execute(&db)
    .await
    .unwrap();

    run_database_migrations(&db).await.unwrap();

    for (table, column) in [
        ("spots", "moderation_hidden_at"),
        ("replies", "moderation_hidden_at"),
    ] {
        let exists: bool = sqlx::query_scalar(
            "SELECT EXISTS(
                SELECT 1 FROM information_schema.columns
                WHERE table_schema = current_schema()
                  AND table_name = $1 AND column_name = $2
            )",
        )
        .bind(table)
        .bind(column)
        .fetch_one(&db)
        .await
        .unwrap();
        assert!(exists, "upgrade should add {table}.{column}");
    }

    let rows: Vec<(String, String, Option<String>)> =
        sqlx::query_as("SELECT id, status, reviewer_note FROM reports ORDER BY created_at, id")
            .fetch_all(&db)
            .await
            .unwrap();
    assert_eq!(rows[0], ("oldest".into(), "pending".into(), None));
    assert_eq!(rows[1].0, "newer");
    assert_eq!(rows[1].1, "dismissed");
    assert!(rows[1].2.as_deref().unwrap().contains("Duplicate"));

    let conflicting = sqlx::query(
        "INSERT INTO reports
            (id, reporter_user_id, target_type, target_id, reason, created_at)
         VALUES ('third', 'reporter', 'spot', 'target', 'three', NOW())",
    )
    .execute(&db)
    .await;
    assert!(
        conflicting.is_err(),
        "active duplicate index must be unique"
    );
}
