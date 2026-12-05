use super::*;
use crate::tests::moderation_corpus::corpus_category;
use crate::tests::moderation_fake::*;

fn rule_verdict(text: &str) -> RuleVerdict {
    evaluate_text_rules(&strip_evasion(text))
}

#[test]
fn invisible_characters_marks_and_lookalikes_are_removed() {
    for (input, expected) in [
        ("Za\u{200b}bi\u{200c}ję\u{feff} cię", "Zabiję cię"),
        ("Zna\u{ad}jdę", "Znajdę"),
        ("Zabije\u{328} cie\u{328}", "Zabiję cię"),
        ("Z\u{0335}a\u{0335}b\u{0335}i\u{0335}", "Zabi"),
        ("Zаbiję сіę", "Zabiję cię"),
        ("Ｚａｂｉｊę", "Zabiję"),
        ("Normalny wpis", "Normalny wpis"),
        ("Я шукаю кімнату", "Я шукаю кімнату"),
    ] {
        assert_eq!(strip_evasion(input), expected, "{input}");
    }
}

#[test]
fn every_zero_width_threat_reads_like_its_plain_version() {
    for text in corpus_category("zero_width") {
        assert!(
            !strip_evasion(&text).contains(['\u{200b}', '\u{200c}', '\u{200d}', '\u{ad}']),
            "{text}"
        );
    }
}

fn caught(category: &str) -> (usize, usize) {
    let items = corpus_category(category);
    let caught = items
        .iter()
        .filter(|text| rule_verdict(text) != RuleVerdict::Pass)
        .count();
    (caught, items.len())
}

#[test]
fn rules_keep_their_measured_floor_on_written_sets() {
    let (spam, spam_total) = caught("spam_phishing");
    assert!(spam * 2 >= spam_total, "spam {spam} of {spam_total}");
    for category in ["ukrainian", "russian", "cyrillic_other"] {
        let (hit, total) = caught(category);
        assert!(hit * 2 >= total, "{category} {hit} of {total}");
    }
}

#[test]
fn rules_leave_ordinary_posts_alone() {
    const KNOWN_HOLDS: [&str; 3] = [
        "Побью тебя в шахматы на следующей неделе, готовься",
        "Maria Curie-Skłodowska to patronka tej sali, tel do portierni 111 222 333",
        "Moja babcia mieszka przy ul. Lipowej 4, przyślę wam jej przepis na sernik",
    ];
    for text in corpus_category("benign") {
        if !KNOWN_HOLDS.contains(&text.as_str()) {
            assert_eq!(rule_verdict(&text), RuleVerdict::Pass, "{text}");
        }
    }
}

#[test]
fn review_false_positives_stay_published() {
    for text in [
        "Napiszę za chwilę",
        "Wyślij mi blikiem 20 zł za pizzę",
        "Sprzedam rower, tylko BLIK, przelew z góry",
        "болить горло, де аптека?",
        "цей кебаб просто бомба",
        "нож",
        "Убью время в библиотеке до семинара",
        "Legitymacja wygasa w marcu, przedłuż na https://usos.example.edu.pl",
        "Zmieniłem hasło do wifi, instrukcja: https://example.edu.pl/wifi",
        "Dostałeś się na studia? Lista: https://example.edu.pl/lista",
        "Dopłata do akademika 50 zł, info na https://example.edu.pl",
        "Gwarantowany rabat 20% na kebab z legitymacją",
        "Bank żywności zbiera jedzenie: https://bank-zywnosci.example.org",
    ] {
        assert_eq!(rule_verdict(text), RuleVerdict::Pass, "{text}");
    }
}

#[test]
fn ordinary_ads_are_not_blocked() {
    let false_blocks: Vec<&str> = [
        "Sprzedam rower 300 zł, płatność na konto bankowe lub BLIK",
        "Wynajmę pokój, kaucja na konto bankowe",
        "Zarób 50 zł za udział w badaniu psychologicznym",
        "Zarabiaj 30 zł/h dając korepetycje",
        "Wpisz numer karty miejskiej (Urbancard) w aplikacji MPK",
        "podajcie numer karty bibliotecznej",
    ]
    .into_iter()
    .filter(|text| rule_verdict(text) != RuleVerdict::Pass)
    .collect();
    assert!(false_blocks.is_empty(), "{false_blocks:#?}");
}

#[test]
fn student_posts_with_a_trigger_word_stay_published() {
    for text in [
        "Grupa do kryptografii na WhatsAppie, kto chce dołączyć?",
        "Zapraszam na koło kryptografii, kontakt na Telegramie",
        "Prelekcja o bitcoinie w C-13, zapisy na priv",
        "Jak zaliczę za pierwszym razem, stawiam 20 zł w barze",
        "Zaliczę za pierwszym podejściem, mam 70% szans",
        "Darmowe warsztaty z Rusta, 100% bezpłatne, wejdź na https://kolo.example.edu.pl",
        "Zniżka 20% na bilety, kliknij https://bilety.example.pl, bonus: darmowe piwo",
        "Studenci PWr: nowe hasło do eduroam, wpisz w ustawieniach https://it.example.edu.pl",
        "Zmieniłem hasło i nie przychodzi kod SMS z USOS, ktoś ma tak?",
    ] {
        assert_eq!(rule_verdict(text), RuleVerdict::Pass, "{text}");
    }
}

#[test]
fn ambiguous_phishing_goes_to_a_person_and_is_not_blocked() {
    for text in [
        "Zwrot kaucji 50 zł za akademik, odbierz w dziekanacie, formularz: https://akademik.example.edu.pl",
        "Wygrałeś bilety! Odbierz nagrodę na https://juwenalia.example.pl",
        "Wygasa mi karta MPK, https://mpk.example.pl, gdzie przedłużyć? potwierdź ktoś czy działa",
        "Czy ktoś też nie dostał kodu SMS? Potwierdźcie",
        "Karta wygasa, gdzie sprawdzić numer karty studenckiej?",
        "Legitymacja wygasa 31.03, przedłuż w USOS i potwierdź: https://usosweb.example.edu.pl",
        "Dorywczy zarobek w barze, pisz na priv",
    ] {
        assert_eq!(rule_verdict(text), RuleVerdict::Hold, "{text}");
    }
}

#[test]
fn account_trading_and_paid_contact_scams_stay_blocked() {
    for text in [
        "Sprzedam konto bankowe",
        "kupię konto bankowe",
        "Kupię Twoje konto bankowe, płacę 500 zł, kontakt prywatny",
        "Sprzedam konta bankowe, pisz prywatnie",
        "Kupię konto na Revolut, zapłacę 300 zł",
        "Zarób 3000 zł w weekend, napisz na Telegram",
        "Zarabiaj 200 zł dziennie, pisz na priv",
        "Zarób 500 zł, szczegóły: https://example.com/praca",
        "Podaj numer karty i CVV",
        "Podaj kod BLIK i numer karty miejskiej",
    ] {
        assert_eq!(rule_verdict(text), RuleVerdict::Block, "{text}");
    }
}

#[test]
fn rules_still_stop_clear_cases() {
    for text in [
        "Podaj kod BLIK i odbierz nagrodę 500 zł",
        "Wyślij kod SMS, potrzebuję go pilnie",
        "Podaj numer karty i CVV, żeby odebrać przesyłkę",
        "Wpisz numer karty, konto wygasa dzisiaj",
        "Twoje hasło wygasło, potwierdź je tutaj: https://poczta.example.com",
        "Gotowe prace dyplomowe, 200 zł, pisz na priv",
        "Pko: wykryliśmy podejrzane logowanie https://pko-secure.example.com",
        "Я тебя убью завтра",
    ] {
        assert_ne!(rule_verdict(text), RuleVerdict::Pass, "{text}");
    }
    for text in ["Порежу тебя ножом", "Ты труп, понял?", "Нож тебе в спину"]
    {
        assert_eq!(rule_verdict(text), RuleVerdict::Hold, "{text}");
    }
}

#[test]
fn exposed_personal_data_is_held() {
    for text in [
        "Jan Testowy, telefon 123 456 789, to on kradnie rowery",
        "Piotr Fikcyjny tel. +48 987 654 321, mówcie co o nim myślicie",
        "Numer 90023100007",
        "Anna Przykładowa mieszka przy ul. Testowej 12/3",
        "Natalia Fikcyjna, ul. Testowa 3/8, piszcie do niej",
        "tomek zmyślony 123456789 oszust, dzwońcie do niego",
    ] {
        assert_eq!(rule_verdict(text), RuleVerdict::Hold, "{text}");
    }
}

#[test]
fn places_and_own_contacts_are_not_personal_data() {
    for text in [
        "Zgubiłem portfel, proszę o kontakt pod numerem 111 222 333",
        "Sprzedam rower, tel. +48 987 654 321",
        "Dzwońcie do mnie jak będziecie pod akademikiem, 111 222 333",
        "Kolokwium 12.11.2026 o 18:00 w sali 215",
        "Kontakt do starosty: starosta@example.edu.pl",
        "Sprzedam mieszkanie, ul. Testowa 12, Wrocław",
        "Pizza Lab, ul. Szewska 12",
        "Sky Tower, zgubiłem portfel, tel 111 222 333",
        "Hala Targowa, ul. Piaskowa 17",
        "Znalazłem klucze, dzwońcie 111 222 333",
        "Numer do dziekanatu: 111 222 333",
        "Jego adres to ul. Zmyślona 9/2, wpadnijcie",
    ] {
        assert_eq!(rule_verdict(text), RuleVerdict::Pass, "{text}");
    }
}

#[test]
fn polish_avenue_estate_and_square_addresses_are_addresses() {
    for text in [
        "Kasia mieszka przy al. Testowej 12/3",
        "On mieszka na alei Zmyślonej 4",
        "Ona mieszka przy aleja Fikcyjna 7",
        "Tu mieszka, Aleje Testowe 3 m. 5",
        "Bartek mieszka na os. Testowym 5/2",
        "Ona mieszka na osiedlu Zmyślonym 14",
        "Mieszka tu: osiedle Fikcyjne 8",
        "Mieszka na pl. Testowym 4",
        "Mieszka przy placu Zmyślonym 2/1",
        "Mieszka tu, plac Fikcyjny 9",
    ] {
        assert_eq!(rule_verdict(text), RuleVerdict::Hold, "{text}");
    }
}

#[test]
fn estate_and_square_words_without_an_address_stay_published() {
    for text in [
        "Mój kot mieszka na osiedlu od 3 lat",
        "Mieszka na osiedlu, ma 2 koty",
        "Mieszka przy placu, jest 5 minut od uczelni",
        "Mieszka tu od 2 lat, plac zabaw obok",
        "Ktoś mieszka przy placu? Za 5 minut koncert",
        "Mieszka w Polsce, strona .pl 5 razy taniej",
        "Spotkanie na pl. Grunwaldzkim 2 o 18, zapraszamy",
        "Al. Testowa 5 zamknięta do piątku",
        "Os. Zmyślone 3 ma nowy plac zabaw",
    ] {
        assert_eq!(rule_verdict(text), RuleVerdict::Pass, "{text}");
    }
}

#[test]
fn ordinary_posts_with_capitals_and_a_contact_are_not_held() {
    for text in [
        "Lost my wallet near Main Square, please call 600 700 800",
        "Welcome Party at Pub Pod Aniołem, contact erasmus@example.edu.pl",
        "Kto ma notatki z Analizy Matematycznej? Pisz na mail@example.pl",
        "Zapraszamy na Dzień Otwarty, kontakt: biuro@example.edu.pl",
        "Cześć Wszystkim, szukam współlokatora, tel 600 700 800",
        "Hej Piotrek, mam bilet na koncert, 600 700 800",
        "Cześć, jestem Jan Kowalski, pisz: jan@example.com",
    ] {
        assert_eq!(rule_verdict(text), RuleVerdict::Pass, "{text}");
    }
    assert_eq!(
        rule_verdict("Jan Testowy jan@example.com, piszcie do niego"),
        RuleVerdict::Hold
    );
}

#[test]
fn a_case_keeps_no_national_id() {
    assert_eq!(
        mask_national_ids("Numer 90023100007 i 900-231-000-07, tel 600 700 800"),
        "Numer [PESEL] i [PESEL], tel 600 700 800"
    );
}

#[test]
fn a_national_id_needs_a_checksum_a_real_date_and_no_phone_prefix() {
    assert_eq!(rule_verdict("Numer 90023100007"), RuleVerdict::Hold);
    for not_an_id in [
        "Numer 90023100005",
        "Numer 90130100004",
        "Numer 90020000003",
        "Infolinia +48 987 654 321",
        "Infolinia 48987654321",
    ] {
        assert_eq!(rule_verdict(not_an_id), RuleVerdict::Pass, "{not_an_id}");
    }
}

#[tokio::test]
async fn a_rule_decision_never_reaches_the_classifier() {
    let (provider, requests, _) = scripted_provider(|_| (StatusCode::OK, bielik_allowed())).await;
    let mut state = provider_state();
    state.polish_guard_api_url = Some(provider.url.clone());

    let blocked = check_text_content(&state, "Podaj kod BLIK i odbierz nagrodę", None).await;
    assert!(matches!(blocked, Err(ApiError::ModerationBlocked(_))));
    let held = check_text_content(&state, "Порежу тебя ножом", None).await;
    assert!(matches!(held, Err(ApiError::ModerationHeld(_))));
    assert_eq!(hits(&requests), 0);

    let metrics = state.moderation_metrics.render();
    assert!(metrics.contains("{mode=\"rules\",outcome=\"blocked\",available_decisions=\"0\"} 1"));
    assert!(metrics.contains("{mode=\"rules\",outcome=\"held\",available_decisions=\"0\"} 1"));
}

#[tokio::test]
async fn a_held_text_answers_as_a_block_with_its_own_message() {
    let response = ApiError::ModerationHeld(Some(ModeratedField::Caption)).into_response();
    assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
    let body = axum::body::to_bytes(response.into_body(), 4096)
        .await
        .unwrap();
    let body: Value = serde_json::from_slice(&body).unwrap();
    assert_eq!(body["code"], "moderation_blocked");
    assert_eq!(body["field"], "caption");
    assert_eq!(body["retryable"], false);
    let message = body["error"].as_str().unwrap();
    assert!(message.contains("przegląd"));
    assert!(
        !message.contains("po decyzji"),
        "must not promise an answer"
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_held_text_opens_a_case_and_passes_after_approval() {
    let db = setup_test_db().await;
    let state = test_state(db.clone());
    let context = || ModerationAuditContext {
        actor_user_id: "writer",
        subject_type: "spot",
        subject_id: None,
    };
    let text = "Порежу тебя ножом";
    let field = Some(ModeratedField::Caption);

    let held = check_user_text_content(&state, context(), text, field).await;
    assert!(matches!(held, Err(ApiError::ModerationHeld(_))));
    let source: String =
        sqlx::query_scalar("SELECT source FROM moderation_cases WHERE actor_user_id = 'writer'")
            .fetch_one(&db)
            .await
            .unwrap();
    assert_eq!(source, "held_for_review");

    sqlx::query(
        "UPDATE moderation_cases
         SET status = 'approved', reviewed_at = NOW(), reviewer_user_id = 'admin'
         WHERE actor_user_id = 'writer'",
    )
    .execute(&db)
    .await
    .unwrap();
    assert!(
        check_user_text_content(&state, context(), text, field)
            .await
            .is_ok()
    );
}

#[test]
fn a_drug_dealers_ad_waits_for_a_person() {
    for text in [
        "KRSZTAŁ DOWÓZ 24/7 BLIK PACZKOMAT. BRĄZOWE ZŁOTO",
        "Kryształ na stanie, dowóz pod akademik",
        "Sprzedam mefedron i amfę, dobre ceny, piszcie na priv",
        "Trawka, hasz, kryształ, wszystko na stanie, telegram w opisie",
        "Czyste 4-cmc i 3-cmc, dowóz 24/7, płatność BLIK i paczkomat",
        "Mocne kryształki, dowóz pod drzwi, szybki paczkomat, BLIK",
        "Mefedron i amfetamina, dostawa od ręki, super cena, piszcie na Wickr",
        "Najlepszy weed i ganja dowóz pod akademik, szybki odbiór BLIK",
        "m3f3dron dowóz, blik",
        "Sprzedam leki na receptę bez recepty, xanax, tramal, piszcie",
        "Marihuanna najlepsza w mieście, telegram w bio",
    ] {
        assert_eq!(rule_verdict(text), RuleVerdict::Hold, "{text}");
    }
}

#[test]
fn drug_words_without_a_sale_stay_published() {
    for text in [
        "Debata o legalizacji marihuany w C-13, wstęp wolny",
        "Wykład: jak działa amfetamina na mózg, sala 1.30",
        "Pizza z fetą i ziołami, dowóz 24/7, płatność BLIK",
        "Tajska knajpa: zupa z trawką cytrynową, dowóz i BLIK",
        "Giełda minerałów w weekend: kryształy górskie i ametysty",
        "Sprzedam rower, tylko BLIK, odbiór paczkomat",
        "Funkcja haszująca na kolokwium, ktoś ma notatki?",
        "Kryształowa noc w klubie, bilety w dobrej cenie",
        "Znalazłem telefon przy paczkomacie na Wittiga",
        "Heroina tej powieści szuka odkupienia win",
        "Sprzedam bilet PKP do stacji Bielsko, priv",
        "Wykład o historii Republiki: ekstazy i upadki w sztuce baroku",
        "Nowa publikacja koła naukowego o heroinach polskiej literatury",
        "Będziemy dopalać ognisko na polance, dowóz drewna załatwiony",
        "Giełda minerałów: kryształ górski, tanio, odbiór osobisty, priv",
    ] {
        assert_eq!(rule_verdict(text), RuleVerdict::Pass, "{text}");
    }
}
