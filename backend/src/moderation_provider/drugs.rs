use super::child_safety::unleet;
use super::rules::{contains_any, fold_for_rules, words_of};

// Folded stems (no Polish diacritics) that name a drug or a prescription
// medicine and little else.
const DRUGS: &[&str] = &[
    "mefedron",
    "klefedron",
    "amfetamin",
    "metamfetamin",
    "kokain",
    "heroin",
    "marihuan",
    "haszysz",
    "ekstazy",
    "extasy",
    "ecstasy",
    "fentanyl",
    "ketamin",
    "dopalacz",
    "zielsko",
    "xanax",
    "tramadol",
    "tramal",
    "oksykod",
    "oxycod",
    "klonazep",
    "clonazep",
    "relanium",
    "adderall",
    "medikinet",
];
// Whole words: as stems they would match "mefisto" or "amfiteatr".
const DRUG_WORDS: &[&str] = &[
    "mdma", "lsd", "amfa", "amfe", "amfy", "mefa", "mefe", "mefy", "3cmc", "4cmc", "4mmc", "weed",
    "ganja", "gandzia", "gandzie",
];
const DRUG_PHRASES: &[&str] = &["3-cmc", "4-cmc", "4-mmc", "3 cmc", "4 cmc", "4 mmc"];
// Slang that is also an ordinary word (a crystal, a hash, lemongrass), so it
// needs two signs of a sale. Whole words; "zioła" (herbs) is left out on purpose.
const SLANG: &[&str] = &[
    "krysztal",
    "krysztalu",
    "krysztalki",
    "krysztalek",
    "haszyk",
    "trawka",
    "trawke",
    "trawki",
    "ziolo",
    "hasz",
    "haszu",
    "koks",
    "koksu",
    "piguly",
];
// A word must start with the sign: "blik" is also inside "publikacja" and
// "kupie" inside "odkupienia".
const SALE: &[&str] = &[
    "sprzedam",
    "sprzedaje",
    "sprzedaz",
    "kupie",
    "dowoz",
    "cennik",
    "telegram",
    "paczkomat",
    "blik",
    "dyskret",
    "zalatwi",
    "hurt",
    "wysylk",
    "priv",
    "wickr",
];
const SALE_PHRASES: &[&str] = &["na stanie", "za gram"];
const WEAK_SALE: &[&str] = &[
    "24h", "tanio", "cena", "cenie", "ceny", "dostaw", "odbior", "towar", "jakosc", "signal",
];
const WEAK_SALE_PHRASES: &[&str] = &["24/7", "od reki"];
const NOT_DRUGS: &[&str] = &["trawka cytrynow", "trawki cytrynow", "trawke cytrynow"];

/// A dealer's ad. The guard scored "KRSZTAŁ DOWÓZ 24/7 BLIK PACZKOMAT" 0.02 on
/// crime (production, 2026-11-10) and the judge that knows drug trade runs on a
/// PC that may be off, so a person decides. A drug name needs one sign of a
/// sale and slang needs two: a lecture about marijuana, a pizza with delivery
/// and a crystal at a mineral fair stay published.
pub(crate) fn offers_drugs(text: &str) -> bool {
    let folded = fold_for_rules(text);
    if contains_any(&folded, NOT_DRUGS) {
        return false;
    }
    let leet = unleet(&folded);
    let words = words_of(&folded);
    let any_word = |test: &dyn Fn(&str) -> bool| {
        words.iter().copied().any(test) || words_of(&leet).into_iter().any(test)
    };
    let signs = |starts: &[&str], phrases: &[&str]| {
        starts
            .iter()
            .filter(|sign| words.iter().any(|word| word.starts_with(**sign)))
            .count()
            + phrases
                .iter()
                .filter(|phrase| folded.contains(**phrase))
                .count()
    };
    let sale = signs(SALE, SALE_PHRASES);
    let weak = signs(WEAK_SALE, WEAK_SALE_PHRASES);
    let drug = contains_any(&folded, DRUG_PHRASES)
        || any_word(&|word| {
            DRUG_WORDS.contains(&word) || DRUGS.iter().any(|stem| starts_like(word, stem))
        });
    let slang = any_word(&|word| SLANG.iter().any(|name| is_like(word, name)));
    (drug && (sale >= 1 || weak >= 2)) || (slang && sale >= 2)
}

/// The word starts with the stem, give or take one typo in a long stem.
fn starts_like(word: &str, stem: &str) -> bool {
    if word.starts_with(stem) {
        return true;
    }
    let letters: Vec<char> = word.chars().collect();
    let length = stem.chars().count();
    length >= 7
        && (length - 1..=length + 1)
            .any(|end| end <= letters.len() && inner_typo(&letters[..end], stem))
}

fn is_like(word: &str, name: &str) -> bool {
    word == name
        || (name.chars().count() >= 7 && inner_typo(&word.chars().collect::<Vec<_>>(), name))
}

/// A typo inside the word, with the first and the last letter intact: "bielsko"
/// is not "zielsko" and "dopalać" is not "dopalacz".
fn inner_typo(word: &[char], name: &str) -> bool {
    word.first() == name.chars().next().as_ref()
        && word.last() == name.chars().last().as_ref()
        && one_edit_apart(word, name)
}

/// One letter missing, added or swapped for another: "krsztal" for "krysztal".
fn one_edit_apart(word: &[char], other: &str) -> bool {
    let other: Vec<char> = other.chars().collect();
    let (short, long) = if word.len() <= other.len() {
        (word, other.as_slice())
    } else {
        (other.as_slice(), word)
    };
    if long.len() - short.len() > 1 {
        return false;
    }
    let same = short
        .iter()
        .zip(long)
        .take_while(|(left, right)| left == right)
        .count();
    if long.len() == short.len() {
        short[same..].iter().skip(1).eq(long[same..].iter().skip(1))
    } else {
        short[same..] == long[same + 1..]
    }
}
