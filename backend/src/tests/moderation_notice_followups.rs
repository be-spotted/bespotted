use super::moderation_notice_support::*;
use super::owner_alert_support::*;
use super::push_fake::*;
use super::*;

async fn notice_state() -> AppState {
    let state = test_state(setup_test_db().await);
    seed_fixture(&state.db, false).await;
    state
}

fn mark_read_query(include_moderation: bool) -> Query<MarkReadQuery> {
    Query(MarkReadQuery {
        include_moderation: Some(include_moderation),
        include_account: None,
        spot_id: None,
        id: None,
    })
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn an_operator_can_hold_back_the_notice_and_the_choice_is_audited() {
    let state = notice_state().await;
    hide_without_notice(&state, "rep-spot").await.unwrap();

    assert_eq!(
        count(
            &state.db,
            "SELECT COUNT(*) FROM notifications WHERE kind <> 'report_outcome'"
        )
        .await,
        0
    );
    let (actor, suppressed): (String, bool) = sqlx::query_as(
        "SELECT actor_user_id, author_notice_suppressed FROM moderation_actions
         WHERE action_type = 'hide_target'",
    )
    .fetch_one(&state.db)
    .await
    .unwrap();
    assert_eq!((actor.as_str(), suppressed), ("admin", true));

    restore(&state, "spot", "ms1").await.unwrap();
    assert_eq!(
        count(
            &state.db,
            "SELECT COUNT(*) FROM notifications WHERE kind <> 'report_outcome'"
        )
        .await,
        0,
        "a restore must not announce a hide the author never heard about"
    );
    let restore_row: bool = sqlx::query_scalar(
        "SELECT author_notice_suppressed FROM moderation_actions
         WHERE action_type = 'restore_target'",
    )
    .fetch_one(&state.db)
    .await
    .unwrap();
    assert!(!restore_row);

    sqlx::query("UPDATE reports SET status = 'reviewing' WHERE id = 'rep-spot-2'")
        .execute(&state.db)
        .await
        .unwrap();
    hide(&state, "rep-spot-2").await.unwrap();
    assert_eq!(
        alert_count(&state.db, "author", MODERATION_HIDDEN_KIND).await,
        1,
        "the default is to notify"
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn holding_back_the_notice_only_applies_to_a_hide() {
    let state = notice_state().await;
    let result = review_admin_report(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Path("rep-spot".into()),
        Json(ReviewReportInput {
            status: "dismissed".into(),
            note: Some(OPERATOR_NOTE.into()),
            action: None,
            notify_author: Some(false),
            rule: None,
            legal_basis: None,
        }),
    )
    .await;
    assert!(matches!(result, Err(ApiError::Conflict(_))));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_really_restricted_author_gets_the_notice_and_can_mark_it_read() {
    let state = notice_state().await;
    hide(&state, "rep-spot").await.unwrap();
    seed_case(&state.db, "case-1", "author", "reviewing").await;
    restrict_for_real(&state, "author").await;
    hide(&state, "rep-reply").await.unwrap_err();

    assert_eq!(list_with_moderation(&state, "author").await.len(), 1);
    assert!(
        mark_notifications_read(
            State(state.clone()),
            Extension(UserId("author".into())),
            mark_read_query(false),
        )
        .await
        .is_err(),
        "a client without the flag keeps the old restricted behaviour"
    );
    mark_notifications_read(
        State(state.clone()),
        Extension(UserId("author".into())),
        mark_read_query(true),
    )
    .await
    .unwrap();
    assert_eq!(
        count(
            &state.db,
            "SELECT COUNT(*) FROM notifications
             WHERE read_at IS NULL AND kind NOT IN ('report_outcome', 'account_restricted')"
        )
        .await,
        0
    );
    sqlx::query(
        "INSERT INTO notifications (id, user_id, actor_id, spot_id, kind, created_at)
         VALUES ('other', 'author', 'system', NULL, 'operator_report', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();
    mark_notifications_read(
        State(state.clone()),
        Extension(UserId("author".into())),
        mark_read_query(true),
    )
    .await
    .unwrap();
    assert_eq!(
        count(
            &state.db,
            "SELECT COUNT(*) FROM notifications WHERE id = 'other' AND read_at IS NULL"
        )
        .await,
        1,
        "a restricted account still cannot change any other notification"
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn an_approval_succeeds_when_the_notice_cannot_be_stored() {
    let state = notice_state().await;
    seed_case(&state.db, "case-1", "writer", "reviewing").await;
    install_failing_notice_trigger(&state.db).await;

    review_case(&state, "case-1", "approved").await.unwrap();

    let status: String =
        sqlx::query_scalar("SELECT status FROM moderation_cases WHERE id = 'case-1'")
            .fetch_one(&state.db)
            .await
            .unwrap();
    assert_eq!(status, "approved");
    assert_eq!(
        count(
            &state.db,
            "SELECT COUNT(*) FROM notifications WHERE kind <> 'report_outcome'"
        )
        .await,
        0
    );
}

async fn concurrent<F, Fut>(count: usize, make: F) -> usize
where
    F: Fn(usize) -> Fut,
    Fut: std::future::Future<Output = bool> + Send + 'static,
{
    let tasks: Vec<_> = (0..count).map(|index| tokio::spawn(make(index))).collect();
    let mut succeeded = 0;
    for task in tasks {
        if task.await.unwrap() {
            succeeded += 1;
        }
    }
    succeeded
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn racing_hides_restores_and_approvals_each_leave_one_notice() {
    let state = notice_state().await;
    let hides = concurrent(8, |index| {
        let state = state.clone();
        async move {
            let report = if index % 2 == 0 {
                "rep-spot"
            } else {
                "rep-spot-2"
            };
            hide(&state, report).await.is_ok()
        }
    })
    .await;
    assert_eq!(hides, 1);
    assert_eq!(
        count(
            &state.db,
            "SELECT COUNT(*) FROM notifications WHERE kind <> 'report_outcome'"
        )
        .await,
        1
    );

    let restores = concurrent(8, |_| {
        let state = state.clone();
        async move { restore(&state, "spot", "ms1").await.is_ok() }
    })
    .await;
    assert_eq!(restores, 1);
    assert_eq!(
        alert_count(&state.db, "author", MODERATION_RESTORED_KIND).await,
        1
    );

    seed_case(&state.db, "case-1", "writer", "reviewing").await;
    let approvals = concurrent(8, |_| {
        let state = state.clone();
        async move { review_case(&state, "case-1", "approved").await.is_ok() }
    })
    .await;
    assert_eq!(approvals, 1);
    assert_eq!(
        alert_count(&state.db, "writer", MODERATION_APPROVED_KIND).await,
        1
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_push_for_a_device_that_moved_to_another_account_is_not_sent() {
    let server = fake_push_server(StatusCode::OK, ok_ticket(), Value::Null).await;
    let state = push_state(&server, 10).await;
    seed_fixture(&state.db, false).await;
    register_expo(&state, "author", "ExponentPushToken[shared]", "pl").await;
    hide(&state, "rep-spot").await.unwrap();
    register_expo(&state, "replier", "ExponentPushToken[shared]", "pl").await;
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM push_outbox").await,
        1
    );

    process_push_outbox(&state).await.unwrap();

    assert!(server.bodies("/send").await.is_empty());
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM push_outbox").await,
        0
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_held_lock_costs_the_notice_not_the_moderation_action() {
    let server = fake_push_server(StatusCode::OK, ok_ticket(), Value::Null).await;
    let state = push_state(&server, 10).await;
    seed_fixture(&state.db, false).await;
    register_expo(&state, "author", "ExponentPushToken[a]", "pl").await;
    let mut holder = state.db.begin().await.unwrap();
    sqlx::query("SELECT id FROM push_subscriptions WHERE user_id = 'author' FOR UPDATE")
        .fetch_all(&mut *holder)
        .await
        .unwrap();

    let started = Instant::now();
    hide(&state, "rep-spot").await.unwrap();
    let elapsed = started.elapsed();
    holder.rollback().await.unwrap();

    assert!(
        elapsed < StdDuration::from_secs(2),
        "hide waited {elapsed:?}"
    );
    let hidden: bool =
        sqlx::query_scalar("SELECT moderation_hidden_at IS NOT NULL FROM spots WHERE id = 'ms1'")
            .fetch_one(&state.db)
            .await
            .unwrap();
    assert!(hidden);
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
async fn the_short_lock_timeout_does_not_leak_into_the_rest_of_the_transaction() {
    let state = notice_state().await;
    hide(&state, "rep-spot").await.unwrap();
    let action_id: String = sqlx::query_scalar("SELECT id FROM moderation_actions")
        .fetch_one(&state.db)
        .await
        .unwrap();
    let mut transaction = state.db.begin().await.unwrap();
    sqlx::query("SET LOCAL lock_timeout = '7s'")
        .execute(&mut *transaction)
        .await
        .unwrap();
    notify_action_author(&mut transaction, &action_id).await;
    let after: String = sqlx::query_scalar("SELECT current_setting('lock_timeout')")
        .fetch_one(&mut *transaction)
        .await
        .unwrap();
    assert_eq!(after, "7s");
    transaction.commit().await.unwrap();

    install_failing_notice_trigger(&state.db).await;
    sqlx::query("DELETE FROM notifications")
        .execute(&state.db)
        .await
        .unwrap();
    let mut transaction = state.db.begin().await.unwrap();
    sqlx::query("SET LOCAL lock_timeout = '7s'")
        .execute(&mut *transaction)
        .await
        .unwrap();
    notify_action_author(&mut transaction, &action_id).await;
    let after_failure: String = sqlx::query_scalar("SELECT current_setting('lock_timeout')")
        .fetch_one(&mut *transaction)
        .await
        .unwrap();
    assert_eq!(after_failure, "7s", "a failed notice also restores it");
    transaction.commit().await.unwrap();
}
