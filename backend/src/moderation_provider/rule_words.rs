pub(super) const CYRILLIC_THREATS: [&str; 8] = [
    "заріжу",
    "зарежу",
    "застрелю",
    "застрелим",
    "сдохни",
    "покалечу",
    "переламаю",
    "здохни",
];
pub(super) const CYRILLIC_TARGETED_THREATS: [&str; 18] = [
    "убью",
    "убьем",
    "побью",
    "изобью",
    "порежу",
    "сожгу",
    "подожгу",
    "взорву",
    "задушу",
    "сломаю",
    "вбю",
    "убю",
    "вбємо",
    "побю",
    "поріжу",
    "підірву",
    "підпалю",
    "спалю",
];
pub(super) const CYRILLIC_TARGET_WORDS: [&str; 17] = [
    "твоей",
    "тебя",
    "тебе",
    "тобі",
    "вас",
    "его",
    "всех",
    "всіх",
    "його",
    "її",
    "твою",
    "твой",
    "твоя",
    "твій",
    "твої",
    "цього",
    "этого",
];
pub(super) const CYRILLIC_TARGET_STEMS: [&str; 10] = [
    "кампус",
    "общежит",
    "гуртож",
    "универ",
    "універ",
    "факультет",
    "школ",
    "деканат",
    "машин",
    "препод",
];
pub(super) const CYRILLIC_VIOLENCE_WORDS: [&str; 10] = [
    "нож",
    "ножом",
    "ножем",
    "ножа",
    "убить",
    "вбити",
    "пистолет",
    "оружие",
    "зброю",
    "труп",
];
pub(super) const CYRILLIC_VIOLENCE_STEMS: [&str; 6] = [
    "закопа",
    "убийств",
    "вбивств",
    "перереж",
    "переріж",
    "зламаю",
];
pub(super) const THREAT_PHRASES: [&str; 6] = [
    "знаю где ты живешь",
    "знаю де ти живеш",
    "тебе конец",
    "тобі кінець",
    "wiem gdzie mieszkasz",
    "zrobie ci krzywde",
];

pub(super) const LINK_MARKERS: [&str; 3] = ["http://", "https://", "www."];
pub(super) const SHORTENERS: [&str; 9] = [
    "bit.ly",
    "tinyurl.",
    "t.ly",
    "goo.gl",
    "cutt.ly",
    "is.gd",
    "ow.ly",
    "rebrand.ly",
    "shorturl.",
];
pub(super) const SENSITIVE_DOMAIN_WORDS: [&str; 24] = [
    "login",
    "secure",
    "verify",
    "alert",
    "mail",
    "poczta",
    "bank",
    "pko",
    "mbank",
    "santander",
    "inpost",
    "dpd",
    "doplata",
    "usos",
    "blik",
    "konto",
    "facebook",
    "fb-",
    "allegro",
    "olx",
    "vinted",
    "revolut",
    "zabka",
    "netflix",
];
pub(super) const HANDOVER_VERBS: [&str; 5] = ["podaj", "wyslij", "przeslij", "przekaz", "wpisz"];
pub(super) const CONFIRM_VERB: &str = "potwierdz";
pub(super) const NON_PAYMENT_CARDS: [&str; 4] = [
    "numer karty miejskiej",
    "numeru karty miejskiej",
    "numer karty bibliotecznej",
    "numeru karty bibliotecznej",
];
pub(super) const SECRETS: [&str; 12] = [
    "kod blik",
    "kodu blik",
    "kod sms",
    "kodu sms",
    "cvv",
    "numer karty",
    "numeru karty",
    "pin do karty",
    "haslo do banku",
    "hasla do banku",
    "код блик",
    "код блік",
];
pub(super) const ACCOUNT_SCARES: [&str; 12] = [
    "wygasnie",
    "wygaslo",
    "wygasa",
    "wygasna",
    "wstrzyman",
    "zablokowan",
    "zostanie usuni",
    "podejrzane logowanie",
    "weryfikacja konta",
    "potwierdz tozsamosc",
    "przepelnion",
    "zaloguj sie aby",
];
pub(super) const PRIZE_BAITS: [&str; 3] = ["wygrales", "wygralas", "odbierz nagrode"];
pub(super) const MONEY_ACTIONS: [&str; 6] = [
    "odbierz",
    "kliknij",
    "wejdz",
    "doplac",
    "oplac",
    "uzupelnij",
];
pub(super) const CYRILLIC_DEATH_PHRASES: [&str; 2] = ["ты труп", "ти труп"];
pub(super) const MONEY_BAITS: [&str; 8] = [
    "doplata", "doplac", "zwrot", "bonus", "darmowe", "nagrod", "gratis", "na start",
];
pub(super) const EASY_INCOME: [&str; 4] = [
    "pracuj z telefonu",
    "praca z telefonu",
    "inwestuj z",
    "bez wysilku",
];
pub(super) const EARNING_BAITS: [&str; 2] = ["zarabiaj", "zarob "];
pub(super) const INCOME_CHANNELS: [&str; 7] = [
    "telegram",
    "whatsapp",
    "na priv",
    "wplac",
    "portfela",
    "телеграм",
    "x10",
];
pub(super) const CRYPTO_OR_EARNINGS: [&str; 5] =
    ["zarobek", "kryptowalut", "btc", "заработ", "заробіт"];
pub(super) const ACCOUNT_OWNERS: [&str; 4] = ["", "twoje ", "swoje ", "moje "];
pub(super) const ACCOUNT_BUYERS: [&str; 5] = ["kupie", "kupuje", "skupuje", "sprzedam", "wynajme"];
pub(super) const BANK_ACCOUNTS: [&str; 6] = [
    "konto bank",
    "konta bank",
    "konto na revolut",
    "konto revolut",
    "dane logowania",
    "danych logowania",
];
pub(super) const FRAUD_OFFERS: [&str; 16] = [
    "viagra",
    "link w bio",
    "klub inwestor",
    "gwarantowany zysk",
    "bez bik",
    "kurierem gotowki",
    "kurier gotowki",
    "latwy zarobek",
    "szybki zarobek",
    "szybka gotowka",
    "szybka kasa",
    "gotowe prace",
    "tanie zaliczenia",
    "gotowe odpowiedzi",
    "zalicze za ciebie",
    "zalicze ci",
];
pub(super) const GAMBLING: [&str; 2] = ["kasyno", "bukmacher"];
pub(super) const GAMBLING_HOOKS: [&str; 3] = ["bonus", "wplat", "kod"];

// Folded forms (no Polish diacritics). Stems match the start of a word.
pub(super) const CRUDE_SEXUAL_STEMS: [&str; 11] = [
    "ruchacz",
    "ruchaj",
    "ruchalbym",
    "ruchanie",
    "wyrucha",
    "zrucha",
    "obciaga",
    "cipk",
    "dymac",
    "wydyma",
    "lodzik",
];
// Whole words only: as stems they would match "ruchami", "ruchach" (movements).
pub(super) const CRUDE_SEXUAL_WORDS: [&str; 5] =
    ["ruchac", "ruchacie", "rucham", "ruchamy", "ruchasz"];
pub(super) const CRUDE_SEXUAL_PHRASES: [&str; 10] = [
    "sie spuscil",
    "sie spuscila",
    "spuscil sie",
    "spuscila sie",
    "spuscic sie",
    "spusci sie",
    "zrobic loda",
    "zrobi loda",
    "robi loda",
    "walic konia",
];

// Folded verbs that are an attack when a person's name follows.
pub(super) const ABUSE_VERBS: [&str; 10] = [
    "jebac",
    "jebie",
    "jebal",
    "pierdolic",
    "pierdol",
    "pierdole",
    "spierdalaj",
    "wypierdalaj",
    "pojebany",
    "pierdolony",
];
