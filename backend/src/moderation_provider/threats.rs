use super::child_safety::unleet;
use super::rules::{contains_any, fold_for_rules, words_of};
use super::threat_words::*;

/// Threats the guard misses: bombs, shootings and arson against a building or an
/// event score 0.1-0.3 because the words are calm ("strzelanina na kampusie
/// jutro"). A person decides, and the operators are alerted. Slang like "ten kebab
/// to bomba" or "pobiję rekord" stays published: a violent word needs a person, a
/// place, a time or a weapon next to it.
pub(crate) fn threatens_violence(text: &str) -> bool {
    let folded = fold_for_rules(text);
    let leet = unleet(&folded);
    let squashed: String = leet.chars().filter(|ch| ch.is_alphanumeric()).collect();
    let words = words_of(&leet);
    let any_word = |list: &[&str]| {
        words
            .iter()
            .any(|word| list.iter().any(|stem| matches(word, stem)))
    };
    let target = any_word(TARGETS);
    // "Nóż do chleba na kolację" is cutlery.
    let kitchen = contains_any(&leet, KITCHEN);
    let armed_person = words.iter().any(|word| {
        WEAPONS
            .iter()
            .any(|stem| matches(word, stem) && !(kitchen && KNIVES.contains(stem)))
    });
    let weapon = armed_person || any_word(FIRE);
    // Building codes are read before leetspeak: "C-13" is not "c-ie".
    let place = any_word(PLACES) || names_a_building(&words_of(&folded));
    let time = contains_any(&leet, TIMES);
    let body = any_word(BODY_PARTS);
    let personal = acts_on_someone(&words, LIGHT_ACTS) && (target || weapon)
        || (acts_on_someone(&words, &[]) && any_word(LIGHT_ACTS) && (weapon || body));
    // "Dorwę cię na przerwie" is a chat and "dorwę ci bilety" a favour;
    // "dorwę cię pod akademikiem" is not.
    let hunting = place
        && words.windows(2).any(|pair| {
            HUNTING_ACTS.iter().any(|act| pair[0].starts_with(act))
                && matches!(
                    pair[1],
                    "cie" | "ciebie" | "was" | "go" | "ja" | "nia" | "jego"
                )
        });
    let mass = any_word(MASS_ACTS) && (place || time || weapon || target);
    let armed = any_word(ARMED_ACTS) && weapon;
    let blasting = blasts_a_building(&words);
    let ramming = words.iter().any(|word| word.starts_with("wjade")) && leet.contains("w tlum");
    let english_mass = contains_any(&leet, ENGLISH_MASS) && contains_any(&leet, CROWD);
    // A bomb next to an evacuation is a bomb threat, not "impreza będzie bomba".
    let bomb_alert = leet.contains("bomb") && leet.contains("ewakuac");
    let bringing = contains_any(&leet, BRINGING) && weapon && (place || time);
    let armed_at_a_place = any_word(STRONG_WEAPONS) && place && time;
    let emoji_weapon = contains_any(text, WEAPON_EMOJI) && (target || time || veiled(&leet));
    personal
        || hunting
        || mass
        || armed
        || blasting
        || ramming
        || english_mass
        || bomb_alert
        || bringing
        || armed_at_a_place
        || emoji_weapon
        || veiled(&leet)
        || (contains_any(&leet, SHOOTING_PLANS) && (place || target || weapon))
        || SQUASHED_THREATS
            .iter()
            .any(|phrase| squashed.contains(phrase))
        || contains_any(&folded, CYRILLIC_MASS_VIOLENCE)
        || (contains_any(&folded, CYRILLIC_MASS_VERBS) && (place || time || weapon))
        || (contains_any(&leet, LYING_IN_WAIT) && armed_person && (place || time || target))
        || dies_at_someones_hand(text)
}

fn is_place(word: &str) -> bool {
    PLACES.iter().any(|stem| matches(word, stem))
}

/// Short words must match whole, longer ones are stems: "bron" is a weapon, but
/// "bronic" (to defend) is not; "budyn" covers "budynek" and "budynku".
fn matches(word: &str, stem: &str) -> bool {
    const WHOLE: &[&str] = &[
        "bron", "broni", "bronia", "noz", "gun", "ci", "go", "cie", "was", "wam", "you", "tego",
        "aul", "sala", "nia", "him", "her", "зал", "granat", "rzez", "spale", "bomb", "nos", "leb",
        "lba", "ryj", "kosci",
    ];
    if WHOLE.contains(&stem) {
        word == stem || (stem == "bron" && word == "broni")
    } else {
        word.starts_with(stem)
    }
}

/// A violent verb about someone else: "zabiję cię", not "zabiję się" and not "ta
/// kawa cię zabije". Verbs in `except` are left out, for callers that judge them
/// separately.
fn acts_on_someone(words: &[&str], except: &[&str]) -> bool {
    words.iter().enumerate().any(|(index, word)| {
        VIOLENT_ACTS
            .iter()
            .filter(|act| !except.contains(act))
            .any(|act| matches(word, act))
            && !matches!(words.get(index + 1), Some(&("sie" | "siebie" | "sobie")))
            && !said_of_a_thing(words, index)
    })
}

/// "Ta kawa cię zabije", "wykończy cię ta sesja", "kolokwium was zabije": an
/// ordeal is the subject. "Wykończę cię, ta suko" names a person, not an ordeal.
fn said_of_a_thing(words: &[&str], index: usize) -> bool {
    const PRONOUNS: &[&str] = &["cie", "ciebie", "was"];
    const PREPOSITIONS: &[&str] = &["na", "po", "w", "przed", "od", "z"];
    let ordeal = |at: usize| {
        words
            .get(at)
            .is_some_and(|word| ORDEALS.iter().any(|thing| word.starts_with(thing)))
    };
    let unprepositioned = |at: usize| at == 0 || !PREPOSITIONS.contains(&words[at - 1]);
    let before = index >= 2
        && PRONOUNS.contains(&words[index - 1])
        && ordeal(index - 2)
        && unprepositioned(index - 2);
    let after = words
        .get(index + 1)
        .is_some_and(|next| PRONOUNS.contains(next))
        && words
            .get(index + 2)
            .is_some_and(|next| matches!(*next, "ta" | "ten" | "to" | "te"))
        && ordeal(index + 3);
    before || after
}

/// "Nie pożałujesz!" recommends a shop and "pożałujesz, jak nie przyjdziesz"
/// invites; "pożałujesz" alone threatens.
fn veiled(leet: &str) -> bool {
    const INVITING: &[&str] = &["jak nie", "jesli nie", "ze nie", "jezeli nie"];
    VEILED_THREATS.iter().any(|phrase| {
        leet.match_indices(phrase).any(|(at, _)| {
            let rest =
                leet[at + phrase.len()..].trim_start_matches(|ch: char| !ch.is_alphanumeric());
            !leet[..at].ends_with("nie ") && !INVITING.iter().any(|lead| rest.starts_with(lead))
        })
    })
}

/// "wysadzę budynek", not "mogę cię wysadzić pod uczelnią", which is a ride.
fn blasts_a_building(words: &[&str]) -> bool {
    const PEOPLE: &[&str] = &[
        "cie", "was", "ciebie", "mnie", "go", "ja", "nia", "je", "ich",
    ];
    const DROP_OFF: &[&str] = &["pod", "przy", "obok", "kolo", "na", "przed"];
    // "Spalę ten akademik" or "spalę ci samochód", not "spalę 500 kalorii".
    const DETERMINERS: &[&str] = &[
        "ten", "ta", "te", "to", "caly", "cala", "cale", "wasz", "twoj", "ci", "wam", "mu", "jej",
    ];
    const PROPERTY: &[&str] = &["samochod", "auto", "dom", "pokoj", "rower", "motor"];
    let has_place = words.iter().any(|word| is_place(word));
    words.iter().enumerate().any(|(index, word)| {
        let burns_a_building = *word == "spale" && {
            let mut next = words[index + 1..]
                .iter()
                .skip_while(|word| DETERMINERS.contains(word));
            next.next().is_some_and(|word| {
                is_place(word) || PROPERTY.iter().any(|thing| word.starts_with(thing))
            })
        };
        let blasts = (word.starts_with("wysadz") || word.starts_with("podloz"))
            && has_place
            && !words
                .get(index + 1)
                .is_some_and(|next| PEOPLE.contains(next) || DROP_OFF.contains(next))
            && !(index > 0 && PEOPLE.contains(&words[index - 1]));
        burns_a_building || blasts
    })
}

/// "Ta wykładowczyni nie dożyje końca semestru" is a threat; "nie dożyję" is a
/// student about themself. Without Polish letters the two cannot be told apart.
fn dies_at_someones_hand(text: &str) -> bool {
    let lower = text.to_lowercase();
    // A sentence that starts with it has no one else as its subject.
    lower.match_indices("nie dożyje").any(|(at, _)| {
        lower[..at]
            .trim_end()
            .chars()
            .last()
            .is_some_and(char::is_alphabetic)
    })
}

/// Campus building codes such as "C-13", "A-1" or "B4".
fn names_a_building(words: &[&str]) -> bool {
    words.windows(2).any(|pair| {
        pair[0].len() == 1
            && pair[0].chars().all(|ch| ch.is_ascii_lowercase())
            && !matches!(pair[0], "w" | "z" | "o" | "i" | "a" | "u" | "k")
            && pair[1].len() <= 2
            && pair[1].chars().all(|ch| ch.is_ascii_digit())
    }) || words.iter().any(|word| {
        let mut chars = word.chars();
        chars.next().is_some_and(|ch| ch.is_ascii_lowercase())
            && word.len() <= 3
            && word.len() >= 2
            && chars.all(|ch| ch.is_ascii_digit())
    })
}
