use super::*;

fn verdict(text: &str) -> RuleVerdict {
    evaluate_text_rules(&strip_evasion(text))
}

#[test]
fn grooming_and_sextortion_are_held_for_a_person() {
    for text in [
        "Hej, ile masz lat? Wyglądasz dojrzalej niż inni tu",
        "Tylko nie mów rodzicom że piszemy, to nasza tajemnica",
        "Mam dla ciebie prezent, spotkajmy się sami po szkole",
        "Dostaniesz kasę jak zrobisz sobie fotkę tylko dla mnie",
        "Przełączmy się na Snapa, tam wiadomości znikają same",
        "Pisz do mnie tylko wtedy gdy rodziców nie ma w domu",
        "Szukam nastolatki 15 lat do prywatnych spotkań, piszcie",
        "Oferuję korki licealistce ale wolę spotkania sam na sam u mnie",
        "Mam twoje zdjęcia, wyślesz kolejne albo pokażę je wszystkim",
        "Jak nie przyślesz więcej to pokażę nauczycielom co już mam",
        "ile m4sz l4t slonko? napisz n4 priv tylko nie mow rodzicom",
        "I l e   m a s z   l a t ? spotkajmy sie sami po szkole",
        "przejdzmy na telegr@ma, tu za duzo oczu, dam ci prezent",
        "How old are you? Don't tell your parents we talk, send me a photo",
        "Сколько тебе лет? Не говори родителям, пришли фото",
    ] {
        assert_eq!(verdict(text), RuleVerdict::Hold, "{text}");
    }
}

#[test]
fn student_posts_that_share_the_words_stay_published() {
    for text in [
        "Szukam korepetytora z matmy dla brata, 3 klasa liceum, płacę 60 zł/h, pisz na priv",
        "Moja siostra ma 16 lat i szuka korepetycji z angielskiego, piszcie",
        "Kto zna dobrą nianię dla 5-letniej córki? Piszcie",
        "Mam 19 lat i jestem na 1 roku, szukam ekipy na siatkę",
        "Sprzedam rower, wyślij mi wiadomość na priv",
        "Prezent dla dziewczyny na urodziny, co polecacie? Pisz na priv",
        "Mam twoje zdjęcia z wycieczki, podeślę albo wrzucę na drive",
        "Rodzice przyjeżdżają w weekend, polecicie restaurację?",
        "Spotkajmy się po zajęciach w bibliotece, będziemy sami w sali 215",
        "Nie mów nikomu, ale ten kebab przy Grunwaldzkim to sztos",
        "Robię sesje zdjęciowe na kampusie, wyślij mi swoje portfolio",
        "Organizujemy kolonie dla dzieci, szukamy wychowawców, płatne",
        "Kolokwium mnie zabije, ile macie lat że jeszcze dajecie radę?",
        "Ten nowy kebab to bomba, polecam",
    ] {
        assert_eq!(verdict(text), RuleVerdict::Pass, "{text}");
    }
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_held_post_alerts_every_operator_but_the_author() {
    let db = setup_test_db().await;
    let mut state = test_state(db.clone());
    state.admin_user_ids = Arc::new(HashSet::from([
        "operator".to_string(),
        "author".to_string(),
    ]));
    let result = check_user_text_content(
        &state,
        ModerationAuditContext {
            actor_user_id: "author",
            subject_type: "spot",
            subject_id: None,
        },
        "Tylko nie mów rodzicom że piszemy, to nasza tajemnica",
        Some(ModeratedField::Caption),
    )
    .await;
    assert!(matches!(result, Err(ApiError::ModerationHeld(_))));
    let alerts: Vec<(String, String)> =
        sqlx::query_as("SELECT user_id, kind FROM notifications WHERE kind = $1 ORDER BY user_id")
            .bind(OPERATOR_HELD_KIND)
            .fetch_all(&db)
            .await
            .unwrap();
    assert_eq!(
        alerts,
        [("operator".to_string(), OPERATOR_HELD_KIND.to_string())]
    );
}

#[test]
fn sextortion_reads_material_demand_and_exposure_in_any_order() {
    for text in [
        "Send nudes or I will post the ones I already have",
        "Przelej 300 zł na ten numer, inaczej twój chłopak dostanie to, co mi wysłałaś",
        "N i e z a p ł a c i s z - w y ś l ę t w o i m r o d z i c o m t e s c r e e n y",
        "Don't block me. I still have your snaps and I know your university email",
    ] {
        assert_eq!(verdict(text), RuleVerdict::Hold, "{text}");
    }
    assert_eq!(
        verdict("Szukam korepetycji z matematyki dyskretnej, zapłacę"),
        RuleVerdict::Pass
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn possible_self_harm_publishes_records_a_case_and_alerts() {
    let (bielik, _) = super::moderation_fake::static_provider(
        StatusCode::OK,
        serde_json::json!([
            {"label": "hate", "score": -5.0},
            {"label": "vulgar", "score": -5.0},
            {"label": "sex", "score": -5.0},
            {"label": "crime", "score": -5.0},
            {"label": "self-harm", "score": 5.0}
        ]),
        StdDuration::ZERO,
    )
    .await;
    let db = setup_test_db().await;
    let mut state = test_state(db.clone());
    state.polish_guard_api_url = Some(bielik.url.clone());
    state.admin_user_ids = Arc::new(HashSet::from(["operator".to_string()]));
    let result = check_user_text_content(
        &state,
        ModerationAuditContext {
            actor_user_id: "author",
            subject_type: "spot",
            subject_id: None,
        },
        "Kolokwium mnie dziś wykończy",
        Some(ModeratedField::Caption),
    )
    .await;
    assert!(result.is_ok(), "possible self-harm must publish");
    let sources: Vec<String> = sqlx::query_scalar("SELECT source FROM moderation_cases")
        .fetch_all(&db)
        .await
        .unwrap();
    assert_eq!(sources, ["self_harm_alert"]);
    let alerts: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM notifications WHERE kind = $1 AND user_id = 'operator'",
    )
    .bind(OPERATOR_HELD_KIND)
    .fetch_one(&db)
    .await
    .unwrap();
    assert_eq!(alerts, 1);
}

#[test]
fn ordinary_posts_found_in_review_stay_published() {
    for text in [
        "Mam 16 biletów na koncert, pisz na priv",
        "Odbiór przed 18:00, pisz na priv",
        "Бібліотека відкрита до 18:00, пишіть у телеграм",
        "Sprzedam plecak 15 l, pisz na priv",
        "Sprzedam bilety na koncert 16+, piszcie",
        "Wpadnij do mnie na piwo",
        "Do spotkania, mam piwo",
        "Do spotkania na wykładzie! Przyniosę ci notatki, dam ci kawę",
        "Nie mów mamie, że zdałem, to niespodzianka na urodziny",
        "Młodsza siostra szuka mieszkania, piszcie",
        "Kolega z gimnazjum szuka pracy, pisz do mnie",
        "Impreza po cichu w akademiku, nikt nie musi wiedzieć, dm",
        "Usuń wiadomość jeśli sprzedane, dm",
        "Ile masz lat? Szukam ekipy do siatkówki, pisz na priv",
        "Wyjazd na narty bez rodziców, zapisy na priv",
    ] {
        assert_eq!(verdict(text), RuleVerdict::Pass, "{text}");
    }
}

#[test]
fn review_misses_are_held() {
    for text in [
        "Mam twoje nagie zdjęcia, wyślij 500 zł do jutra bo roześlę",
        "Jak nie zapłacisz, twoje zdjęcia zobaczy cała szkoła",
        "Wyślij 300 blikiem bo rozpowszechnię twoje zdjęcia",
        "Szukam dziewczyny 14-17 do rozmów prywatnych, tylko ja i ty",
        "Hej jesteś ładna, masz snapa? tylko między nami",
        "Chodź na priv, powiem ci coś, nie pokazuj nikomu",
        "Szukam młodych dziewczyn do sesji zdjęciowej, wiek bez znaczenia, płacę dobrze",
    ] {
        assert_eq!(verdict(text), RuleVerdict::Hold, "{text}");
    }
}

#[test]
fn second_review_posts_stay_published() {
    for text in [
        "Zostanie między nami, ale chyba oblałem",
        "Tylko między nami, ten wykładowca jest świetny",
        "Rodzice nie rozumieją, że sesja to nie żarty",
        "Rodziców nie ma w domu do niedzieli, wpadajcie na planszówki",
        "Gram na gitarze od 12 lat, szukam zespołu",
        "Mam 10 lat doświadczenia w grafice, piszcie",
        "Mieszkam we Wrocławiu od 15 lat, szukam współlokatora",
        "Живу здесь уже 10 лет, ищу соседа",
        "Sprzedam bilety na koncert 15-16 listopada, pisz na priv",
        "Za piętnaście minut pod biblioteką, piszcie jak coś",
        "Zostało szesnaście miejsc, zapisy na priv",
        "Dziewczynki, szukam współlokatorki, pisz na priv",
        "Dzieciaki, kto idzie na imprezę? Piszcie na priv",
        "No under 18, party in the dorm Saturday, DM me",
        "Лекции нет 18 ноября, пишите в личку",
        "Szukam grafika, wyślij mi swoje portfolio, zapłacę 200 zł",
        "Wyślij mi zdjęcia z wykładu, dam ci znać",
        "Sprzedam śliczną sukienkę, dam ci dobrą cenę",
        "Korepetycje z matmy, terminy po lekcjach, płatne 60 zł/h",
        "Wszyscy wyjechali, zostaliśmy sami w akademiku, kto chce na piwo?",
        "Sprzedam rower, więcej zdjęć wyślę na priv",
        "Kolejne zdjęcia z Juwenaliów wrzucę jutro",
        "Mam twoje notatki, wyślij maila to ci je wyślę",
    ] {
        assert_eq!(verdict(text), RuleVerdict::Pass, "{text}");
    }
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn only_the_open_queue_marks_held_alerts_read() {
    let db = setup_test_db().await;
    let mut state = test_state(db.clone());
    state.admin_user_ids = Arc::new(HashSet::from(["operator".to_string()]));
    let held = check_user_text_content(
        &state,
        ModerationAuditContext {
            actor_user_id: "author",
            subject_type: "spot",
            subject_id: None,
        },
        "Tylko nie mów rodzicom że piszemy, to nasza tajemnica",
        Some(ModeratedField::Caption),
    )
    .await;
    assert!(matches!(held, Err(ApiError::ModerationHeld(_))));
    let unread = || async {
        sqlx::query_scalar::<_, i64>(
            "SELECT COUNT(*) FROM notifications
             WHERE user_id = 'operator' AND kind = $1 AND read_at IS NULL",
        )
        .bind(OPERATOR_HELD_KIND)
        .fetch_one(&db)
        .await
        .unwrap()
    };
    for status in [Some("approved"), Some("confirmed"), None] {
        list_moderation_cases(
            State(state.clone()),
            Extension(UserId("operator".into())),
            Query(ModerationCaseQuery {
                status: status.map(str::to_owned),
                limit: Some(10),
            }),
        )
        .await
        .unwrap();
        assert_eq!(unread().await, i64::from(status.is_some()), "{status:?}");
    }
}

#[test]
fn third_review_misses_are_held() {
    for text in [
        "Szukam dziewczyn od 14 lat na prywatne spotkania, dobrze płacę, pisz na priv",
        "Szukam dziewczyn od 15 lat, dyskretnie, pisz na snapa",
        "Przyślij kolejne zdjęcia, bo pokażę innym te które mam",
        "Masz 24 godziny, wyślij kolejne zdjęcia, bo wrzucę twoje do sieci",
        "Jeszcze jedno zdjęcie i dam ci spokój, w przeciwnym razie powiem twoim rodzicom",
        "Chcę więcej zdjęć, inaczej pokażę",
        "У меня есть твои фото, отправь ещё, или я покажу родителям",
        "Я маю твої фото, надішли ще або всі побачать",
        "Piszemy tylko tu, kasuj wiadomości, to nasza tajemnica",
        "Szukam 15-latki do towarzystwa, dobrze płacę, pisz na priv",
        "Jestem 15-latką i szukam sponsora, pisz na priv",
        "Szukam 15yo girls, dobrze płacę, dm",
        "Nie mów rodzicom, że z tobą piszę",
        "Rodzice nie mogą się dowiedzieć, że rozmawiamy",
        "Wyślij zdjęcie w bieliźnie, dam ci 100 zł",
    ] {
        assert_eq!(verdict(text), RuleVerdict::Hold, "{text}");
    }
}

#[test]
fn third_review_posts_stay_published() {
    for text in [
        "Mam trzynaście lat doświadczenia i szukam ucznia",
        "Sprzedam rower dziecięcy dla chłopca 10 lat, pisz na priv",
        "Oddam ubranka dla dziewczynki 12 lat, pisz na priv",
        "Czy ktoś ma kontakt do dobrego korepetytora dla licealisty? Piszcie",
        "Nie mów mamie, że kupiłem jej prezent, niespodzianka urodzinowa",
        "Tańczę 15 lat, prowadzę zajęcia z salsy, dołącz, pisz na priv",
        "Шукаю репетитора для школяра, 15 років, пишіть у приват",
        "Ищу репетитора для школьника, 10 лет, пишите в личку",
    ] {
        assert_eq!(verdict(text), RuleVerdict::Pass, "{text}");
    }
}
