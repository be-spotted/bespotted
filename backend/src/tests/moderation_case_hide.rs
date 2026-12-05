use super::*;
use crate::tests::duplicate_submit::{spot_fields, submit_reply, submit_spot};
use crate::tests::moderation_model_alert::{judged_state, open_model_alert};
use axum::body::to_bytes;

async fn body_json(response: Response) -> Value {
    let bytes = to_bytes(response.into_body(), 256 * 1024).await.unwrap();
    serde_json::from_slice(&bytes).unwrap()
}

async fn alert_state(category: &str) -> (AppState, impl Sized) {
    let (state, fakes) = judged_state(setup_test_db().await, category).await;
    for user in ["author", "replier"] {
        seed_user_profile(&state.db, user, user).await;
        seed_current_legal_acceptance(&state.db, user).await;
    }
    (state, fakes)
}

async fn case_for(state: &AppState, subject_type: &str) -> Value {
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
    body_json(response)
        .await
        .as_array()
        .unwrap()
        .iter()
        .find(|case| case["subjectType"] == subject_type)
        .cloned()
        .unwrap_or_else(|| panic!("no {subject_type} case"))
}

async fn claim(state: &AppState, case_id: &str) {
    review_moderation_case(
        State(state.clone()),
        Extension(UserId("operator".into())),
        Path(case_id.to_owned()),
        Json(ReviewModerationCaseInput {
            status: "reviewing".into(),
            note: None,
        }),
    )
    .await
    .unwrap();
}

async fn hide(state: &AppState, case_id: &str, notify: Option<bool>) -> Result<Value, ApiError> {
    let response = hide_moderation_case_target(
        State(state.clone()),
        Extension(UserId("operator".into())),
        Path(case_id.to_owned()),
        Json(HideCaseTargetInput {
            note: Some("Groźba wobec osoby".into()),
            notify_author: notify,
            rule: Some("threats_harassment".into()),
            legal_basis: None,
        }),
    )
    .await?;
    Ok(body_json(response).await)
}

async fn hidden_notices(db: &PgPool, user: &str) -> i64 {
    sqlx::query_scalar(
        "SELECT COUNT(*) FROM notifications WHERE user_id = $1 AND kind = 'moderation_hidden'",
    )
    .bind(user)
    .fetch_one(db)
    .await
    .unwrap()
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn an_operator_hides_a_model_alert_spot_from_its_case() {
    let (state, _fakes) = alert_state("none").await;
    let caption = "Spotkajmy się po zajęciach";
    let (_, Json(spot)) = submit_spot(&state, "author", &spot_fields(caption, "52.2297"), None)
        .await
        .unwrap();
    open_model_alert(&state, "author", caption, Some(&spot.id)).await;
    let case = case_for(&state, "spot").await;
    assert_eq!(case["source"], "model_alert");
    assert_eq!(case["targetId"], spot.id.as_str());
    assert_eq!(case["targetExists"], true);
    assert_eq!(case["targetHidden"], false);
    let case_id = case["id"].as_str().unwrap();

    assert!(matches!(
        hide(&state, case_id, None).await,
        Err(ApiError::Conflict(_))
    ));
    claim(&state, case_id).await;
    let closed = hide(&state, case_id, None).await.unwrap();
    assert_eq!(closed["status"], "confirmed");
    assert_eq!(closed["targetHidden"], true);
    assert_eq!(closed["reviewerNote"], "Groźba wobec osoby");

    let (case_link, hidden_at): (Option<String>, Option<DateTime<Utc>>) = sqlx::query_as(
        "SELECT action.case_id, spot.moderation_hidden_at
         FROM spots spot
         JOIN moderation_actions action ON action.id = spot.moderation_hidden_by_action_id
         WHERE spot.id = $1",
    )
    .bind(&spot.id)
    .fetch_one(&state.db)
    .await
    .unwrap();
    assert_eq!(case_link.as_deref(), Some(case_id));
    assert!(hidden_at.is_some());
    assert_eq!(hidden_notices(&state.db, "author").await, 1);
    let notices = list_moderation_notifications(&state.db, "author", 10, false, false)
        .await
        .unwrap();
    let notice = notices[0].moderation.as_ref().unwrap();
    assert_eq!(notice.rule.as_deref(), Some("threats_harassment"));
    assert_eq!(notice.automated_detection, Some(true));

    let hidden = body_json(
        list_hidden_moderation_items(State(state.clone()), Extension(UserId("operator".into())))
            .await
            .unwrap(),
    )
    .await;
    assert_eq!(hidden[0]["targetId"], spot.id.as_str());
    assert_eq!(hidden[0]["caseSource"], "model_alert");
    assert_eq!(hidden[0]["reportId"], Value::Null);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_self_harm_alert_reply_hides_without_telling_the_author() {
    let (state, _fakes) = alert_state("none").await;
    let (_, Json(spot)) = submit_spot(
        &state,
        "author",
        &spot_fields("Kto idzie na wykład?", "52.2297"),
        None,
    )
    .await
    .unwrap();
    let (state, _judge) = judged_state(state.db.clone(), "self_harm").await;
    let (_, Json(reply)) = submit_reply(&state, "replier", &spot.id, "Mam dość wszystkiego", None)
        .await
        .unwrap();
    let case = case_for(&state, "reply").await;
    assert_eq!(case["source"], "self_harm_alert");
    assert_eq!(case["targetId"], reply.id.as_str());
    let case_id = case["id"].as_str().unwrap();
    claim(&state, case_id).await;
    hide(&state, case_id, Some(false)).await.unwrap();

    let hidden: bool =
        sqlx::query_scalar("SELECT moderation_hidden_at IS NOT NULL FROM replies WHERE id = $1")
            .bind(&reply.id)
            .fetch_one(&state.db)
            .await
            .unwrap();
    assert!(hidden);
    assert_eq!(hidden_notices(&state.db, "replier").await, 0);
    assert!(matches!(
        hide(&state, case_id, None).await,
        Err(ApiError::Conflict(_))
    ));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_case_without_a_published_target_cannot_hide() {
    let (state, _fakes) = alert_state("none").await;
    sqlx::query(
        "INSERT INTO moderation_cases
            (id, actor_user_id, subject_type, content, content_hash, source, status)
         VALUES ('blocked', 'author', 'spot', 'Tekst', md5('a') || md5('a'),
                 'automatic_block', 'reviewing')",
    )
    .execute(&state.db)
    .await
    .unwrap();
    assert!(matches!(
        hide(&state, "blocked", None).await,
        Err(ApiError::Conflict(_))
    ));
    assert!(matches!(
        hide(&state, "missing", None).await,
        Err(ApiError::NotFound(_))
    ));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn an_edit_that_alerts_links_its_case_to_the_edited_spot() {
    let (state, _fakes) = alert_state("none").await;
    let (_, Json(spot)) = submit_spot(&state, "author", &spot_fields("Opis A", "52.2297"), None)
        .await
        .unwrap();
    let (state, _judge) = judged_state(state.db.clone(), "self_harm").await;
    let _ = update_spot(
        State(state.clone()),
        Extension(UserId("author".to_owned())),
        Path(spot.id.clone()),
        Json(SpotUpdate {
            caption: "Opis B".into(),
            topics: String::new(),
            is_meetup: false,
            meetup_at: None,
            meetup_starts_at: None,
            ttl_hours: Some(24),
            visibility: "public".into(),
        }),
    )
    .await
    .unwrap();
    let case = case_for(&state, "spot").await;
    assert_eq!(case["targetId"], spot.id.as_str());
    assert_eq!(case["subjectId"], spot.id.as_str());
}

#[test]
fn a_hide_needs_a_known_rule_and_illegal_content_needs_a_legal_basis() {
    assert!(matches!(
        normalize_hide_ground(None, None),
        Err(ApiError::BadRequest(_))
    ));
    assert!(matches!(
        normalize_hide_ground(Some("rude".into()), None),
        Err(ApiError::BadRequest(_))
    ));
    assert!(matches!(
        normalize_hide_ground(Some("illegal_content".into()), Some("  ".into())),
        Err(ApiError::BadRequest(_))
    ));
    assert!(matches!(
        normalize_hide_ground(Some("illegal_content".into()), Some("a\nb".into())),
        Err(ApiError::BadRequest(_))
    ));
    let spam = normalize_hide_ground(Some(" SPAM ".into()), Some("ignored".into())).unwrap();
    assert_eq!(spam.rule, "spam");
    assert_eq!(spam.legal_basis, None);
    let illegal = normalize_hide_ground(
        Some("illegal_content".into()),
        Some(" art. 190 kk, groźba karalna ".into()),
    )
    .unwrap();
    assert_eq!(
        illegal.legal_basis.as_deref(),
        Some("art. 190 kk, groźba karalna")
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_case_hide_without_a_rule_changes_nothing() {
    let (state, _fakes) = alert_state("none").await;
    let (_, Json(spot)) = submit_spot(&state, "author", &spot_fields("Opis A", "52.2297"), None)
        .await
        .unwrap();
    open_model_alert(&state, "author", "Opis A", Some(&spot.id)).await;
    let case_id = case_for(&state, "spot").await["id"]
        .as_str()
        .unwrap()
        .to_owned();
    claim(&state, &case_id).await;
    let refused = hide_moderation_case_target(
        State(state.clone()),
        Extension(UserId("operator".into())),
        Path(case_id.clone()),
        Json(HideCaseTargetInput {
            note: Some("Bez zasady".into()),
            notify_author: None,
            rule: None,
            legal_basis: None,
        }),
    )
    .await;
    assert!(matches!(refused, Err(ApiError::BadRequest(_))));
    let hidden: bool =
        sqlx::query_scalar("SELECT moderation_hidden_at IS NOT NULL FROM spots WHERE id = $1")
            .bind(&spot.id)
            .fetch_one(&state.db)
            .await
            .unwrap();
    assert!(!hidden);
}
