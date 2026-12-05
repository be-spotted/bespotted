use super::moderation_notice_support::*;
use super::owner_alert_support::SECRET_REASON;
use super::*;

async fn report_state() -> AppState {
    let state = test_state(setup_test_db().await);
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, author_id, author_name, created_at)
         VALUES ('target', 52, 21, 'Zgłaszany wpis', '', FALSE, 'author', 'Autor', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();
    state
}

async fn report(
    state: &AppState,
    details: Option<&str>,
    illegal: bool,
    good_faith: Option<bool>,
) -> Result<(StatusCode, Json<Value>), ApiError> {
    create_report(
        State(state.clone()),
        Extension(UserId("reporter".into())),
        Json(NewReport {
            target_type: "spot".into(),
            target_id: "target".into(),
            reason: "Treść nielegalna".into(),
            details: details.map(str::to_owned),
            illegal: Some(illegal),
            good_faith,
        }),
    )
    .await
}

async fn dismiss(state: &AppState, report_id: &str) {
    review_admin_report(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Path(report_id.into()),
        Json(ReviewReportInput {
            status: "dismissed".into(),
            note: Some("Nie narusza zasad".into()),
            action: None,
            notify_author: None,
            rule: None,
            legal_basis: None,
        }),
    )
    .await
    .unwrap();
}

fn outcome_of<'a>(items: &'a [NotificationItem], kind: &str) -> &'a ModerationNoticeInfo {
    items
        .iter()
        .find(|item| item.kind == kind)
        .and_then(|item| item.moderation.as_ref())
        .unwrap()
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn an_illegal_content_report_needs_an_explanation_and_good_faith() {
    let state = report_state().await;
    for (details, good_faith) in [
        (None, Some(true)),
        (Some("za krótko"), Some(true)),
        (Some("Ten wpis grozi konkretnej osobie śmiercią."), None),
        (
            Some("Ten wpis grozi konkretnej osobie śmiercią."),
            Some(false),
        ),
    ] {
        assert!(matches!(
            report(&state, details, true, good_faith).await,
            Err(ApiError::BadRequest(_))
        ));
    }
    let long = "a".repeat(1001);
    assert!(matches!(
        report(&state, Some(&long), false, None).await,
        Err(ApiError::BadRequest(_))
    ));
    assert!(matches!(
        report(&state, Some("tekst\u{0007}"), false, None).await,
        Err(ApiError::BadRequest(_))
    ));

    let (status, _) = report(
        &state,
        Some("  Ten wpis grozi konkretnej osobie.\r\nPisze, gdzie mieszka.  "),
        true,
        Some(true),
    )
    .await
    .unwrap();
    assert_eq!(status, StatusCode::CREATED);
    let (details, illegal, confirmed): (Option<String>, bool, bool) =
        sqlx::query_as("SELECT details, illegal, good_faith_confirmed_at IS NOT NULL FROM reports")
            .fetch_one(&state.db)
            .await
            .unwrap();
    assert_eq!(
        details.as_deref(),
        Some("Ten wpis grozi konkretnej osobie.\nPisze, gdzie mieszka.")
    );
    assert!(illegal);
    assert!(confirmed);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_plain_report_keeps_working_without_details() {
    let state = report_state().await;
    let (status, _) = report(&state, None, false, None).await.unwrap();
    assert_eq!(status, StatusCode::CREATED);
    let (details, confirmed): (Option<String>, Option<DateTime<Utc>>) =
        sqlx::query_as("SELECT details, good_faith_confirmed_at FROM reports")
            .fetch_one(&state.db)
            .await
            .unwrap();
    assert_eq!(details, None);
    assert_eq!(confirmed, None);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn an_illegal_notice_upgrades_an_open_plain_report_on_the_same_post() {
    let state = report_state().await;
    let (first, created) = report(&state, None, false, None).await.unwrap();
    assert_eq!(first, StatusCode::CREATED);
    let (second, duplicate) = report(
        &state,
        Some("Ten wpis podaje cudzy adres i groźbę."),
        true,
        Some(true),
    )
    .await
    .unwrap();
    assert_eq!(second, StatusCode::OK);
    assert_eq!(duplicate.0["id"], created.0["id"]);
    let (details, illegal, confirmed): (Option<String>, bool, bool) =
        sqlx::query_as("SELECT details, illegal, good_faith_confirmed_at IS NOT NULL FROM reports")
            .fetch_one(&state.db)
            .await
            .unwrap();
    assert_eq!(
        details.as_deref(),
        Some("Ten wpis podaje cudzy adres i groźbę.")
    );
    assert!(illegal);
    assert!(confirmed);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn reporters_hear_the_outcome_without_learning_who_wrote_an_anonymous_post() {
    let state = test_state(setup_test_db().await);
    seed_fixture(&state.db, true).await;
    // First: hiding the post also actions the open report on its reply.
    dismiss(&state, "rep-reply").await;
    hide(&state, "rep-spot").await.unwrap();

    let actioned = list_with_moderation(&state, "reporter-rep-spot").await;
    assert_eq!(actioned.len(), 1);
    let notice = outcome_of(&actioned, REPORT_OUTCOME_KIND);
    assert_eq!(notice.outcome.as_deref(), Some("actioned"));
    assert_eq!(notice.target_type.as_deref(), Some("spot"));
    assert_eq!(notice.reference.as_deref(), Some("rep-spot"));
    assert_eq!(notice.preview.as_deref(), Some(CAPTION));
    let serialized = serde_json::to_string(&actioned).unwrap();
    for leaked in ["\"author\"", "Ala", OPERATOR_NOTE, SECRET_REASON] {
        assert!(
            !serialized.contains(leaked),
            "{leaked} leaked: {serialized}"
        );
    }

    let dismissed = list_with_moderation(&state, "reporter-rep-reply").await;
    assert_eq!(
        outcome_of(&dismissed, REPORT_OUTCOME_KIND)
            .outcome
            .as_deref(),
        Some("dismissed")
    );
    assert_eq!(
        outcome_of(
            &list_with_moderation(&state, "reporter-rep-spot-2").await,
            REPORT_OUTCOME_KIND
        )
        .outcome
        .as_deref(),
        Some("actioned"),
        "another open report on the hidden post is actioned too"
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn deleting_accounts_clears_report_explanations_and_stale_outcomes() {
    let state = report_state().await;
    let _ = report(
        &state,
        Some("Wyjaśnienie z imieniem Jana Testowego."),
        true,
        Some(true),
    )
    .await
    .unwrap();
    let report_id: String = sqlx::query_scalar("SELECT id FROM reports")
        .fetch_one(&state.db)
        .await
        .unwrap();
    sqlx::query("UPDATE reports SET status = 'reviewing'")
        .execute(&state.db)
        .await
        .unwrap();
    dismiss(&state, &report_id).await;
    assert_eq!(list_with_moderation(&state, "reporter").await.len(), 1);
    let export =
        export_current_user_data(State(state.clone()), Extension(UserId("reporter".into())))
            .await
            .unwrap();
    assert_eq!(
        export.0["reports"][0]["details"],
        "Wyjaśnienie z imieniem Jana Testowego."
    );
    assert_eq!(export.0["reports"][0]["illegal"], true);

    let _ = delete_current_user_data(State(state.clone()), Extension(UserId("author".into())))
        .await
        .unwrap();
    let left: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM notifications WHERE kind = 'report_outcome'")
            .fetch_one(&state.db)
            .await
            .unwrap();
    assert_eq!(left, 0, "a removed report takes its outcome notice along");
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_reporter_who_leaves_keeps_no_explanation_in_open_reports() {
    let state = report_state().await;
    let _ = report(&state, Some("Opis od osoby, która odchodzi."), false, None)
        .await
        .unwrap();
    let _ = delete_current_user_data(State(state.clone()), Extension(UserId("reporter".into())))
        .await
        .unwrap();
    let (reporter, details): (String, Option<String>) =
        sqlx::query_as("SELECT reporter_user_id, details FROM reports")
            .fetch_one(&state.db)
            .await
            .unwrap();
    assert!(reporter.starts_with("deleted-reporter:"));
    assert_eq!(details, None);
}
