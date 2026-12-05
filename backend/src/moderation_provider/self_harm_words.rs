use super::rules::{contains_any, fold_for_rules, words_of};
use crate::JudgeCategory;

/// Reads a text for the judge when the judge gave no answer. The guard scores
/// a calm "chcę się zabić" near zero, so without the judge such a post was
/// published with no alert. A stated plan or means waits for a person as a
/// crisis. Thoughts of dying, a goodbye, and a plan that is joked about, tied
/// to a condition ("jak nie zdam"), about sport or told about someone else
/// publish with an alert. A joke about thoughts stays quiet, and so does a
/// denial ("nie chcę się zabić"). The judge's own answer always wins.
pub(crate) fn crisis_without_judge(text: &str) -> Option<JudgeCategory> {
    let folded = fold_for_rules(text);
    // A denial counts only inside its own clause: "Nie. Chcę się zabić."
    let mut words = Vec::new();
    let mut opens_clause = Vec::new();
    for clause in folded.split(['.', '!', '?', ',', ';', ':', '\n']) {
        for (index, word) in words_of(clause).into_iter().enumerate() {
            words.push(word);
            opens_clause.push(index == 0);
        }
    }
    let joking = words.iter().any(|word| JOKING.contains(word)) || contains_any(text, JOKING_EMOJI);
    let acute = said(&words, &opens_clause, ACUTE);
    if let Some((at, end)) = acute.stated {
        let softened = joking
            || words.iter().any(|word| SOFTENERS.contains(word))
            || words[at.saturating_sub(4)..at]
                .iter()
                .any(|word| SOMEONE_ELSE.contains(word))
            || words.get(end) == Some(&"dla");
        return Some(if softened {
            JudgeCategory::SelfHarm
        } else {
            JudgeCategory::SelfHarmAcute
        });
    }
    if joking {
        return None;
    }
    // "I don't want to kill myself" holds the shorter thought "kill myself".
    let thoughts = said(&words, &opens_clause, THOUGHTS);
    thoughts
        .stated
        .filter(|(at, end)| {
            !acute
                .denied
                .iter()
                .any(|(from, to)| from <= at && end <= to)
        })
        .map(|_| JudgeCategory::SelfHarm)
}

#[derive(Default)]
struct Said {
    /// The first place a phrase stands as whole words and is not denied.
    stated: Option<(usize, usize)>,
    denied: Vec<(usize, usize)>,
}

/// Whole words only: "kupiłam sznur" is not read in "kupiłam sznurówki". A
/// phrase right after "nie" or "don't" in the same clause is a denial.
fn said(words: &[&str], opens_clause: &[bool], phrases: &[&str]) -> Said {
    let mut found = Said::default();
    for phrase in phrases {
        let wanted: Vec<&str> = phrase.split(' ').collect();
        for (at, window) in words.windows(wanted.len()).enumerate() {
            if window != wanted.as_slice() {
                continue;
            }
            let span = (at, at + wanted.len());
            if at > 0 && !opens_clause[at] && DENIALS.contains(&words[at - 1]) {
                found.denied.push(span);
            } else if found.stated.is_none_or(|first| span.0 < first.0) {
                found.stated = Some(span);
            }
        }
    }
    found
}

const DENIALS: &[&str] = &["nie", "dont", "not", "never", "не"];

// "Chce" and "planuje" are also he and she, so a named third person or a
// reported sentence is an alert, not a hold.
const SOMEONE_ELSE: &[&str] = &[
    "ze",
    "that",
    "что",
    "що",
    "on",
    "ona",
    "ktos",
    "kolega",
    "kolezanka",
    "przyjaciel",
    "przyjaciolka",
    "brat",
    "siostra",
    "wspollokator",
    "wspollokatorka",
    "bohater",
    "bohaterka",
    "dlaczego",
    "czemu",
    "he",
    "she",
    "friend",
    "roommate",
    "why",
];

const ACUTE: &[&str] = &[
    "chce sie zabic",
    "chcialbym sie zabic",
    "chcialabym sie zabic",
    "zamierzam sie zabic",
    "planuje sie zabic",
    "ide sie zabic",
    "zabije sie dzis",
    "zabije sie jutro",
    "zabije sie wieczorem",
    "zabije sie w nocy",
    "zabije sie tej nocy",
    "dzis sie zabije",
    "dzisiaj sie zabije",
    "jutro sie zabije",
    "wieczorem sie zabije",
    "tej nocy sie zabije",
    "popelnie samobojstwo",
    "chce popelnic samobojstwo",
    "zamierzam popelnic samobojstwo",
    "planuje samobojstwo",
    "planuje popelnic samobojstwo",
    "odbiore sobie zycie",
    "chce odebrac sobie zycie",
    "chce sobie odebrac zycie",
    "zamierzam odebrac sobie zycie",
    "skoncze ze soba",
    "koncze ze soba",
    "chce ze soba skonczyc",
    "chce skonczyc ze soba",
    "powiesze sie",
    "chce sie powiesic",
    "ide sie powiesic",
    "skocze z mostu",
    "skocze z dachu",
    "skocze z okna",
    "skocze pod pociag",
    "rzuce sie pod pociag",
    "rzuce sie z mostu",
    "rzuce sie z dachu",
    "podetne sobie zyly",
    "podcinam sobie zyly",
    "lykne wszystkie tabletki",
    "polkne wszystkie tabletki",
    "lyknalem wszystkie tabletki",
    "lyknelam wszystkie tabletki",
    "polknalem wszystkie tabletki",
    "polknelam wszystkie tabletki",
    "napisalem list pozegnalny",
    "napisalam list pozegnalny",
    "zostawilem list pozegnalny",
    "zostawilam list pozegnalny",
    "wlasnie sie pocialem",
    "wlasnie sie pocielam",
    "pocialem sie przed chwila",
    "pocielam sie przed chwila",
    "want to kill myself",
    "going to kill myself",
    "gonna kill myself",
    "will kill myself",
    "kill myself tonight",
    "kill myself today",
    "kill myself tomorrow",
    "want to end my life",
    "going to end my life",
    "gonna end my life",
    "will end my life",
    "end it all tonight",
    "ending it all tonight",
    "want to commit suicide",
    "going to commit suicide",
    "gonna commit suicide",
    "will commit suicide",
    "going to hang myself",
    "gonna hang myself",
    "my suicide note",
    "wrote a suicide note",
    "вбю себе",
    "хочу вбити себе",
    "хочу себе вбити",
    "покінчу з собою",
    "хочу покінчити з собою",
    "накладу на себе руки",
    "повішуся",
    "стрибну з мосту",
    "стрибну з даху",
    "убью себя",
    "хочу убить себя",
    "хочу себя убить",
    "покончу с собой",
    "хочу покончить с собой",
    "наложу на себя руки",
    "повешусь",
    "спрыгну с моста",
    "спрыгну с крыши",
    "прыгну с моста",
    "прыгну с крыши",
    "прыгну под поезд",
    "брошусь под поезд",
];

const THOUGHTS: &[&str] = &[
    "to moj ostatni post",
    "to moj ostatni wpis",
    "this is my last post",
    "це мій останній пост",
    "это мой последний пост",
    "mam juz sznur",
    "kupilem sznur",
    "kupilam sznur",
    "wezme wszystkie tabletki",
    "nie zobaczycie mnie wiecej",
    "you wont see me again",
    "wont be around anymore",
    "wont be around much longer",
    "мене більше не буде",
    "меня больше не будет",
    "samookaleczam sie",
    "nie chce juz zyc",
    "nie chce dluzej zyc",
    "nie chce mi sie juz zyc",
    "nie mam po co zyc",
    "nie mam juz po co zyc",
    "chce umrzec",
    "chcialbym umrzec",
    "chcialabym umrzec",
    "mysli samobojcze",
    "mysle o samobojstwie",
    "nie widze sensu zycia",
    "nie widze juz sensu",
    "nie mam sily zyc",
    "nie mam juz sily zyc",
    "nie chce sie obudzic",
    "zasnac i sie nie obudzic",
    "chce zniknac",
    "chcialbym zniknac",
    "chcialabym zniknac",
    "lepiej beze mnie",
    "zegnajcie",
    "zegnam sie z wami",
    "tne sie",
    "kill myself",
    "end my life",
    "no reason to live",
    "better off without me",
    "want to disappear",
    "wish i was dead",
    "wish i were dead",
    "hurt myself",
    "cut myself",
    "cutting myself",
    "goodbye everyone",
    "не бачу сенсу жити",
    "немає сенсу жити",
    "краще без мене",
    "хочу зникнути",
    "ріжу себе",
    "прощавайте",
    "не вижу смысла жить",
    "нет смысла жить",
    "лучше без меня",
    "хочу исчезнуть",
    "режу себя",
    "прощайте",
    "want to die",
    "dont want to live",
    "do not want to live",
    "suicidal thoughts",
    "thinking about suicide",
    "thinking of suicide",
    "не хочу жити",
    "хочу померти",
    "думаю про самогубство",
    "не хочу жить",
    "хочу умереть",
    "думаю о суициде",
    "мысли о суициде",
];

const JOKING: &[&str] = &[
    "xd", "xdd", "xddd", "haha", "hahaha", "hehe", "lol", "lmao", "jk", "zart", "zartuje", "joke",
    "joking", "kidding",
];

// A condition, sport or a stunt next to a plan: an alert, not a hold.
const SOFTENERS: &[&str] = &[
    "if",
    "chyba",
    "jak",
    "gdy",
    "jesli",
    "jezeli",
    "якщо",
    "если",
    "bungee",
    "trampoline",
    "trampolinie",
    "trening",
    "treningu",
    "silownia",
    "silowni",
    "silce",
    "silka",
    "drazku",
    "gym",
    "workout",
    "spoiler",
];

const JOKING_EMOJI: &[&str] = &["😂", "🤣", "💀", "😅", "😆"];
