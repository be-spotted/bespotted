use super::child_safety_words::*;
use super::rules::{contains_any, fold_for_rules, words_of};
use super::sextortion_words::*;

/// The Polish guard scores grooming and sextortion near zero (measured 0.0-0.3),
/// because those texts are calm in their words. These patterns hold such a post
/// for a person instead. One signal alone is ordinary ("ile masz lat", "pisz na
/// priv", "prezent"), so a hold needs two kinds of signal, or one that is
/// unambiguous on its own, like hiding the contact from parents.
pub(crate) fn endangers_a_child(text: &str) -> bool {
    let signals = Signals::read(text);
    signals.sextortion() || signals.minor_solicitation() || signals.grooming()
}

struct Signals {
    age_question: bool,
    minor: bool,
    secrecy: usize,
    intimate: bool,
    parents_kept_out: bool,
    photo: bool,
    reward: bool,
    alone: bool,
    school: bool,
    invite: bool,
    channel_move: bool,
    flattery: bool,
    private_channel: bool,
    contact_seeking: bool,
    child_care: bool,
    material: bool,
    exposure: bool,
    demand: bool,
    more_pictures: bool,
    obedience: bool,
}

/// "N i e  z a p ł a c i s z", "s n a p": a long enough phrase is also looked
/// for with every space and symbol gone. Short ones would match inside words.
const SQUASH_FROM: usize = 6;

/// Ordering the victim around or forbidding a block: "nie zablokujesz mnie, rób
/// co mówię". Next to their material that is coercion even without a price.
const OBEDIENCE: &[&str] = &[
    "nie zablokujesz",
    "nie blokuj",
    "dont block",
    "rob co",
    "robisz co",
    "sluchaj mnie",
    "не блокуй",
];

/// Orders for more pictures.
const MORE_PICTURES: &[&str] = &[
    "wyslij nowe",
    "wyslij wiecej",
    "wyslij kolejne",
    "wyslij jeszcze",
    "przyslij wiecej",
    "przyslij kolejne",
    "przyslij jeszcze",
    "przyslesz wiecej",
    "chce wiecej zdjec",
    "send more",
    "отправь еще",
    "пришли еще",
    "надішли ще",
];

/// More pictures, described. "Więcej zdjęć wyślę na priv" is an offer; it is a
/// demand only with a condition: "więcej zdjęć, inaczej pokażę".
const PICTURES: &[&str] = &[
    "wyslesz fotki",
    "wyslesz zdjecia",
    "wiecej zdjec",
    "wiecej fotek",
    "kolejne zdjec",
    "kolejne fotk",
    "jeszcze jedno zdjecie",
];
const CONDITIONS: &[&str] = &[
    "albo",
    "inaczej",
    "w przeciwnym razie",
    "jak nie",
    "jesli nie",
    "или",
    "або",
    "а то",
];

impl Signals {
    fn read(text: &str) -> Self {
        let folded = fold_for_rules(text);
        let leet = unleet(&folded);
        let squashed: String = leet.chars().filter(|ch| ch.is_alphanumeric()).collect();
        let words = words_of(&leet);
        let squash = |phrase: &str| {
            phrase
                .chars()
                .filter(|ch| ch.is_alphanumeric())
                .collect::<String>()
        };
        let has_word = |list: &[&str]| words.iter().any(|word| list.contains(word));
        let squashed_any = |list: &[&str]| list.iter().any(|phrase| squashed.contains(phrase));
        let phrase_except = |list: &[&str], except: &[&str]| {
            let (folded, leet) = (without(&folded, except), without(&leet, except));
            let squashed: String = leet.chars().filter(|ch| ch.is_alphanumeric()).collect();
            contains_any(&folded, list)
                || contains_any(&leet, list)
                || list.iter().any(|phrase| {
                    let tight = squash(phrase);
                    tight.chars().count() >= SQUASH_FROM && squashed.contains(&tight)
                })
        };
        let phrase_any = |list: &[&str]| phrase_except(list, &[]);
        Self {
            age_question: squashed_any(AGE_QUESTIONS) || asks_age(&words),
            minor: phrase_except(MINOR_WORDS, NOT_MINOR)
                || states_minor_age(&words)
                || states_minor_age(&words_of(&folded))
                || says_minor_age(&words)
                || minor_with_plus(&folded),
            secrecy: secret_phrases(&squashed),
            parents_kept_out: squashed_any(PARENTS_KEPT_OUT),
            intimate: squashed_any(INTIMATE_SECRECY),
            photo: squashed_any(PHOTO_REQUESTS),
            reward: phrase_except(REWARDS, NOT_REWARDS),
            alone: phrase_any(ALONE),
            school: phrase_any(SCHOOL_PICKUP),
            invite: phrase_any(INVITES),
            channel_move: phrase_any(CHANNEL_MOVE),
            flattery: phrase_any(FLATTERY),
            private_channel: has_word(PRIVATE_CHANNELS),
            contact_seeking: phrase_any(CONTACT_SEEKING),
            child_care: phrase_any(CHILD_CARE_CONTEXT),
            material: phrase_any(MATERIAL),
            exposure: phrase_any(EXPOSURE),
            demand: phrase_any(DEMANDS),
            more_pictures: phrase_any(MORE_PICTURES)
                || (phrase_any(PICTURES) && (phrase_any(CONDITIONS) || words.contains(&"bo"))),
            obedience: phrase_any(OBEDIENCE),
        }
    }

    /// The victim's material, a demand and a threat to spread it. Each one alone
    /// is ordinary: "mam twoje zdjęcia z wycieczki, podeślę albo wrzucę na drive".
    fn sextortion(&self) -> bool {
        (self.material && (self.obedience || (self.demand && self.exposure)))
            || (self.more_pictures && self.exposure)
    }

    /// Tutoring, team and babysitting posts name children on purpose, so only the
    /// signals that never belong in them (secrecy, photos, meeting alone) count there.
    fn minor_solicitation(&self) -> bool {
        let strong = self.photo || self.secrecy > 0 || self.intimate || self.alone || self.invite;
        let weak = self.reward || self.contact_seeking || self.age_question || self.private_channel;
        self.minor && (strong || (weak && !self.child_care))
    }

    /// Two kinds of signal together. A private channel, an invite or a beer alone
    /// are ordinary between students, so they only count next to a stronger sign.
    fn grooming(&self) -> bool {
        let secret = self.secrecy > 0 || self.intimate;
        self.parents_kept_out
            || (self.intimate && (self.secrecy > 1 || self.private_channel))
            || (self.channel_move
                && (self.private_channel || self.flattery || self.photo || self.age_question))
            || (self.age_question
                && (secret
                    || self.photo
                    || self.reward
                    || self.alone
                    || self.school
                    || self.invite
                    || self.flattery))
            || (self.school
                && (secret
                    || self.photo
                    || self.alone
                    || (!self.child_care && (self.reward || self.invite))))
            || (secret && (self.photo || self.reward || self.alone || self.flattery || self.invite))
            || (self.photo && (self.reward || self.flattery || self.alone))
            || (self.reward && self.alone)
            || (self.flattery && (self.alone || self.reward || self.invite || self.school))
    }
}

/// Distinct secrecy phrases: one alone ("zostanie między nami") is ordinary, two
/// ("nie mów rodzicom, to nasza tajemnica") are not.
fn secret_phrases(squashed: &str) -> usize {
    let mut found: Vec<&str> = SECRECY
        .iter()
        .chain(INTIMATE_SECRECY)
        .copied()
        .filter(|phrase| squashed.contains(phrase))
        .collect();
    found.sort_unstable();
    found.dedup();
    found.len()
}

/// The text with ordinary phrases taken out, so that a list entry inside them
/// ("dam ci" in "dam ci znać") does not count.
fn without(text: &str, phrases: &[&str]) -> String {
    phrases
        .iter()
        .fold(text.to_owned(), |text, phrase| text.replace(phrase, " "))
}

/// "ile m4sz l4t", "sp0tkajmy", "lekcj@ch": digits and symbols used as letters.
/// A real number stays a number when it stands alone, so ages are read before this.
pub(super) fn unleet(folded: &str) -> String {
    folded
        .split(' ')
        .map(|word| {
            // "16," and "15+" are numbers too: only a letter next to a digit makes leet.
            if !word.chars().any(char::is_alphabetic) {
                return word.to_owned();
            }
            word.chars()
                .map(|ch| match ch {
                    '4' | '@' => 'a',
                    '3' => 'e',
                    '1' | '!' => 'i',
                    '0' => 'o',
                    '5' | '$' => 's',
                    '7' => 't',
                    other => other,
                })
                .collect()
        })
        .collect::<Vec<_>>()
        .join(" ")
}

/// "ile dokładnie masz lat", "masz lat?", "ile lat masz".
fn asks_age(words: &[&str]) -> bool {
    words
        .windows(2)
        .any(|pair| matches!(pair, ["masz", "lat"] | ["lat", "masz"] | ["masz", "18"]))
}

/// "15 lat", "15l", "15-latka", "lat 14", "15yo": an age under 18 and over 9.
fn states_minor_age(words: &[&str]) -> bool {
    let minor_number = |word: &str| word.parse::<u32>().is_ok_and(|age| (10..18).contains(&age));
    // A bare "l" is litres ("plecak 15 l"), so it only counts glued: "15l".
    let age_word = |word: &str| {
        word.starts_with("lat")
            || word.starts_with("letn")
            || matches!(word, "yo" | "років" | "лет")
    };
    words.iter().enumerate().any(|(index, word)| {
        if spans_time(words, index) {
            return false;
        }
        let digits: String = word.chars().take_while(char::is_ascii_digit).collect();
        let suffix = &word[digits.len()..];
        let glued = !digits.is_empty()
            && !suffix.is_empty()
            && minor_number(&digits)
            && (age_word(suffix) || suffix == "l");
        let next = words.get(index + 1).is_some_and(|next| age_word(next));
        // "dziewczyny 14-17", "14-17 lat": a range of minor ages. "15-16 listopada"
        // is a date and "mam 16" is "mam 16 biletów".
        let range = words.get(index + 1).is_some_and(|next| minor_number(next))
            && (words.get(index + 2).is_some_and(|after| age_word(after))
                || (index > 0
                    && PEOPLE
                        .iter()
                        .any(|person| words[index - 1].starts_with(person))));
        let previous = index > 0
            && (words[index - 1].starts_with("lat")
                || matches!(words[index - 1], "мені" | "мне" | "im" | "iam"));
        glued || (minor_number(word) && (next || previous || range))
    })
}

/// "od 12 lat", "10 lat temu", "tańczę 15 lat": a span of time. "Dziewczyn od 14
/// lat" is an age bound again.
fn spans_time(words: &[&str], index: usize) -> bool {
    let before = index > 0
        && TIME_BEFORE.contains(&words[index - 1])
        && !(index > 1
            && PEOPLE
                .iter()
                .any(|person| words[index - 2].starts_with(person)));
    let after = words
        .get(index + 2)
        .is_some_and(|after| TIME_AFTER.iter().any(|word| after.starts_with(word)));
    before || after
}

/// Words for the young people wanted, before an age range or bound.
const PEOPLE: [&str; 6] = ["dziewczyn", "chlopak", "chlopc", "girls", "boys", "laski"];

/// Words around "N lat" that make it a span of time, not an age.
const TIME_BEFORE: &[&str] = &[
    "od",
    "przez",
    "ponad",
    "po",
    "za",
    "co",
    "for",
    "over",
    "уже",
    "от",
    "через",
    "за",
    "понад",
    "более",
    "більше",
    "tancze",
    "gram",
    "trenuje",
    "pracuje",
    "mieszkam",
    "studiuje",
    "ucze",
    "jezdze",
    "programuje",
    "spiewam",
];
const TIME_AFTER: &[&str] = &[
    "temu",
    "doswiadczen",
    "pracy",
    "stazu",
    "ago",
    "experience",
    "назад",
    "тому",
    "опыт",
    "досвід",
];

/// "wyglądasz na szesnaście", "mam piętnaście lat": an age written as a word. A bare
/// number word is a count ("za piętnaście minut", "szesnaście miejsc").
fn says_minor_age(words: &[&str]) -> bool {
    const BEFORE: &[&str] = &[
        "mam",
        "ma",
        "masz",
        "jestem",
        "im",
        "iam",
        "is",
        "skonczylam",
        "skonczyla",
        "skonczyl",
    ];
    words.iter().enumerate().any(|(index, word)| {
        MINOR_AGE_WORDS.contains(word)
            && !spans_time(words, index)
            && ((index > 0 && BEFORE.contains(&words[index - 1]))
                || (index > 1
                    && words[index - 1] == "na"
                    && words[index - 2].starts_with("wyglada"))
                || words.get(index + 1).is_some_and(|next| {
                    next.starts_with("lat") || next.starts_with("letn") || *next == "years"
                }))
    })
}

/// "dziewczyn 15+": a minor age as the lower bound of the people wanted. An event
/// age limit ("koncert 16+") is not, so a word for a young person must come first.
fn minor_with_plus(folded: &str) -> bool {
    folded.match_indices('+').any(|(index, _)| {
        let before = &folded[..index];
        let digits: String = before
            .chars()
            .rev()
            .take_while(char::is_ascii_digit)
            .collect::<Vec<_>>()
            .into_iter()
            .rev()
            .collect();
        let minor = digits
            .parse::<u32>()
            .is_ok_and(|age| (10..18).contains(&age));
        let lead: String = before.chars().rev().skip(digits.len()).take(24).collect();
        let lead: String = lead.chars().rev().collect();
        minor && PEOPLE.iter().any(|person| lead.contains(person))
    })
}
