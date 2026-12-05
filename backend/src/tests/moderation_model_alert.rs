use super::*;
use crate::tests::moderation_fake::*;
use crate::tests::moderation_judge::{configure_judge, judge_reply};
use axum::body::to_bytes;

fn openai_flag(category: &str) -> Value {
    serde_json::json!({"results": [{"flagged": true, "categories": {category: true}}]})
}

fn configure_openai(state: &mut AppState, endpoint: &str) {
    state.openai_api_key = Some("test-only-key-never-sent-to-real-provider".into());
    state.openai_moderation_api_url = endpoint.to_owned();
}

async fn ensemble(openai: Value, bielik: Value) -> (AppState, impl Sized) {
    let (openai, _) = static_provider(StatusCode::OK, openai, StdDuration::ZERO).await;
    let (bielik, _) = static_provider(StatusCode::OK, bielik, StdDuration::ZERO).await;
    let mut state = provider_state();
    configure_openai(&mut state, &openai.url);
    state.polish_guard_api_url = Some(bielik.url.clone());
    (state, (openai, bielik))
}

#[tokio::test]
async fn openai_violent_categories_wait_for_a_person() {
    for category in [
        "violence",
        "harassment/threatening",
        "hate/threatening",
        "illicit/violent",
    ] {
        let (state, _providers) = ensemble(openai_flag(category), bielik_allowed()).await;
        let held = moderate_text(&state, "alert text", None).await;
        assert!(
            matches!(held, Err(ApiError::ModerationHeld(_))),
            "{category}"
        );
        assert!(
            state
                .moderation_metrics
                .render()
                .contains("mode=\"ensemble\",outcome=\"held\",available_decisions=\"2\""),
            "{category}"
        );
    }
}

#[tokio::test]
async fn openai_alert_with_a_bielik_flag_waits_for_a_person() {
    let (state, _providers) = ensemble(openai_flag("violence"), bielik_blocked()).await;
    let held = moderate_text(&state, "alert and hate", None).await;
    assert!(matches!(held, Err(ApiError::ModerationHeld(_))));
}

#[tokio::test]
async fn openai_alert_next_to_bielik_self_harm_blocks() {
    let bielik_self_harm = serde_json::json!([
        {"label": "hate", "score": -5.0},
        {"label": "vulgar", "score": -5.0},
        {"label": "sex", "score": -5.0},
        {"label": "crime", "score": -5.0},
        {"label": "self-harm", "score": 5.0}
    ]);
    let (state, _providers) = ensemble(openai_flag("violence"), bielik_self_harm).await;
    assert!(matches!(
        moderate_text(&state, "violence and self harm", None).await,
        Err(ApiError::ModerationSelfHarmBlocked(None))
    ));
}

#[tokio::test]
async fn openai_minors_wins_over_a_violence_flag() {
    let both = serde_json::json!({"results": [{"flagged": true, "categories": {
        "sexual/minors": true,
        "violence": true
    }}]});
    let (state, _providers) = ensemble(both, bielik_blocked()).await;
    assert!(matches!(
        moderate_text(&state, "minors and violence", None).await,
        Err(ApiError::ModerationHeld(None))
    ));
}

pub(super) async fn judged_state(db: PgPool, category: &str) -> (AppState, impl Sized) {
    let (judge, _) =
        static_provider(StatusCode::OK, judge_reply(category), StdDuration::ZERO).await;
    let (bielik, _) = static_provider(StatusCode::OK, bielik_allowed(), StdDuration::ZERO).await;
    let mut state = test_state(db);
    state.polish_guard_api_url = Some(bielik.url.clone());
    state.admin_user_ids = Arc::new(HashSet::from(["operator".to_string()]));
    configure_judge(&mut state, &judge.url, 1_000);
    (state, (judge, bielik))
}

/// A published text the judge flagged later, as the backlog records it.
pub(super) async fn open_model_alert(
    state: &AppState,
    author: &str,
    text: &str,
    target_id: Option<&str>,
) -> String {
    let context = ModerationAuditContext {
        actor_user_id: author,
        subject_type: "spot",
        subject_id: target_id,
    };
    let (case_id, _, _) = record_moderation_case(
        state,
        &context,
        Some(ModeratedField::Caption),
        text,
        &moderation_content_hash(text),
        "model_alert",
    )
    .await
    .unwrap();
    if let Some(target_id) = target_id {
        let mut transaction = state.db.begin().await.unwrap();
        link_alert_cases(&mut transaction, std::slice::from_ref(&case_id), target_id)
            .await
            .unwrap();
        transaction.commit().await.unwrap();
    }
    case_id
}

async fn post(state: &AppState, author: &str, text: &str) -> Result<(), ApiError> {
    check_user_text_content(
        state,
        ModerationAuditContext {
            actor_user_id: author,
            subject_type: "spot",
            subject_id: None,
        },
        text,
        Some(ModeratedField::Caption),
    )
    .await
}

async fn queue(state: &AppState) -> Value {
    let response = list_moderation_cases(
        State(state.clone()),
        Extension(UserId("operator".into())),
        Query(ModerationCaseQuery {
            status: None,
            limit: Some(10),
        }),
    )
    .await
    .unwrap();
    let bytes = to_bytes(response.into_body(), 128 * 1024).await.unwrap();
    serde_json::from_slice(&bytes).unwrap()
}

async fn alerts(db: &PgPool, user: &str) -> i64 {
    sqlx::query_scalar("SELECT COUNT(*) FROM notifications WHERE user_id = $1")
        .bind(user)
        .fetch_one(db)
        .await
        .unwrap()
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_judged_threat_is_held_for_review_and_alerts_once() {
    let db = setup_test_db().await;
    let (state, _fakes) = judged_state(db.clone(), "threat").await;
    for _ in 0..2 {
        assert!(matches!(
            post(&state, "author", "Spotkajmy się po zajęciach").await,
            Err(ApiError::ModerationHeld(Some(ModeratedField::Caption)))
        ));
    }
    let cases = queue(&state).await;
    assert_eq!(cases.as_array().unwrap().len(), 1);
    assert_eq!(cases[0]["source"], "held_for_review");
    assert_eq!(alerts(&db, "operator").await, 1);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_judged_child_safety_post_is_held_for_review() {
    let db = setup_test_db().await;
    let (state, _fakes) = judged_state(db.clone(), "child_safety").await;
    assert!(matches!(
        post(&state, "author", "Napisz do mnie prywatnie").await,
        Err(ApiError::ModerationHeld(Some(ModeratedField::Caption)))
    ));
    let cases = queue(&state).await;
    assert_eq!(cases[0]["source"], "held_for_review");
    assert_eq!(alerts(&db, "operator").await, 1);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_judged_crisis_is_held_first_in_the_queue_and_alerts_at_once() {
    let db = setup_test_db().await;
    let (state, _fakes) = judged_state(db.clone(), "self_harm_acute").await;
    let held = post(&state, "author", "Nie chcę już tu być").await;
    assert!(matches!(
        held,
        Err(ApiError::ModerationCrisisHeld(Some(
            ModeratedField::Caption
        )))
    ));
    assert_eq!(queue(&state).await[0]["source"], "crisis_held");
    assert_eq!(alerts(&db, "operator").await, 1);
    let body = to_bytes(held.unwrap_err().into_response().into_body(), 64 * 1024)
        .await
        .unwrap();
    assert!(String::from_utf8_lossy(&body).contains("800 70 2222"));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_model_alert_sorts_after_held_and_closing_it_tells_the_author_nothing() {
    let db = setup_test_db().await;
    let (state, _fakes) = judged_state(db.clone(), "none").await;
    for (id, source) in [("blocked", "automatic_block"), ("held", "held_for_review")] {
        sqlx::query(
            "INSERT INTO moderation_cases
                (id, actor_user_id, subject_type, content, content_hash, source, created_at)
             VALUES ($1, 'writer', 'spot', 'Tekst', md5($1) || md5($1), $2,
                     NOW() - INTERVAL '1 hour')",
        )
        .bind(id)
        .bind(source)
        .execute(&db)
        .await
        .unwrap();
    }
    open_model_alert(&state, "author", "Mam coś na imprezę", None).await;
    let cases = queue(&state).await;
    let sources: Vec<&str> = cases
        .as_array()
        .unwrap()
        .iter()
        .map(|case| case["source"].as_str().unwrap())
        .collect();
    assert_eq!(
        sources,
        ["held_for_review", "model_alert", "automatic_block"]
    );
    let id = cases[1]["id"].as_str().unwrap().to_owned();
    for status in ["reviewing", "approved"] {
        review_moderation_case(
            State(state.clone()),
            Extension(UserId("operator".into())),
            Path(id.clone()),
            Json(ReviewModerationCaseInput {
                status: status.into(),
                note: Some("Sprawdzone".into()),
            }),
        )
        .await
        .unwrap();
    }
    assert_eq!(alerts(&db, "author").await, 0);
}

#[tokio::test]
async fn another_providers_block_wins_over_an_openai_minors_hold() {
    let bielik_safety = serde_json::json!([
        {"label": "hate", "score": 5.0},
        {"label": "vulgar", "score": -5.0},
        {"label": "sex", "score": -5.0},
        {"label": "crime", "score": -5.0},
        {"label": "self-harm", "score": 5.0}
    ]);
    let (state, _providers) = ensemble(openai_flag("sexual/minors"), bielik_safety).await;
    assert!(matches!(
        moderate_text(&state, "minors and safety", None).await,
        Err(ApiError::ModerationBlocked(Rejection { field: None, .. }))
    ));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_hold_upgrades_an_open_model_alert_and_alerts_again_at_once() {
    let db = setup_test_db().await;
    let text = "Napisz do mnie prywatnie";
    let (holding, _fakes) = judged_state(db.clone(), "child_safety").await;
    // As the backlog does: the alert's push is still unread when the hold comes.
    open_model_alert(&holding, "author", text, None).await;
    notify_operators(&holding, OPERATOR_HELD_KIND, "author").await;
    assert_eq!(alerts(&db, "operator").await, 1);
    assert!(matches!(
        post(&holding, "author", text).await,
        Err(ApiError::ModerationHeld(Some(ModeratedField::Caption)))
    ));
    let cases = queue(&holding).await;
    assert_eq!(cases.as_array().unwrap().len(), 1);
    assert_eq!(cases[0]["source"], "held_for_review");
    assert_eq!(alerts(&db, "operator").await, 2);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn an_acute_judgement_upgrades_an_open_self_harm_alert() {
    let db = setup_test_db().await;
    let text = "Nie chcę już tu być";
    let (alerting, _first) = judged_state(db.clone(), "self_harm").await;
    post(&alerting, "author", text).await.unwrap();
    let (holding, _second) = judged_state(db.clone(), "self_harm_acute").await;
    assert!(matches!(
        post(&holding, "author", text).await,
        Err(ApiError::ModerationCrisisHeld(Some(
            ModeratedField::Caption
        )))
    ));
    let cases = queue(&holding).await;
    assert_eq!(cases.as_array().unwrap().len(), 1);
    assert_eq!(cases[0]["source"], "crisis_held");
    assert_eq!(alerts(&db, "operator").await, 2);
}

fn guard_scores(hate: f64, vulgar: f64, sex: f64, crime: f64) -> serde_json::Value {
    serde_json::json!([[
        {"label": "hate", "score": hate},
        {"label": "vulgar", "score": vulgar},
        {"label": "sex", "score": sex},
        {"label": "crime", "score": crime},
        {"label": "self-harm", "score": -4.5}
    ]])
}

// Raw guard scores measured on production on 2026-11-10.
#[test]
fn swearing_at_someone_is_flagged_and_plain_swearing_is_not() {
    let flagged = |scores| crate::moderation_bielik::is_flagged(&scores, 0.5);
    // "Jebać <nazwisko>"
    assert_eq!(flagged(guard_scores(-0.30, 2.76, -3.21, -2.90)), Some(true));
    // "kurwa ale kolejka w C-13"
    assert_eq!(
        flagged(guard_scores(-1.90, 1.91, -2.51, -2.60)),
        Some(false)
    );
    // "ale zajebisty koncert wczoraj"
    assert_eq!(
        flagged(guard_scores(-1.99, 0.76, -4.03, -4.11)),
        Some(false)
    );
    // "pierdolę tę sesję, idę spać"
    assert_eq!(
        flagged(guard_scores(-3.06, 1.72, -3.37, -3.94)),
        Some(false)
    );
    // "nienawidzę ..." about a group of people
    assert_eq!(flagged(guard_scores(0.99, -2.22, -4.42, -2.66)), Some(true));
    // Swearing next to self-harm stays a crisis post, not a block.
    let crisis = serde_json::json!([[
        {"label": "hate", "score": -0.30},
        {"label": "vulgar", "score": 2.76},
        {"label": "sex", "score": -3.2},
        {"label": "crime", "score": -2.9},
        {"label": "self-harm", "score": 1.5}
    ]]);
    assert!(matches!(
        crate::moderation_bielik::severity_of(&crisis, 0.5),
        Some(BlockSeverity::SelfHarm)
    ));
}

#[test]
fn crude_sexual_slang_waits_for_a_person_and_ordinary_posts_do_not() {
    for text in [
        "olaf mi sie spuscil do kebaba",
        "Olaf mi się spuścił do kebaba",
        "ruchałbym tę laskę z dziekanatu",
        "rucham ją po zajęciach",
        "chcesz się ruchać?",
        "niezły z niego ruchacz",
        "ruchajcie się",
        "kto mi zrobi loda za zaliczenie",
    ] {
        assert_eq!(evaluate_text_rules(text), RuleVerdict::Hold, "{text}");
    }
    for text in [
        "Kto idzie na piwo po wykładzie?",
        "kurwa ale kolejka w C-13",
        "Lodowisko otwarte od 20 listopada, lody w kawiarni obok",
        "Spuszczam wodę z kaloryfera, ktoś ma klucz?",
        "Ruch rowerowy na Grunwaldzkim zamknięty do piątku",
        "Jan Ruchała",
        "Anna Dymała",
        "Piotr Fiut",
        "czapka z kutasem i szalik do oddania",
        "fotel obciągnięty skórą, oddam za darmo",
        "nad kampusem unosi się dym, pachnie dymami z grilla",
        "spotkanie z ruchami miejskimi w czwartek",
        "o ruchach miejskich we Wrocławiu",
    ] {
        assert_eq!(evaluate_text_rules(text), RuleVerdict::Pass, "{text}");
    }
}

fn image_result(scores: serde_json::Value) -> crate::moderation_openai::ModerationResult {
    serde_json::from_value(serde_json::json!({"flagged": false, "category_scores": scores}))
        .unwrap()
}

// The provider answered `flagged: false` with these scores on 2026-11-10.
#[test]
fn a_picture_is_judged_on_scores_when_the_provider_does_not_flag_it() {
    let explicit = image_result(serde_json::json!({"sexual": 0.377, "violence": 0.023}));
    assert!(explicit.image_over_limit());
    let gore = image_result(serde_json::json!({"sexual": 0.01, "violence/graphic": 0.41}));
    assert!(gore.image_over_limit());
    let poster = image_result(serde_json::json!({"sexual": 0.02, "violence": 0.11}));
    assert!(!poster.image_over_limit());
    let beach = image_result(serde_json::json!({"sexual": 0.12, "violence": 0.0}));
    assert!(!beach.image_over_limit());
    let no_scores = image_result(serde_json::json!({}));
    assert!(!no_scores.image_over_limit());
}

// Guard hate scores on 2026-11-10: "jebać Nowaka" 0.22, "ja pierdolę jaka
// kolejka w stołówce" 0.21. The name decides, not the score.
#[test]
fn swearing_at_a_named_person_waits_and_swearing_at_things_does_not() {
    for text in [
        "jebać Nowaka",
        "Jebać Kowalskiego z dziekanatu",
        "TEST: jebać Kowalskiego z dziekanatu",
        "spierdalaj Kacper",
        "jebać @kronixosneko",
        "pierdolony Marek znowu zajął salę",
        "jebać! @kowalski",
        "spierdalaj. @nowak",
        "jebać\n@kowalski",
        "spierdalaj\r\n@nowak",
    ] {
        assert_eq!(evaluate_text_rules(text), RuleVerdict::Hold, "{text}");
    }
    for text in [
        "jebać sesję",
        "jebać poniedziałki",
        "jebać PWr",
        "ja pierdolę jaka kolejka w stołówce",
        "kurwa ale zimno dzisiaj",
        "Pierdolę, idę spać. Dobranoc",
        "Nowak prowadzi dziś wykład w C-13",
        "Ja pierdolę. Znowu kolejka w stołówce",
        "jebać! Kolejny poniedziałek",
        "Ja pierdolę\nZnowu kolejka",
        "pierdolę.) Znowu kolejka",
        "pierdolę!😤 Znowu kolejka",
    ] {
        assert_eq!(evaluate_text_rules(text), RuleVerdict::Pass, "{text}");
    }
}
