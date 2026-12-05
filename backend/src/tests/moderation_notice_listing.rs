use super::moderation_notice_support::*;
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
async fn the_author_gets_a_content_reference_and_the_export_keeps_the_target() {
    let state = notice_state().await;
    hide(&state, "rep-spot").await.unwrap();
    hide(&state, "rep-reply").await.unwrap_err();
    seed_case(&state.db, "case-1", "author", "reviewing").await;
    review_case(&state, "case-1", "approved").await.unwrap();

    let items = list_with_moderation(&state, "author").await;
    let hidden = items
        .iter()
        .find(|item| item.kind == MODERATION_HIDDEN_KIND)
        .unwrap();
    assert_eq!(
        hidden.moderation.as_ref().unwrap().reference.as_deref(),
        Some("ms1")
    );
    let ground = hidden.moderation.as_ref().unwrap();
    assert_eq!(ground.rule.as_deref(), Some("spam"));
    assert_eq!(ground.legal_basis, None);
    assert_eq!(ground.automated_detection, Some(false));
    let approved = items
        .iter()
        .find(|item| item.kind == MODERATION_APPROVED_KIND)
        .unwrap();
    assert!(approved.moderation.as_ref().unwrap().reference.is_none());
    assert!(
        list_with_moderation(&state, "reporter-rep-spot")
            .await
            .iter()
            .all(|item| item.kind == REPORT_OUTCOME_KIND)
    );

    let export = export_current_user_data(
        State(state.clone()),
        Extension(UserId("author".to_string())),
    )
    .await
    .unwrap();
    let exported: Vec<&Value> = export.0["activity"]["notifications"]
        .as_array()
        .unwrap()
        .iter()
        .collect();
    let exported_hide = exported
        .iter()
        .find(|row| row["kind"] == MODERATION_HIDDEN_KIND)
        .unwrap();
    assert_eq!(exported_hide["target_type"], "spot");
    assert_eq!(exported_hide["target_id"], "ms1");
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn an_approval_shows_the_text_the_end_date_and_whether_it_can_still_be_used() {
    let state = notice_state().await;
    seed_case(&state.db, "case-spot", "writer", "reviewing").await;
    sqlx::query(
        "INSERT INTO moderation_cases
            (id, actor_user_id, subject_type, subject_id, field, content, content_hash,
             source, status)
         VALUES ('case-reply', 'writer', 'reply', 'ms1', NULL, 'Zablokowana odpowiedz',
                 'h2', 'automatic_block', 'reviewing')",
    )
    .execute(&state.db)
    .await
    .unwrap();
    review_case(&state, "case-spot", "approved").await.unwrap();
    review_case(&state, "case-reply", "approved").await.unwrap();

    let items = list_with_moderation(&state, "writer").await;
    assert_eq!(items.len(), 2);
    let reply = items
        .iter()
        .find(|item| item.moderation.as_ref().unwrap().target_type.as_deref() == Some("reply"))
        .unwrap()
        .moderation
        .as_ref()
        .unwrap();
    assert_eq!(reply.preview.as_deref(), Some("Zablokowana odpowiedz"));
    assert_eq!(reply.can_retry, Some(true));
    let reviewed_at: DateTime<Utc> =
        sqlx::query_scalar("SELECT reviewed_at FROM moderation_cases WHERE id = 'case-reply'")
            .fetch_one(&state.db)
            .await
            .unwrap();
    assert_eq!(
        reply.valid_until,
        Some(reviewed_at + chrono::Duration::days(APPROVED_OVERRIDE_DAYS))
    );
    assert!(reply.spot_id.is_none() && reply.reference.is_none());

    sqlx::query("DELETE FROM spots WHERE id = 'ms1'")
        .execute(&state.db)
        .await
        .unwrap();
    let after = list_with_moderation(&state, "writer").await;
    let reply = after
        .iter()
        .find(|item| item.moderation.as_ref().unwrap().target_type.as_deref() == Some("reply"))
        .unwrap();
    assert_eq!(
        reply.moderation.as_ref().unwrap().can_retry,
        Some(false),
        "the post the reply belonged to is gone, so there is nothing to send it to"
    );
    let post = after
        .iter()
        .find(|item| item.moderation.as_ref().unwrap().target_type.as_deref() == Some("spot"))
        .unwrap();
    assert_eq!(post.moderation.as_ref().unwrap().can_retry, Some(true));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_restored_reply_under_a_hidden_post_is_not_offered_for_opening() {
    let state = notice_state().await;
    hide(&state, "rep-reply").await.unwrap();
    hide(&state, "rep-spot").await.unwrap();
    restore(&state, "reply", "mr1").await.unwrap();

    let items = list_with_moderation(&state, "replier").await;
    let restored = items
        .iter()
        .find(|item| item.kind == MODERATION_RESTORED_KIND)
        .unwrap();
    assert!(restored.moderation.as_ref().unwrap().spot_id.is_none());
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn the_hidden_list_tells_operators_whether_the_author_was_notified() {
    let state = notice_state().await;
    hide_without_notice(&state, "rep-spot").await.unwrap();
    hide(&state, "rep-reply").await.unwrap_err();

    let response =
        list_hidden_moderation_items(State(state.clone()), Extension(UserId("admin".into())))
            .await
            .unwrap();
    let bytes = axum::body::to_bytes(response.into_body(), 128 * 1024)
        .await
        .unwrap();
    let items: Value = serde_json::from_slice(&bytes).unwrap();
    assert_eq!(items[0]["authorNotified"], false);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn the_hidden_list_reflects_a_notice_that_was_lost() {
    let state = notice_state().await;
    hide(&state, "rep-reply").await.unwrap();
    install_failing_notice_trigger(&state.db).await;
    hide(&state, "rep-spot").await.unwrap();

    let response =
        list_hidden_moderation_items(State(state.clone()), Extension(UserId("admin".into())))
            .await
            .unwrap();
    let bytes = axum::body::to_bytes(response.into_body(), 128 * 1024)
        .await
        .unwrap();
    let items: Value = serde_json::from_slice(&bytes).unwrap();
    let notified = |target: &str| {
        items
            .as_array()
            .unwrap()
            .iter()
            .find(|item| item["targetId"] == target)
            .unwrap()["authorNotified"]
            .clone()
    };
    assert_eq!(notified("mr1"), true, "a notice exists");
    assert_eq!(notified("ms1"), false, "the notice was lost to a failure");
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn an_approval_says_whether_the_text_only_works_on_the_same_post() {
    let state = notice_state().await;
    for (id, subject_type, subject_id) in [
        ("case-new", "spot", None),
        ("case-edit", "spot", Some("ms1")),
        ("case-reply", "reply", Some("ms1")),
        ("case-profile", "profile", Some("writer")),
    ] {
        sqlx::query(
            "INSERT INTO moderation_cases
                (id, actor_user_id, subject_type, subject_id, content, content_hash,
                 source, status)
             VALUES ($1, 'writer', $2, $3, 'Tekst', $1, 'automatic_block', 'reviewing')",
        )
        .bind(id)
        .bind(subject_type)
        .bind(subject_id)
        .execute(&state.db)
        .await
        .unwrap();
        review_case(&state, id, "approved").await.unwrap();
    }

    let items = list_with_moderation(&state, "writer").await;
    let mut flags: Vec<(String, Option<bool>)> = items
        .iter()
        .map(|item| {
            let info = item.moderation.as_ref().unwrap();
            (info.target_type.clone().unwrap(), info.same_post)
        })
        .collect();
    flags.sort();
    assert_eq!(
        flags,
        vec![
            ("profile".to_string(), Some(false)),
            ("reply".to_string(), Some(true)),
            ("spot".to_string(), Some(false)),
            ("spot".to_string(), Some(true)),
        ]
    );
}

async fn seed_admin_author_hide(state: &AppState) {
    sqlx::query("UPDATE spots SET author_id = 'admin' WHERE id = 'ms1'")
        .execute(&state.db)
        .await
        .unwrap();
    hide(state, "rep-spot").await.unwrap();
    // Operator alerts only list while their queue has a pending report.
    sqlx::query(
        "INSERT INTO reports (id, reporter_user_id, target_type, target_id, reason, created_at)
         VALUES ('still-pending', 'someone', 'user', 'someone-else', 'Spam', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();
    for index in 0..45 {
        sqlx::query(
            "INSERT INTO notifications (id, user_id, actor_id, spot_id, kind, created_at)
             VALUES ($1, 'admin', 'system', NULL, 'operator_report',
                     NOW() + make_interval(secs => $2))",
        )
        .bind(format!("alert-{index}"))
        .bind(index + 1)
        .execute(&state.db)
        .await
        .unwrap();
    }
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn an_unread_moderation_notice_stays_in_the_list_behind_forty_newer_items() {
    let state = notice_state().await;
    seed_admin_author_hide(&state).await;

    let items = list_with_moderation(&state, "admin").await;
    assert!(
        items.iter().any(|item| item.kind == MODERATION_HIDDEN_KIND),
        "the hide notice dropped out of a 40 item list"
    );
    assert!(items.len() <= 41);

    sqlx::query("UPDATE notifications SET read_at = NOW() WHERE kind = 'moderation_hidden'")
        .execute(&state.db)
        .await
        .unwrap();
    let after_read = list_with_moderation(&state, "admin").await;
    assert!(
        after_read
            .iter()
            .all(|item| item.kind != MODERATION_HIDDEN_KIND),
        "a read notice is truncated like any other item"
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn mark_read_touches_only_the_moderation_notices_the_list_returns() {
    let state = notice_state().await;
    for index in 0..85 {
        sqlx::query(
            "INSERT INTO notifications
                (id, user_id, actor_id, spot_id, kind, created_at, target_type, target_id)
             VALUES ($1, 'writer', 'system', NULL, 'moderation_approved',
                     NOW() - make_interval(secs => $2), 'case', $1)",
        )
        .bind(format!("old-notice-{index}"))
        .bind(index)
        .execute(&state.db)
        .await
        .unwrap();
    }
    assert_eq!(list_with_moderation(&state, "writer").await.len(), 80);

    mark_notifications_read(
        State(state.clone()),
        Extension(UserId("writer".into())),
        mark_read_query(true),
    )
    .await
    .unwrap();

    let unread: Vec<String> = sqlx::query_scalar(
        "SELECT id FROM notifications WHERE read_at IS NULL ORDER BY created_at DESC",
    )
    .fetch_all(&state.db)
    .await
    .unwrap();
    assert_eq!(
        unread,
        (80..85)
            .map(|index| format!("old-notice-{index}"))
            .collect::<Vec<_>>(),
        "only the five notices the list never returned stay unread"
    );
}
