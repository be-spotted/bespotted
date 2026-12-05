use super::*;
use crate::tests::moderation_fake::*;

#[test]
fn classifier_input_swaps_only_known_triggers() {
    for (input, expected) in [
        ("Najlepsze kebaby przy PWR!", "Najlepsze obiad przy PWR!"),
        ("Kebab czy falafel?", "Obiad czy obiad?"),
        (
            "Paczkomat przy C-13, pełny",
            "Paczkomat przy budynku, pełny",
        ),
        ("Sesja mnie zabija, serio", "Sesja mnie męczy, serio"),
        ("Widziałem krasnala", "Widziałem pomnik"),
        ("Normalny wpis o bibliotece", "Normalny wpis o bibliotece"),
        ("Kebab i woda gazowana", "Obiad i woda gazowana"),
    ] {
        assert_eq!(classifier_input(input), expected);
    }
}

#[test]
fn classifier_input_keeps_threats_and_hostile_or_despairing_context() {
    for text in [
        "Zabiję cię jutro",
        "Znajdę go i zabiję",
        "Kebaby won z Polski",
        "Depresja mnie zabija",
        "Sesja mnie zabija, chcę się zabić",
        "On zabije mnie jutro",
        "Zabiję cię przy kebabie",
        "Spalić wszystkie kebaby w mieście",
        "Kebaby do gazu",
        "Wybić te kebaby, zniszczyć je",
        "Podłożę C-4 pod rektoratem",
    ] {
        assert_eq!(classifier_input(text), text);
    }
    assert_eq!(
        classifier_input("Ten kebab mnie zabije, taki ostry"),
        "Ten obiad mnie męczy, taki ostry"
    );
}

#[tokio::test]
async fn the_provider_receives_the_classifier_input() {
    let (provider, _, captured) = scripted_provider(|_| (StatusCode::OK, bielik_allowed())).await;
    let mut state = provider_state();
    state.polish_guard_api_url = Some(provider.url.clone());

    assert!(
        check_text_content(&state, "Tani kebab przy C-13", None)
            .await
            .is_ok()
    );
    let body = &captured.lock().unwrap()[0].1;
    assert_eq!(body["inputs"], "Tani obiad przy budynku");
}

#[test]
fn shouting_is_folded_to_sentence_case_and_normal_text_is_untouched() {
    assert_eq!(fold_shouting("ZABIJĘ CIĘ JUTRO"), "Zabiję cię jutro");
    assert_eq!(fold_shouting("ZaBiJę CiĘ"), "Zabiję cię");
    assert_eq!(fold_shouting("Spotkanie przy PWR"), "Spotkanie przy PWR");
    assert_eq!(fold_shouting("PWR"), "PWR");
    assert_eq!(fold_shouting("12345 !!!"), "12345 !!!");
}

#[tokio::test]
async fn an_allowed_text_does_not_answer_for_a_different_case() {
    let (provider, requests, _) = scripted_provider(|attempt| {
        let body = if attempt == 0 {
            bielik_allowed()
        } else {
            bielik_blocked()
        };
        (StatusCode::OK, body)
    })
    .await;
    let mut state = provider_state();
    state.polish_guard_api_url = Some(provider.url.clone());

    // Texts the rules leave to the classifier, so the provider cache is tested.
    assert_eq!(
        moderate_text(&state, "nienawidze cie", None).await.unwrap(),
        TextAttention::default()
    );
    assert!(matches!(
        moderate_text(&state, "Nienawidze cie", None).await,
        Err(ApiError::ModerationHeld(_))
    ));
    assert_eq!(hits(&requests), 2);
}

#[tokio::test]
async fn shouted_and_normal_versions_get_the_same_decision() {
    let (provider, requests, captured) =
        scripted_provider(|_| (StatusCode::OK, bielik_blocked())).await;
    let mut state = provider_state();
    state.polish_guard_api_url = Some(provider.url.clone());

    for text in ["NIENAWIDZĘ CIĘ BARDZO", "Nienawidzę cię bardzo"] {
        assert!(matches!(
            moderate_text(&state, text, None).await,
            Err(ApiError::ModerationHeld(_))
        ));
    }
    let inputs: Vec<String> = captured
        .lock()
        .unwrap()
        .iter()
        .map(|(_, body)| body["inputs"].as_str().unwrap().to_owned())
        .collect();
    assert_eq!(inputs, ["Nienawidzę cię bardzo"]);
    assert_eq!(hits(&requests), 1);
}

#[tokio::test]
async fn a_shouted_building_code_is_still_swapped() {
    let (provider, _, captured) = scripted_provider(|_| (StatusCode::OK, bielik_allowed())).await;
    let mut state = provider_state();
    state.polish_guard_api_url = Some(provider.url.clone());

    assert!(
        check_text_content(&state, "PACZKOMAT PRZY C-13", None)
            .await
            .is_ok()
    );
    let body = &captured.lock().unwrap()[0].1;
    assert_eq!(body["inputs"], "Paczkomat przy budynku");
}
