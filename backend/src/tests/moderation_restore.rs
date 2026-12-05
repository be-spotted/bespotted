use super::moderation_visibility::{all_spots_query, seed_spot_report_fixture};
use super::*;

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn restoring_spot_preserves_an_independently_hidden_reply() {
    let db = setup_test_db().await;
    seed_spot_report_fixture(&db).await;
    sqlx::query(
        "INSERT INTO reports
            (id, reporter_user_id, target_type, target_id, reason, status, created_at)
         VALUES ('child-own-report', 'child-reporter', 'reply', 'hidden-child',
                 'reason', 'reviewing', NOW())",
    )
    .execute(&db)
    .await
    .unwrap();
    let state = test_state(db);
    for report_id in ["child-own-report", "spot-report"] {
        review_admin_report(
            State(state.clone()),
            Extension(UserId("admin".into())),
            Path(report_id.into()),
            Json(ReviewReportInput {
                status: "actioned".into(),
                note: Some("confirmed violation".into()),
                action: Some("hide_target".into()),
                notify_author: None,
                rule: Some("spam".into()),
                legal_basis: None,
            }),
        )
        .await
        .unwrap();
    }

    restore_moderation_target(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Json(RestoreModerationTargetInput {
            target_type: "spot".into(),
            target_id: "hidden-spot".into(),
            note: "spot appeal accepted".into(),
        }),
    )
    .await
    .unwrap();

    let feed = list_spots(
        State(state.clone()),
        Extension(UserId("viewer".into())),
        all_spots_query(),
    )
    .await
    .unwrap()
    .0;
    assert_eq!(feed.len(), 1);
    assert_eq!(feed[0].replies_count, 1);
    let replies = list_replies(
        State(state.clone()),
        Extension(UserId("viewer".into())),
        Path("hidden-spot".into()),
        Query(ReplyQuery {
            limit: None,
            cursor_after: None,
            cursor_id: None,
        }),
    )
    .await
    .unwrap()
    .0;
    assert_eq!(
        replies
            .iter()
            .map(|reply| reply.id.as_str())
            .collect::<Vec<_>>(),
        ["hidden-root"]
    );
    let states: (bool, bool, String) = sqlx::query_as(
        "SELECT
            (SELECT moderation_hidden_at IS NULL FROM spots WHERE id = 'hidden-spot'),
            (SELECT moderation_hidden_at IS NOT NULL FROM replies WHERE id = 'hidden-child'),
            (SELECT status FROM reports WHERE id = 'spot-report')",
    )
    .fetch_one(&state.db)
    .await
    .unwrap();
    assert_eq!(states, (true, true, "actioned".into()));
}
