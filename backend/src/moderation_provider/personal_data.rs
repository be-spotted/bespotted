use super::rules::{contains_any, fold_for_rules, words_of};

const PHONE_DIGITS: usize = 9;
const PESEL_DIGITS: usize = 11;
const PESEL_WEIGHTS: [u32; 10] = [1, 3, 7, 9, 1, 3, 7, 9, 1, 3];
const STREET_MARKERS: [&str; 13] = [
    "ul", "ulica", "ulicy", "al", "aleja", "alei", "aleje", "os", "osiedle", "osiedlu", "pl",
    "plac", "placu",
];
const STREET_NUMBER_WINDOW: usize = 4;
// "na osiedlu od 3 lat" or "na osiedlu, ma 2 koty" has a number but names no street.
const NOT_A_STREET_NAME: [&str; 32] = [
    "od", "do", "przez", "za", "po", "na", "w", "z", "i", "a", "o", "ok", "ma", "mam", "mamy",
    "maja", "jest", "sa", "byl", "byla", "bylo", "juz", "tylko", "tam", "tu", "ze", "bo", "ale",
    "jak", "np", "okolo", "prawie",
];
const DOXXING_INTENT: [&str; 14] = [
    "dzwoncie do niego",
    "dzwoncie do niej",
    "zadzwoncie do niego",
    "zadzwoncie do niej",
    "zadzwoncie jej",
    "zadzwoncie mu",
    "dzwonic do niego",
    "dzwonic do niej",
    "piszcie do niego",
    "piszcie do niej",
    "numer do niego",
    "numer do niej",
    "numer tej",
    "numer tego",
];
const ADDRESS_OWNER_WORD: &str = "mieszka";
// First person: the author is sharing their own contact, not someone else's.
const OWN_CONTACT: [&str; 18] = [
    "jestem",
    "my number",
    "my phone",
    "call me",
    "contact me",
    "lost my",
    "do mnie",
    "do nas",
    "moj numer",
    "moj telefon",
    "zgubilem",
    "zgubilam",
    "znalazlem",
    "znalazlam",
    "sprzedam",
    "oddam",
    "wynajme",
    "kupie",
];
const NOT_A_NAME: [&str; 74] = [
    "czesc",
    "hej",
    "witam",
    "witajcie",
    "wszystkim",
    "dzien",
    "dobry",
    "samorzad",
    "samorzadu",
    "kolo",
    "wydzial",
    "dziekanat",
    "kuchnia",
    "bar",
    "restauracja",
    "kawiarnia",
    "szkola",
    "wroclaw",
    "wroclawiu",
    "krzyki",
    "krzykach",
    "biskupin",
    "olbin",
    "nadodrze",
    "grunwald",
    "na",
    "w",
    "we",
    "przy",
    "pod",
    "nad",
    "obok",
    "kolo",
    "do",
    "od",
    "z",
    "ze",
    "u",
    "ul",
    "al",
    "pl",
    "os",
    "oto",
    "to",
    "plac",
    "placu",
    "rondo",
    "rondzie",
    "rynek",
    "rynku",
    "park",
    "parku",
    "most",
    "moscie",
    "wyspa",
    "wyspie",
    "galeria",
    "galerii",
    "dworzec",
    "dworcu",
    "politechnika",
    "politechniki",
    "uniwersytet",
    "uniwersytetu",
    "biblioteka",
    "biblioteki",
    "bibliotece",
    "biblioteke",
    "akademik",
    "akademiku",
    "budynek",
    "budynku",
    "klub",
    "klubie",
];

/// True for text that exposes someone: a national ID, a full name next to a way
/// to reach them, or a street address next to words that tie it to a person. A
/// phone number or an address alone stays allowed: posts on a map need them, and a
/// name next to an address is more often a place than a person.
pub(crate) fn exposes_personal_data(text: &str) -> bool {
    let folded = fold_for_rules(text);
    let numbers = digit_runs(text);
    let has_phone = numbers.iter().any(|digits| is_phone(digits));
    let has_address = has_street_address(&folded);
    let has_email = text.split_whitespace().any(is_email);
    let has_name = has_full_name(text);
    let has_intent = contains_any(&folded, &DOXXING_INTENT);
    let own_contact = contains_any(&folded, &OWN_CONTACT);
    numbers.iter().any(|digits| is_pesel(digits))
        || (has_name && has_phone && !own_contact)
        || ((has_phone || has_email) && has_intent && !own_contact)
        || (has_address && words_of(&folded).contains(&ADDRESS_OWNER_WORD))
        || (has_address && has_name && has_intent)
}

fn digit_runs(text: &str) -> Vec<String> {
    let mut runs = Vec::new();
    let mut current = String::new();
    let mut after_separator = false;
    for ch in text.chars() {
        if ch.is_ascii_digit() {
            current.push(ch);
            after_separator = false;
        } else if matches!(ch, ' ' | '-' | '.') && !current.is_empty() && !after_separator {
            after_separator = true;
        } else if !current.is_empty() {
            runs.push(std::mem::take(&mut current));
            after_separator = false;
        }
    }
    if !current.is_empty() {
        runs.push(current);
    }
    runs
}

/// Case text outlives the post, so a national ID is not kept in it. An operator
/// still sees why the post was held.
pub(crate) fn mask_national_ids(text: &str) -> String {
    let chars: Vec<char> = text.chars().collect();
    let mut masked = String::with_capacity(text.len());
    let mut index = 0;
    while index < chars.len() {
        if !chars[index].is_ascii_digit() {
            masked.push(chars[index]);
            index += 1;
            continue;
        }
        let mut digits = String::new();
        let mut cursor = index;
        let mut end = index;
        while cursor < chars.len() {
            if chars[cursor].is_ascii_digit() {
                digits.push(chars[cursor]);
                cursor += 1;
                end = cursor;
            } else if matches!(chars[cursor], ' ' | '-' | '.')
                && chars.get(cursor + 1).is_some_and(char::is_ascii_digit)
            {
                cursor += 1;
            } else {
                break;
            }
        }
        if is_pesel(&digits) {
            masked.push_str("[PESEL]");
        } else {
            masked.extend(&chars[index..end]);
        }
        index = end;
    }
    masked
}

fn is_phone(digits: &str) -> bool {
    let national = digits
        .strip_prefix("0048")
        .or_else(|| {
            (digits.len() == PHONE_DIGITS + 2)
                .then(|| digits.strip_prefix("48"))
                .flatten()
        })
        .unwrap_or(digits);
    national.len() == PHONE_DIGITS
}

fn is_pesel(digits: &str) -> bool {
    if digits.len() != PESEL_DIGITS || digits.starts_with("48") {
        return false;
    }
    let values: Vec<u32> = digits.chars().filter_map(|ch| ch.to_digit(10)).collect();
    let month = values[2] * 10 + values[3];
    let day = values[4] * 10 + values[5];
    let sum: u32 = values
        .iter()
        .zip(PESEL_WEIGHTS)
        .map(|(value, weight)| value * weight)
        .sum();
    matches!(month, 1..=12 | 21..=32 | 41..=52 | 61..=72 | 81..=92)
        && (1..=31).contains(&day)
        && (10 - sum % 10) % 10 == values[10]
}

fn is_email(token: &str) -> bool {
    token
        .split_once('@')
        .is_some_and(|(local, domain)| !local.is_empty() && domain.contains('.'))
}

fn has_street_address(folded: &str) -> bool {
    let words = words_of(folded);
    words.iter().enumerate().any(|(index, word)| {
        STREET_MARKERS.contains(word) && names_a_numbered_street(&words[index + 1..])
    })
}

fn names_a_numbered_street(after_marker: &[&str]) -> bool {
    let mut named = false;
    for word in after_marker.iter().take(STREET_NUMBER_WINDOW) {
        if word.starts_with(|ch: char| ch.is_ascii_digit()) {
            if named {
                return true;
            }
        } else if !NOT_A_STREET_NAME.contains(word) {
            named = true;
        }
    }
    false
}

fn has_full_name(text: &str) -> bool {
    let tokens: Vec<&str> = text.split_whitespace().collect();
    tokens.windows(2).any(|pair| {
        pair[0].ends_with(|ch: char| ch.is_alphabetic())
            && is_name_token(pair[0])
            && is_name_token(pair[1])
    })
}

fn is_name_token(token: &str) -> bool {
    let word = token.trim_matches(|ch: char| !ch.is_alphabetic());
    let letters = word.chars().count();
    let mut chars = word.chars();
    let starts_upper = chars.next().is_some_and(char::is_uppercase);
    let is_acronym = letters <= 4 && word.chars().all(char::is_uppercase);
    starts_upper
        && letters >= 2
        && !is_acronym
        && word.chars().all(|ch| ch.is_alphabetic() || ch == '-')
        && !NOT_A_NAME.contains(&fold_for_rules(word).as_str())
}
