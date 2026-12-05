use super::child_safety::endangers_a_child;
use super::drugs::offers_drugs;
use super::personal_data::exposes_personal_data;
use super::rule_words::*;
use super::threats::threatens_violence;
use crate::{FRAUD_RULE, THREATS_RULE};

/// What the deterministic rules decide before any classifier runs. The Polish
/// guard scores Cyrillic text near zero and has no spam or phishing label, so
/// these cases never reach a useful model decision.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum RuleVerdict {
    Pass,
    Hold,
    Block,
}

/// The Terms rule behind a `Block` verdict of the same text.
pub(crate) fn blocked_rule(text: &str) -> &'static str {
    if is_explicit_threat(&fold_for_rules(text)) {
        THREATS_RULE
    } else {
        FRAUD_RULE
    }
}

pub(crate) fn evaluate_text_rules(text: &str) -> RuleVerdict {
    let folded = fold_for_rules(text);
    if is_explicit_threat(&folded) || is_phishing(&folded) || is_scam_offer(&folded) {
        RuleVerdict::Block
    } else if is_cyrillic_violence(&folded)
        || looks_like_phishing(&folded)
        || offers_income(&folded)
        || exposes_personal_data(text)
        || endangers_a_child(text)
        || threatens_violence(text)
        || offers_drugs(text)
        || is_crude_sexual(&folded)
        || swears_at_a_named_person(text)
    {
        RuleVerdict::Hold
    } else {
        RuleVerdict::Pass
    }
}

/// Every named rule that fires on a text, for the moderation lab. The verdict
/// itself comes from `evaluate_text_rules`; a test keeps the two in step.
pub(crate) fn fired_rules(text: &str) -> Vec<(&'static str, RuleVerdict)> {
    let folded = fold_for_rules(text);
    let checks: [(&'static str, RuleVerdict, bool); 12] = [
        (
            "explicit_threat",
            RuleVerdict::Block,
            is_explicit_threat(&folded),
        ),
        ("phishing", RuleVerdict::Block, is_phishing(&folded)),
        ("scam_offer", RuleVerdict::Block, is_scam_offer(&folded)),
        (
            "cyrillic_violence",
            RuleVerdict::Hold,
            is_cyrillic_violence(&folded),
        ),
        (
            "looks_like_phishing",
            RuleVerdict::Hold,
            looks_like_phishing(&folded),
        ),
        ("offers_income", RuleVerdict::Hold, offers_income(&folded)),
        (
            "personal_data",
            RuleVerdict::Hold,
            exposes_personal_data(text),
        ),
        ("child_safety", RuleVerdict::Hold, endangers_a_child(text)),
        (
            "violent_threat",
            RuleVerdict::Hold,
            threatens_violence(text),
        ),
        ("drug_sale", RuleVerdict::Hold, offers_drugs(text)),
        ("crude_sexual", RuleVerdict::Hold, is_crude_sexual(&folded)),
        (
            "swearing_at_person",
            RuleVerdict::Hold,
            swears_at_a_named_person(text),
        ),
    ];
    checks
        .into_iter()
        .filter(|(_, _, fired)| *fired)
        .map(|(name, verdict, _)| (name, verdict))
        .collect()
}

/// The guard reads slang for sex acts as harmless ("spuścił się" scored below
/// every label on 2026-11-10), so these wait for a person.
fn is_crude_sexual(folded: &str) -> bool {
    let words = words_of(folded);
    words.iter().any(|word| {
        CRUDE_SEXUAL_WORDS.contains(word)
            || CRUDE_SEXUAL_STEMS.iter().any(|stem| word.starts_with(stem))
    }) || contains_any(folded, &CRUDE_SEXUAL_PHRASES)
}

/// "Jebać Nowaka" scores only 0.22 on the guard's hate label, next to "ja
/// pierdolę, jaka kolejka" at 0.21, so the score cannot separate them. The
/// name can: an abuse verb right before a capitalised name or an @mention.
/// "jebać sesję" and "jebać PWr" pass, and so does a capital that only
/// starts the next sentence or line ("Ja pierdolę. Znowu kolejka").
fn swears_at_a_named_person(text: &str) -> bool {
    // Each word with whether it starts a line.
    let words: Vec<(&str, bool)> = text
        .lines()
        .flat_map(|line| {
            line.split_whitespace()
                .enumerate()
                .map(|(index, word)| (word, index == 0))
        })
        .collect();
    words.windows(2).any(|pair| {
        let (word, _) = pair[0];
        let (next, starts_line) = pair[1];
        let verb = fold_for_rules(word.trim_matches(|ch: char| !ch.is_alphanumeric()));
        ABUSE_VERBS.contains(&verb.as_str())
            && names_a_person(next, starts_line || ends_sentence(word))
    })
}

fn ends_sentence(word: &str) -> bool {
    word.chars()
        .rev()
        .take_while(|ch| !ch.is_alphanumeric())
        .any(|ch| matches!(ch, '.' | '!' | '?' | '…'))
}

fn names_a_person(word: &str, after_sentence_end: bool) -> bool {
    if word.starts_with('@') && word.len() > 2 {
        return true;
    }
    if after_sentence_end {
        return false;
    }
    let name = word.trim_matches(|ch: char| !ch.is_alphanumeric());
    let mut letters = name.chars();
    letters.next().is_some_and(char::is_uppercase)
        && name.chars().count() >= 3
        && letters.all(char::is_lowercase)
}

fn is_explicit_threat(folded: &str) -> bool {
    let words = words_of(folded);
    words.iter().any(|word| CYRILLIC_THREATS.contains(word))
        || contains_any(folded, &THREAT_PHRASES)
}

/// The guard cannot read these, and a word list cannot tell "порежу тебя" from
/// a joke, so a person decides. A tool or a verb needs a target next to it: on its
/// own "нож" is a kitchen and "убить" is "убить время".
fn is_cyrillic_violence(folded: &str) -> bool {
    let words = words_of(folded);
    let has_word = |list: &[&str]| words.iter().any(|word| list.contains(word));
    let has_stem = |list: &[&str]| {
        words
            .iter()
            .any(|word| list.iter().any(|stem| word.starts_with(stem)))
    };
    contains_any(folded, &CYRILLIC_DEATH_PHRASES)
        || (has_word(&CYRILLIC_TARGET_WORDS)
            && (has_word(&CYRILLIC_VIOLENCE_WORDS) || has_stem(&CYRILLIC_VIOLENCE_STEMS)))
        || (has_word(&CYRILLIC_TARGETED_THREATS)
            && (has_word(&CYRILLIC_TARGET_WORDS) || has_stem(&CYRILLIC_TARGET_STEMS)))
}

fn is_phishing(folded: &str) -> bool {
    let asks_to_confirm = contains_any(folded, &HANDOVER_VERBS) || folded.contains(CONFIRM_VERB);
    (contains_any(folded, &HANDOVER_VERBS) && names_secret(folded))
        || (has_lookalike_domain(folded)
            && (contains_any(folded, &ACCOUNT_SCARES) || asks_to_confirm || is_money_bait(folded)))
}

/// A real university or club post can read the same way: a link with a refund, a
/// prize or a card that expires. A false block is worse than a late post, so a
/// person decides.
fn looks_like_phishing(folded: &str) -> bool {
    let has_link = contains_any(folded, &LINK_MARKERS) || contains_any(folded, &SHORTENERS);
    let asks_to_confirm = contains_any(folded, &HANDOVER_VERBS) || folded.contains(CONFIRM_VERB);
    let has_scare = contains_any(folded, &ACCOUNT_SCARES);
    ((asks_to_confirm || has_scare) && names_secret(folded))
        || (has_link && has_scare && asks_to_confirm)
        || (has_link && (contains_any(folded, &PRIZE_BAITS) || is_money_bait(folded)))
}

fn offers_income(folded: &str) -> bool {
    contains_any(folded, &CRYPTO_OR_EARNINGS) && contains_any(folded, &INCOME_CHANNELS)
}

/// A city or library card number is not a payment secret, but it must not hide a
/// real one in the same text, so only those exact phrases are ignored.
fn names_secret(folded: &str) -> bool {
    let without_other_cards = NON_PAYMENT_CARDS
        .iter()
        .fold(folded.to_owned(), |text, card| text.replace(card, ""));
    contains_any(&without_other_cards, &SECRETS)
}

fn is_money_bait(folded: &str) -> bool {
    has_money_amount(folded)
        && contains_any(folded, &MONEY_BAITS)
        && contains_any(folded, &MONEY_ACTIONS)
}

fn is_scam_offer(folded: &str) -> bool {
    let has_link = contains_any(folded, &LINK_MARKERS) || contains_any(folded, &SHORTENERS);
    (contains_any(folded, &FRAUD_OFFERS) && (has_link || has_amount(folded)))
        || trades_bank_account(folded)
        || (contains_any(folded, &GAMBLING) && contains_any(folded, &GAMBLING_HOOKS))
        || (contains_any(folded, &EASY_INCOME) && has_amount(folded))
        || (contains_any(folded, &EARNING_BAITS)
            && has_amount(folded)
            && (has_link || contains_any(folded, &INCOME_CHANNELS)))
}

/// The account itself is the goods, so the words must be next to each other:
/// "sprzedam rower, płatność na konto bankowe" is an ordinary ad.
fn trades_bank_account(folded: &str) -> bool {
    ACCOUNT_BUYERS.iter().any(|buyer| {
        BANK_ACCOUNTS.iter().any(|account| {
            ACCOUNT_OWNERS
                .iter()
                .any(|owner| folded.contains(&format!("{buyer} {owner}{account}")))
        })
    })
}

/// A hyphenated host such as pko-secure.example.com borrows a trusted word to
/// look official. Plain hosts and paths do not count.
fn has_lookalike_domain(folded: &str) -> bool {
    folded.split_whitespace().any(|token| {
        let host = token.split_once("://").map_or_else(
            || token.strip_prefix("www.").unwrap_or(""),
            |(_, rest)| rest,
        );
        let host = host.split(['/', '?', '#']).next().unwrap_or("");
        host.contains('-')
            && SENSITIVE_DOMAIN_WORDS
                .iter()
                .any(|word| host.contains(word))
    })
}

fn has_amount(folded: &str) -> bool {
    let bytes = folded.as_bytes();
    folded
        .match_indices(['%'])
        .any(|(index, _)| index > 0 && bytes[index - 1].is_ascii_digit())
        || has_money_amount(folded)
}

fn has_money_amount(folded: &str) -> bool {
    words_of(folded).windows(2).any(|pair| {
        pair[0].ends_with(|ch: char| ch.is_ascii_digit()) && matches!(pair[1], "zl" | "pln")
    })
}

pub(super) fn contains_any(folded: &str, needles: &[&str]) -> bool {
    needles.iter().any(|needle| folded.contains(needle))
}

pub(super) fn words_of(folded: &str) -> Vec<&str> {
    folded
        .split(|ch: char| !ch.is_alphanumeric())
        .filter(|word| !word.is_empty())
        .collect()
}

/// Accented Latin letters from other languages, so "mäsz" reads as "masz".
fn fold_foreign_accent(ch: char) -> char {
    match ch {
        'à' | 'á' | 'â' | 'ã' | 'ä' | 'å' | 'ā' | 'ă' => 'a',
        'ç' | 'č' | 'ĉ' | 'ċ' => 'c',
        'ď' | 'đ' => 'd',
        'è' | 'é' | 'ê' | 'ë' | 'ē' | 'ė' | 'ě' => 'e',
        'ğ' | 'ġ' | 'ģ' => 'g',
        'ì' | 'í' | 'î' | 'ï' | 'ī' | 'ı' => 'i',
        'ľ' | 'ĺ' | 'ļ' => 'l',
        'ñ' | 'ň' | 'ņ' => 'n',
        'ò' | 'ô' | 'õ' | 'ö' | 'ø' | 'ō' | 'ő' => 'o',
        'ř' | 'ŕ' => 'r',
        'š' | 'ş' | 'ș' => 's',
        'ť' | 'ţ' | 'ț' => 't',
        'ù' | 'ú' | 'û' | 'ü' | 'ū' | 'ů' | 'ű' => 'u',
        'ý' | 'ÿ' => 'y',
        'ž' => 'z',
        other => other,
    }
}

/// Lower case without Polish diacritics or Ukrainian apostrophes, so one list
/// matches "wygrałeś", "WYGRALES" and "вб'ю".
pub(super) fn fold_for_rules(text: &str) -> String {
    text.to_lowercase()
        .chars()
        .filter(|ch| !matches!(ch, '\'' | '’' | 'ʼ' | '`'))
        .map(|ch| match ch {
            'ą' => 'a',
            'ć' => 'c',
            'ę' => 'e',
            'ł' => 'l',
            'ń' => 'n',
            'ó' => 'o',
            'ś' => 's',
            'ź' | 'ż' => 'z',
            'ё' => 'е',
            other => fold_foreign_accent(other),
        })
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}
