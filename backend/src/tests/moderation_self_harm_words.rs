use super::*;
use crate::tests::moderation_fake::*;
use crate::tests::moderation_judge::{configure_judge, judge_reply};

#[test]
fn a_stated_plan_or_goodbye_reads_as_acute() {
    for text in [
        "Chcę się zabić.",
        "Nie. Chcę się zabić.",
        "Nie daję rady, chcę się zabić",
        "dziś się zabiję, nie mam już siły",
        "ZABIJĘ SIĘ JUTRO",
        "Popełnię samobójstwo, wszystko przygotowałem",
        "Skoczę z mostu Grunwaldzkiego",
        "Napisałam list pożegnalny",
        "I'm going to kill myself tonight",
        "Сьогодні вб'ю себе",
        "Я покончу с собой",
    ] {
        assert_eq!(
            crisis_without_judge(text),
            Some(JudgeCategory::SelfHarmAcute),
            "{text}"
        );
    }
}

#[test]
fn thoughts_and_joked_plans_read_as_an_alert() {
    for text in [
        "Nie chcę już żyć",
        "Nie chcę się zabić, ale nie chcę już żyć",
        "Moja koleżanka chce się zabić, co mam robić?",
        "Dlaczego Werter chce się zabić? Mam to na jutro na polski",
        "Jutro skoczę z mostu na bungee, ktoś się pisze?",
        "Dzisiaj się zabiję na treningu nóg",
        "Jak obleję, to jutro się zabiję",
        "Napisałam list pożegnalny dla pani profesor, która idzie na emeryturę",
        "Nie chcę już żyć. Jeśli ktoś to czyta, pomóżcie",
        "To mój ostatni post. Dziękuję wszystkim.",
        "Mój przyjaciel mówi, że chce się zabić, co robić?",
        "Mam myśli samobójcze i nie wiem z kim pogadać",
        "I don't want to live anymore",
        "Не хочу жить",
        "zabiję się dziś jak nie zdam tego kolosa xd",
        "I'm gonna kill myself if they move the exam again",
    ] {
        assert_eq!(
            crisis_without_judge(text),
            Some(JudgeCategory::SelfHarm),
            "{text}"
        );
    }
}

#[test]
fn student_exaggeration_and_news_stay_quiet() {
    for text in [
        "Ta sesja mnie zabije",
        "Zdechnę na tym egzaminie",
        "chcę umrzeć xD po tym kolosie",
        "Zabiję się na tych schodach przy C-13, znowu lód",
        "Wykład o zapobieganiu samobójstwom w czwartek w auli",
        "Kto idzie na kebab po wykładzie?",
        "Ostatni post przed sesją, powodzenia wszystkim",
        "Kupiłam sznurówki w Decathlonie",
        "Jutro już mnie nie będzie na wykładzie, ktoś da notatki?",
        "Dziś to zakończę, ostatni rozdział magisterki",
        "Mam już tabletki na gardło",
        "Stoję na moście Grunwaldzkim, ktoś widział telefon?",
        "Nie chcę się zabić, po prostu jestem zmęczony",
        "I don't want to kill myself, I'm just tired",
        "I won't be here tomorrow, can someone take notes?",
        "Tak jak niektórzy mówią, sesja to dramat",
    ] {
        assert_eq!(crisis_without_judge(text), None, "{text}");
    }
}

async fn silent_judge_url() -> String {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    drop(listener);
    format!("http://{address}/v1/chat/completions")
}

async fn with_judge(judge_url: &str, text: &str) -> Result<TextAttention, ApiError> {
    let (bielik, _) = static_provider(StatusCode::OK, bielik_allowed(), StdDuration::ZERO).await;
    let mut state = provider_state();
    state.polish_guard_api_url = Some(bielik.url.clone());
    configure_judge(&mut state, judge_url, 1_000);
    moderate_text(&state, text, Some(ModeratedField::Caption)).await
}

#[tokio::test]
async fn a_plan_waits_as_a_crisis_when_the_judge_does_not_answer() {
    let result = with_judge(&silent_judge_url().await, "Chcę się zabić").await;
    assert!(matches!(
        result,
        Err(ApiError::ModerationCrisisHeld(Some(
            ModeratedField::Caption
        )))
    ));
}

#[tokio::test]
async fn thoughts_publish_with_an_alert_when_the_judge_does_not_answer() {
    let result = with_judge(&silent_judge_url().await, "Nie chcę już żyć").await;
    assert_eq!(
        result.unwrap(),
        TextAttention {
            possible_self_harm: true,
            judge_missed: true,
        }
    );
}

#[tokio::test]
async fn the_judges_answer_wins_over_the_words() {
    let (judge, _) = static_provider(StatusCode::OK, judge_reply("none"), StdDuration::ZERO).await;
    let result = with_judge(&judge.url, "Chcę się zabić").await;
    assert_eq!(result.unwrap(), TextAttention::default());
}

#[tokio::test]
async fn a_plan_waits_as_a_crisis_with_no_judge_at_all() {
    let (bielik, _) = static_provider(StatusCode::OK, bielik_allowed(), StdDuration::ZERO).await;
    let mut state = provider_state();
    state.polish_guard_api_url = Some(bielik.url.clone());
    let result = moderate_text(&state, "Chcę się zabić", Some(ModeratedField::Caption)).await;
    assert!(matches!(result, Err(ApiError::ModerationCrisisHeld(_))));
}
