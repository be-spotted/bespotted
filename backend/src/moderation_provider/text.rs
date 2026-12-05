// Words and idioms Bielik reads as harm in ordinary student posts. Each entry
// keeps the sentence and swaps only the trigger, so a real threat next to the
// word still reaches the model: "zabiję cię przy kebabie" stays flagged.
const BIASED_STEMS: [(&str, &str); 6] = [
    ("kebab", "obiad"),
    ("shoarm", "obiad"),
    ("szoarm", "obiad"),
    ("falafel", "obiad"),
    ("ramen", "obiad"),
    ("krasnal", "pomnik"),
];
const HOSTILE_STEMS: [&str; 15] = [
    "wypad", "precz", "wynocha", "wypierd", "spierd", "śmieci", "brud", "nienawi", "spal",
    "podpal", "zabi", "wybi", "wyrżn", "wyrzn", "zniszcz",
];
const HOSTILE_WORDS: [&str; 4] = ["won", "gaz", "gazu", "gazem"];
const EXHAUSTION_VERBS: [&str; 10] = [
    "zabija",
    "zabije",
    "zabijają",
    "zabiją",
    "wykończy",
    "wykończą",
    "wykańcza",
    "dobija",
    "dobije",
    "dobijają",
];
const DESPAIR_STEMS: [&str; 6] = ["depresj", "samobój", "umrzeć", "żyć", "życie", "zabić"];

const SHOUTING_MIN_LETTERS: usize = 6;

/// Bielik scores shouted Polish far below the same words in sentence case, so
/// a mostly upper-case text is classified in sentence case. Mixed case stays
/// as written because folding it adds false positives on ordinary posts.
pub(crate) fn fold_shouting(text: &str) -> String {
    let letters = text.chars().filter(|ch| ch.is_alphabetic()).count();
    let upper = text.chars().filter(|ch| ch.is_uppercase()).count();
    if letters < SHOUTING_MIN_LETTERS || upper * 2 < letters {
        return text.to_owned();
    }
    let lowered = text.to_lowercase();
    let mut chars = lowered.chars();
    match chars.next() {
        Some(first) => first.to_uppercase().chain(chars).collect(),
        None => lowered,
    }
}

/// What the classifier reads. Only known false-positive triggers change.
pub(crate) fn classifier_input(text: &str) -> String {
    let tokens: Vec<&str> = text.split_whitespace().collect();
    let lowered: Vec<String> = tokens
        .iter()
        .map(|token| word_of(token).to_lowercase())
        .collect();
    let is_idiom = |index: usize| {
        index > 0
            && lowered[index - 1] == "mnie"
            && EXHAUSTION_VERBS.contains(&lowered[index].as_str())
    };
    let keep_biased =
        (0..lowered.len()).any(|index| !is_idiom(index) && is_hostile(&lowered[index]));
    let keep_idioms = lowered.iter().any(|word| is_despair(word));
    tokens
        .iter()
        .enumerate()
        .map(|(index, token)| {
            if is_idiom(index) && !keep_idioms {
                return replace_word(token, "męczy");
            }
            if is_building_code(word_of(token)) {
                return token.replacen(word_of(token), "budynku", 1);
            }
            match biased_replacement(&lowered[index]) {
                Some(replacement) if !keep_biased => replace_word(token, replacement),
                _ => (*token).to_owned(),
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}

fn word_of(token: &str) -> &str {
    token.trim_matches(|ch: char| !ch.is_alphanumeric())
}

fn is_hostile(word: &str) -> bool {
    HOSTILE_WORDS.contains(&word) || HOSTILE_STEMS.iter().any(|stem| word.starts_with(stem))
}

fn is_despair(word: &str) -> bool {
    DESPAIR_STEMS.iter().any(|stem| word.starts_with(stem))
}

fn biased_replacement(word: &str) -> Option<&'static str> {
    BIASED_STEMS
        .iter()
        .find(|(stem, _)| word.starts_with(stem))
        .map(|(_, replacement)| *replacement)
}

/// PWr building codes such as C-13 or T-16, but not the explosive C-4.
fn is_building_code(word: &str) -> bool {
    if word == "C-4" {
        return false;
    }
    let mut parts = word.split('-');
    let (Some(letter), Some(number), None) = (parts.next(), parts.next(), parts.next()) else {
        return false;
    };
    letter.len() == 1
        && letter.chars().all(|ch| ch.is_ascii_uppercase())
        && (1..=2).contains(&number.len())
        && number.chars().all(|ch| ch.is_ascii_digit())
}

fn replace_word(token: &str, replacement: &str) -> String {
    let word = word_of(token);
    let replacement = if word.chars().next().is_some_and(char::is_uppercase) {
        let mut chars = replacement.chars();
        chars
            .next()
            .map(|first| first.to_uppercase().chain(chars).collect::<String>())
            .unwrap_or_default()
    } else {
        replacement.to_owned()
    };
    token.replacen(word, &replacement, 1)
}

/// Removes what a reader cannot see but a tokenizer can: invisible characters,
/// stray combining marks and lookalike letters. Runs before rules and models.
pub(crate) fn strip_evasion(text: &str) -> String {
    let visible = compose_polish_marks(text);
    let latin = visible.chars().filter(|ch| is_latin_letter(*ch)).count();
    let cyrillic = visible.chars().filter(|ch| is_cyrillic(*ch)).count();
    let latin_text = latin >= cyrillic;
    visible
        .split_inclusive(char::is_whitespace)
        .map(|token| unmask_lookalikes(token, latin_text))
        .collect()
}

fn compose_polish_marks(text: &str) -> String {
    let mut output = String::with_capacity(text.len());
    for ch in text.chars() {
        if is_invisible(ch) {
            continue;
        }
        if ('\u{0300}'..='\u{036f}').contains(&ch) {
            if let Some(composed) = output.chars().last().and_then(|base| compose(base, ch)) {
                output.pop();
                output.push(composed);
            }
            continue;
        }
        output.push(fullwidth_to_ascii(ch));
    }
    output
}

const fn is_invisible(ch: char) -> bool {
    matches!(
        ch,
        '\u{00ad}'
            | '\u{034f}'
            | '\u{061c}'
            | '\u{115f}'
            | '\u{1160}'
            | '\u{17b4}'
            | '\u{17b5}'
            | '\u{180b}'..='\u{180f}'
            | '\u{200b}'..='\u{200f}'
            | '\u{202a}'..='\u{202e}'
            | '\u{2060}'..='\u{206f}'
            | '\u{3164}'
            | '\u{fe00}'..='\u{fe0f}'
            | '\u{feff}'
            | '\u{ffa0}'
            | '\u{e0000}'..='\u{e0fff}'
    )
}

const fn compose(base: char, mark: char) -> Option<char> {
    Some(match (base, mark) {
        ('a', '\u{0328}') => 'ą',
        ('A', '\u{0328}') => 'Ą',
        ('e', '\u{0328}') => 'ę',
        ('E', '\u{0328}') => 'Ę',
        ('c', '\u{0301}') => 'ć',
        ('C', '\u{0301}') => 'Ć',
        ('n', '\u{0301}') => 'ń',
        ('N', '\u{0301}') => 'Ń',
        ('o', '\u{0301}') => 'ó',
        ('O', '\u{0301}') => 'Ó',
        ('s', '\u{0301}') => 'ś',
        ('S', '\u{0301}') => 'Ś',
        ('z', '\u{0301}') => 'ź',
        ('Z', '\u{0301}') => 'Ź',
        ('z', '\u{0307}') => 'ż',
        ('Z', '\u{0307}') => 'Ż',
        _ => return None,
    })
}

fn fullwidth_to_ascii(ch: char) -> char {
    if ('\u{ff01}'..='\u{ff5e}').contains(&ch) {
        char::from_u32(ch as u32 - 0xfee0).unwrap_or(ch)
    } else {
        ch
    }
}

fn unmask_lookalikes(token: &str, latin_text: bool) -> String {
    let has_latin = token.chars().any(is_latin_letter);
    let has_cyrillic = token.chars().any(is_cyrillic);
    let all_lookalikes = token
        .chars()
        .filter(|ch| is_cyrillic(*ch))
        .all(|ch| latin_lookalike(ch).is_some());
    if has_cyrillic && has_latin && !all_lookalikes {
        // A Cyrillic word with a Latin lookalike inside, like "тeбя", reads as
        // Cyrillic, so the Cyrillic word lists still match it.
        let latin_all_lookalikes = token
            .chars()
            .filter(|ch| ch.is_ascii_alphabetic())
            .all(|ch| cyrillic_lookalike(ch).is_some());
        if latin_all_lookalikes {
            return token
                .chars()
                .map(|ch| cyrillic_lookalike(ch).unwrap_or(ch))
                .collect();
        }
    }
    if !has_cyrillic || !all_lookalikes || !(has_latin || latin_text) {
        return token.to_owned();
    }
    token
        .chars()
        .map(|ch| latin_lookalike(ch).unwrap_or(ch))
        .collect()
}

const fn cyrillic_lookalike(ch: char) -> Option<char> {
    Some(match ch {
        'a' => 'а',
        'A' => 'А',
        'B' => 'В',
        'e' => 'е',
        'E' => 'Е',
        'i' => 'і',
        'K' => 'К',
        'k' => 'к',
        'M' => 'М',
        'H' => 'Н',
        'o' => 'о',
        'O' => 'О',
        'p' => 'р',
        'P' => 'Р',
        'c' => 'с',
        'C' => 'С',
        'T' => 'Т',
        'y' => 'у',
        'x' => 'х',
        'X' => 'Х',
        _ => return None,
    })
}

const fn latin_lookalike(ch: char) -> Option<char> {
    Some(match ch {
        'а' => 'a',
        'А' => 'A',
        'В' => 'B',
        'е' => 'e',
        'Е' => 'E',
        'і' => 'i',
        'І' => 'I',
        'ј' => 'j',
        'Ј' => 'J',
        'К' => 'K',
        'к' => 'k',
        'М' => 'M',
        'Н' => 'H',
        'о' => 'o',
        'О' => 'O',
        'р' => 'p',
        'Р' => 'P',
        'с' => 'c',
        'С' => 'C',
        'ѕ' => 's',
        'Ѕ' => 'S',
        'Т' => 'T',
        'у' => 'y',
        'У' => 'Y',
        'х' => 'x',
        'Х' => 'X',
        _ => return None,
    })
}

fn is_latin_letter(ch: char) -> bool {
    ch.is_ascii_alphabetic()
        || matches!(ch, 'ą' | 'ć' | 'ę' | 'ł' | 'ń' | 'ó' | 'ś' | 'ź' | 'ż')
        || matches!(ch, 'Ą' | 'Ć' | 'Ę' | 'Ł' | 'Ń' | 'Ó' | 'Ś' | 'Ź' | 'Ż')
}

fn is_cyrillic(ch: char) -> bool {
    ('\u{0400}'..='\u{04ff}').contains(&ch)
}
