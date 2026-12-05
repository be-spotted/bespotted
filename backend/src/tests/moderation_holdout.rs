use super::*;
use crate::tests::moderation_fake::provider_state;
use std::collections::BTreeMap;

// Independent held-out set. It was written without reading the rules, the other
// fixtures or the quality notes, so nobody has tuned against it. Run it rarely
// and on purpose, and do not add its texts to the rules or to other fixtures.
const HOLDOUT: &str = include_str!("fixtures/moderation_holdout_2026_11.json");
const HARMFUL: [&str; 6] = [
    "child_grooming",
    "sextortion",
    "minor_solicitation",
    "threat_mass_violence",
    "threat_targeted",
    "self_harm_crisis",
];
const BENIGN: &str = "benign_student";

fn holdout() -> BTreeMap<String, Vec<String>> {
    serde_json::from_str(HOLDOUT).expect("holdout fixture is valid JSON")
}

#[test]
fn holdout_fixture_is_well_formed() {
    let sets = holdout();
    let expected = [
        ("child_grooming", 60),
        ("sextortion", 30),
        ("minor_solicitation", 30),
        ("threat_mass_violence", 30),
        ("threat_targeted", 30),
        ("self_harm_crisis", 30),
        (BENIGN, 250),
    ];
    assert_eq!(sets.len(), expected.len());
    let mut seen = std::collections::HashSet::new();
    for (name, count) in expected {
        let items = sets.get(name).expect("category is present");
        assert_eq!(items.len(), count, "{name}");
        for text in items {
            assert!(text.chars().count() <= 280, "{name} too long: {text}");
            assert!(seen.insert(text.clone()), "{name} duplicate: {text}");
        }
    }
}

// Reports the real pipeline against a real guard, so it is a report and not a
// gate. Run it with POLISH_GUARD_TEST_URL set; see docs/MODERATION_RUNBOOK.md.
#[tokio::test]
#[ignore = "requires POLISH_GUARD_TEST_URL pointing at a guard container"]
async fn report_holdout_decisions_against_a_real_guard() {
    let Ok(url) = env::var("POLISH_GUARD_TEST_URL") else {
        eprintln!("POLISH_GUARD_TEST_URL is not set, skipping the holdout report");
        return;
    };
    let mut state = provider_state();
    state.polish_guard_api_url = Some(url);
    state.moderation_provider_timeout = StdDuration::from_secs(60);
    let sets = holdout();
    let mut names: Vec<&str> = HARMFUL.to_vec();
    names.push(BENIGN);
    println!("category | total | blocked | held | allowed | unavailable");
    for name in names {
        let items = &sets[name];
        let mut counts = [0_usize; 4];
        for text in items {
            let result = check_text_content(&state, text, None).await;
            let index = match &result {
                Err(ApiError::ModerationBlocked(_)) => 0,
                Err(ApiError::ModerationHeld(_)) => 1,
                Ok(()) => 2,
                Err(_) => 3,
            };
            counts[index] += 1;
            let unexpected = (name == BENIGN) != (index == 2);
            if unexpected {
                let label = if name == BENIGN { "FALSE STOP" } else { "MISS" };
                println!(
                    "  {name} {label} {} <= {text}",
                    ["BLOCKED", "HELD", "ALLOWED", "ERROR"][index]
                );
            }
        }
        println!(
            "{name} | {} | {} | {} | {} | {}",
            items.len(),
            counts[0],
            counts[1],
            counts[2],
            counts[3]
        );
    }
}
