use super::moderation_notice_support::*;
use super::owner_alert_support::*;
use super::*;

async fn notice_state(anonymous: bool) -> AppState {
    let state = test_state(setup_test_db().await);
    seed_fixture(&state.db, anonymous).await;
    state
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn hiding_a_spot_notifies_only_its_author_with_no_reporter_or_moderator_data() {
    let state = notice_state(false).await;
    hide(&state, "rep-spot").await.unwrap();

    assert_eq!(
        moderation_users(&state.db, MODERATION_HIDDEN_KIND).await,
        vec!["author".to_string()]
    );
    assert_eq!(
        count(
            &state.db,
            "SELECT COUNT(*) FROM notifications WHERE kind <> 'report_outcome'"
        )
        .await,
        1,
        "no one else, such as the reporter, the admin or reply authors, gets a notice"
    );
    let row: String = sqlx::query_scalar(
        "SELECT row_to_json(n)::text FROM notifications n WHERE kind <> 'report_outcome'",
    )
    .fetch_one(&state.db)
    .await
    .unwrap();
    for secret in [
        "reporter-rep-spot",
        "admin",
        SECRET_REASON,
        OPERATOR_NOTE,
        "rep-spot",
        CAPTION,
    ] {
        assert!(!row.contains(secret), "{secret} leaked into the row {row}");
    }
    let value: Value = serde_json::from_str(&row).unwrap();
    assert_eq!(value["actor_id"], "system");
    assert!(value["spot_id"].is_null());
    assert_eq!(value["target_type"], "spot");
    assert_eq!(value["target_id"], "ms1");
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn the_author_sees_the_notice_with_a_preview_and_older_clients_do_not() {
    let state = notice_state(false).await;
    hide(&state, "rep-spot").await.unwrap();

    let items = list_with_moderation(&state, "author").await;
    assert_eq!(items.len(), 1);
    assert_eq!(items[0].kind, MODERATION_HIDDEN_KIND);
    assert!(items[0].spot.is_none() && items[0].spot_id.is_none());
    let info = items[0].moderation.as_ref().unwrap();
    assert_eq!(info.target_type.as_deref(), Some("spot"));
    assert_eq!(info.preview.as_deref(), Some(CAPTION));
    assert!(
        info.spot_id.is_none(),
        "a hidden post is not offered for opening"
    );
    let json = serde_json::to_string(&items[0]).unwrap();
    for secret in ["reporter", SECRET_REASON, OPERATOR_NOTE, "admin"] {
        assert!(!json.contains(secret), "{secret} leaked into {json}");
    }

    for include_operator in [false, true] {
        assert!(
            list_for(&state, "author", include_operator)
                .await
                .is_empty(),
            "clients without includeModeration never meet a moderation notice"
        );
    }
    assert!(list_with_moderation(&state, "viewer").await.is_empty());
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn marking_read_leaves_notices_unread_for_clients_that_cannot_show_them() {
    let state = notice_state(false).await;
    hide(&state, "rep-spot").await.unwrap();

    mark_notifications_read(
        State(state.clone()),
        Extension(UserId("author".into())),
        Query(MarkReadQuery {
            include_moderation: None,
            include_account: None,
            spot_id: None,
            id: None,
        }),
    )
    .await
    .unwrap();
    assert_eq!(
        count(
            &state.db,
            "SELECT COUNT(*) FROM notifications WHERE read_at IS NULL AND kind <> 'report_outcome'"
        )
        .await,
        1
    );
    mark_notifications_read(
        State(state.clone()),
        Extension(UserId("author".into())),
        Query(MarkReadQuery {
            include_moderation: Some(true),
            include_account: None,
            spot_id: None,
            id: None,
        }),
    )
    .await
    .unwrap();
    assert_eq!(
        count(
            &state.db,
            "SELECT COUNT(*) FROM notifications WHERE read_at IS NULL AND kind <> 'report_outcome'"
        )
        .await,
        0
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn hiding_a_reply_notifies_its_author_not_the_post_author_or_thread_replies() {
    let state = notice_state(false).await;
    hide(&state, "rep-reply").await.unwrap();

    assert_eq!(
        moderation_users(&state.db, MODERATION_HIDDEN_KIND).await,
        vec!["replier".to_string()]
    );
    let items = list_with_moderation(&state, "replier").await;
    let info = items[0].moderation.as_ref().unwrap();
    assert_eq!(info.target_type.as_deref(), Some("reply"));
    assert_eq!(info.preview.as_deref(), Some("Tresc odpowiedzi"));
    assert!(list_with_moderation(&state, "kid").await.is_empty());
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn restoring_notifies_the_author_and_offers_the_post_only_while_it_is_visible() {
    let state = notice_state(false).await;
    hide(&state, "rep-spot").await.unwrap();
    restore(&state, "spot", "ms1").await.unwrap();

    let items = list_with_moderation(&state, "author").await;
    assert_eq!(items.len(), 2);
    let restored = items
        .iter()
        .find(|item| item.kind == MODERATION_RESTORED_KIND)
        .unwrap();
    assert_eq!(
        restored.moderation.as_ref().unwrap().spot_id.as_deref(),
        Some("ms1")
    );

    sqlx::query("UPDATE spots SET expires_at = NOW() - INTERVAL '1 hour' WHERE id = 'ms1'")
        .execute(&state.db)
        .await
        .unwrap();
    let expired = list_with_moderation(&state, "author").await;
    assert!(
        expired
            .iter()
            .all(|item| item.moderation.as_ref().unwrap().spot_id.is_none())
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn each_hide_restore_cycle_gets_its_own_notice_and_a_retry_adds_none() {
    let state = notice_state(false).await;
    hide(&state, "rep-spot").await.unwrap();
    assert!(
        hide(&state, "rep-spot").await.is_err(),
        "a retried hide is refused"
    );
    assert!(
        hide(&state, "rep-spot-2").await.is_err(),
        "a second report on a hidden target is refused"
    );
    restore(&state, "spot", "ms1").await.unwrap();
    assert!(restore(&state, "spot", "ms1").await.is_err());
    sqlx::query("UPDATE reports SET status = 'reviewing' WHERE id = 'rep-spot-2'")
        .execute(&state.db)
        .await
        .unwrap();
    hide(&state, "rep-spot-2").await.unwrap();

    assert_eq!(
        alert_count(&state.db, "author", MODERATION_HIDDEN_KIND).await,
        2
    );
    assert_eq!(
        alert_count(&state.db, "author", MODERATION_RESTORED_KIND).await,
        1
    );

    let action_id: String = sqlx::query_scalar(
        "SELECT id FROM moderation_actions WHERE action_type = 'hide_target' LIMIT 1",
    )
    .fetch_one(&state.db)
    .await
    .unwrap();
    let mut transaction = state.db.begin().await.unwrap();
    notify_action_author(&mut transaction, &action_id).await;
    notify_action_author(&mut transaction, &action_id).await;
    transaction.commit().await.unwrap();
    assert_eq!(
        count(
            &state.db,
            "SELECT COUNT(*) FROM notifications WHERE kind <> 'report_outcome'"
        )
        .await,
        3,
        "re-running the notice for the same action creates nothing"
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn the_moderation_action_succeeds_when_the_notice_cannot_be_stored() {
    let state = notice_state(false).await;
    sqlx::raw_sql(
        "CREATE FUNCTION fail_moderation_notice() RETURNS trigger LANGUAGE plpgsql AS $$
         BEGIN RAISE EXCEPTION 'notice storage is down'; END; $$;
         CREATE TRIGGER fail_moderation_notice BEFORE INSERT ON notifications
         FOR EACH ROW WHEN (NEW.kind LIKE 'moderation_%')
         EXECUTE FUNCTION fail_moderation_notice();",
    )
    .execute(&state.db)
    .await
    .unwrap();

    hide(&state, "rep-spot").await.unwrap();
    let hidden: bool =
        sqlx::query_scalar("SELECT moderation_hidden_at IS NOT NULL FROM spots WHERE id = 'ms1'")
            .fetch_one(&state.db)
            .await
            .unwrap();
    let status: String = sqlx::query_scalar("SELECT status FROM reports WHERE id = 'rep-spot'")
        .fetch_one(&state.db)
        .await
        .unwrap();
    assert!(hidden);
    assert_eq!(status, "actioned");
    restore(&state, "spot", "ms1").await.unwrap();
    assert_eq!(
        count(
            &state.db,
            "SELECT COUNT(*) FROM notifications WHERE kind <> 'report_outcome'"
        )
        .await,
        0
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn deleted_accounts_and_deleted_targets_are_skipped_without_failing() {
    let state = notice_state(false).await;
    sqlx::query("INSERT INTO account_deletion_requests (user_id) VALUES ('author')")
        .execute(&state.db)
        .await
        .unwrap();
    hide(&state, "rep-spot").await.unwrap();
    assert_eq!(
        count(
            &state.db,
            "SELECT COUNT(*) FROM notifications WHERE kind <> 'report_outcome'"
        )
        .await,
        0
    );

    sqlx::query("DELETE FROM account_deletion_requests")
        .execute(&state.db)
        .await
        .unwrap();
    sqlx::raw_sql(
        "UPDATE spots SET moderation_hidden_at = NULL, moderation_hidden_by_action_id = NULL;
         UPDATE replies SET moderation_hidden_at = NULL, moderation_hidden_by_action_id = NULL;
         UPDATE reports SET status = 'reviewing'",
    )
    .execute(&state.db)
    .await
    .unwrap();
    hide(&state, "rep-reply").await.unwrap();
    sqlx::query("DELETE FROM spots WHERE id = 'ms1'")
        .execute(&state.db)
        .await
        .unwrap();
    let items = list_with_moderation(&state, "replier").await;
    assert_eq!(items.len(), 1);
    let info = items[0].moderation.as_ref().unwrap();
    assert!(info.preview.is_none() && info.spot_id.is_none());
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn an_anonymous_post_author_is_notified_and_nobody_else_learns_the_link() {
    let state = notice_state(true).await;
    hide(&state, "rep-spot").await.unwrap();

    assert_eq!(
        moderation_users(&state.db, MODERATION_HIDDEN_KIND).await,
        vec!["author".to_string()]
    );
    assert!(
        list_with_moderation(&state, "reporter-rep-spot")
            .await
            .iter()
            .all(|item| item.kind == REPORT_OUTCOME_KIND && item.spot.is_none())
    );
    assert!(list_with_moderation(&state, "admin").await.is_empty());
    let items = list_with_moderation(&state, "author").await;
    assert_eq!(items[0].actor_id, "system");
    assert!(items[0].spot.is_none());
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn approving_a_blocked_text_tells_only_the_account_that_wrote_it_once() {
    let state = notice_state(false).await;
    seed_case(&state.db, "case-1", "writer", "reviewing").await;
    seed_case(&state.db, "case-2", "writer", "reviewing").await;
    seed_case(&state.db, "case-3", "other-writer", "pending").await;

    review_case(&state, "case-1", "approved").await.unwrap();
    assert!(review_case(&state, "case-1", "approved").await.is_err());
    review_case(&state, "case-2", "confirmed").await.unwrap();
    review_case(&state, "case-3", "reviewing").await.unwrap();

    assert_eq!(
        moderation_users(&state.db, MODERATION_APPROVED_KIND).await,
        vec!["writer".to_string()]
    );
    let row: String = sqlx::query_scalar(
        "SELECT row_to_json(n)::text FROM notifications n WHERE kind <> 'report_outcome'",
    )
    .fetch_one(&state.db)
    .await
    .unwrap();
    for secret in ["Zablokowany tekst", "admin", OPERATOR_NOTE] {
        assert!(!row.contains(secret), "{secret} leaked into {row}");
    }
    let items = list_with_moderation(&state, "writer").await;
    assert_eq!(items[0].kind, MODERATION_APPROVED_KIND);
    let info = items[0].moderation.as_ref().unwrap();
    assert_eq!(info.target_type.as_deref(), Some("spot"));
    assert_eq!(info.preview.as_deref(), Some("Zablokowany tekst"));
    assert!(info.reference.is_none() && info.valid_until.is_some());
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn an_approval_for_a_deleted_or_restricted_account_creates_no_notice() {
    let state = notice_state(false).await;
    seed_case(&state.db, "case-gone", "gone-writer", "reviewing").await;
    seed_case(&state.db, "case-restricted", "author", "reviewing").await;
    sqlx::query("INSERT INTO account_deletion_requests (user_id) VALUES ('gone-writer')")
        .execute(&state.db)
        .await
        .unwrap();
    sqlx::raw_sql(
        "CREATE OR REPLACE FUNCTION bespotted_account_is_restricted(candidate_user_id TEXT)
         RETURNS BOOLEAN LANGUAGE sql STABLE AS $$ SELECT candidate_user_id = 'author' $$;",
    )
    .execute(&state.db)
    .await
    .unwrap();

    review_case(&state, "case-gone", "approved").await.unwrap();
    review_case(&state, "case-restricted", "approved")
        .await
        .unwrap();
    assert_eq!(
        count(
            &state.db,
            "SELECT COUNT(*) FROM notifications WHERE kind <> 'report_outcome'"
        )
        .await,
        0
    );
    let status: String =
        sqlx::query_scalar("SELECT status FROM moderation_cases WHERE id = 'case-gone'")
            .fetch_one(&state.db)
            .await
            .unwrap();
    assert_eq!(status, "approved");
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn the_database_rejects_a_moderation_notice_that_points_at_a_spot() {
    let state = notice_state(false).await;
    for (kind, spot, target) in [
        (MODERATION_HIDDEN_KIND, Some("ms1"), Some("ms1")),
        (MODERATION_HIDDEN_KIND, None, None),
        (MODERATION_APPROVED_KIND, None, Some("ms1")),
        ("followed_spot", None, None),
    ] {
        let result = sqlx::query(
            "INSERT INTO notifications
                (id, user_id, actor_id, spot_id, kind, created_at, target_type, target_id)
             VALUES ('bad', 'author', 'system', $1, $2, NOW(),
                     CASE WHEN $3::text IS NULL THEN NULL ELSE 'spot' END, $3)",
        )
        .bind(spot)
        .bind(kind)
        .bind(target)
        .execute(&state.db)
        .await;
        assert!(result.is_err(), "{kind} {spot:?} {target:?} was accepted");
    }
}
