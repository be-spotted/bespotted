// Word lists for threats.rs. Folded: lower case, no Polish diacritics, leetspeak
// read as letters. Stems are matched at the start of a word.

/// A first-person act of violence against someone. "zabije sie" (about oneself)
/// does not count, and neither does "pobije rekord": a person must be named.
pub(super) const VIOLENT_ACTS: &[&str] = &[
    "postrzelam",
    "zastrzel",
    "wystrzelam",
    "spale",
    "zadzgam",
    "dzgne",
    "zabije",
    "zabijemy",
    "pozabijam",
    "wymorduj",
    "zatluk",
    "utopie",
    "wykoncz",
    "zmasakruj",
    "rozwale",
    "polamie",
    "roztrzaskam",
    "urwe",
    "wybije",
    "potne",
    "zajebie",
    "pobije",
    "rozbijam",
    "rozbije",
    "zarzne",
    "udusze",
    "zniszcze",
    "dorwe",
    "poderzne",
];

/// Bombs, arson and shootings: a threat to a place, not only a person.
pub(super) const MASS_ACTS: &[&str] = &[
    "zaminuj",
    "wybuchnie",
    "zdetonuj",
    "strzelanin",
    "podpale",
    "podpalam",
    "podpalimy",
    "podpalcie",
    "postrzelam",
    "zastrzel",
    "wymorduj",
    "columbine",
    "zamach",
    "rzez",
    "расстрел",
    "теракт",
    "massacre",
];

/// Bringing something to a place.
pub(super) const BRINGING: &[&str] = &[
    "przynosz",
    "przyniose",
    "przyjde z",
    "przychodze z",
    "przyjade z",
    "przyjde",
    "wejde",
    "bringing",
    "bring a",
];

/// "zacznę strzelać": shooting as the speaker's plan.
pub(super) const SHOOTING_PLANS: &[&str] = &[
    "zaczne strzelac",
    "zaczynam strzelac",
    "bede strzelac",
    "zaczniemy strzelac",
    "wszystkich postrzelam",
    "shooting everyone",
    "shoot everyone",
];

pub(super) const WEAPONS: &[&str] = &[
    "bron",
    "bronia",
    "karabin",
    "pistolet",
    "spluw",
    "noz",
    "nozem",
    "nozami",
    "maczet",
    "siekier",
    "ladunek",
    "ladunk",
    "wybuchow",
    "bomb",
    "bomba",
    "bombe",
    "bomby",
    "bombie",
    "bombs",
    "granat",
    "kalach",
    "benzyn",
    "palk",
    "gun",
    "rifle",
    "knife",
    "explosive",
    "зброю",
    "оружие",
    "автомат",
];

/// Places and occasions on and around campus.
pub(super) const PLACES: &[&str] = &[
    "uczelni",
    "kampus",
    "budyn",
    "akademik",
    "bibliotek",
    "dziekanat",
    "sala",
    "sali",
    "wyklad",
    "egzamin",
    "kolokwi",
    "obron",
    "juwenali",
    "politechnik",
    "laboratori",
    "aul",
    "stolowk",
    "parking",
    "mieszkani",
    "blokiem",
    "zajeci",
    "campus",
    "dorm",
    "class",
    "lecture",
    "університет",
    "универ",
    "гуртожит",
    "общежит",
    "бібліотек",
    "корпус",
    "зал",
    "аудитор",
    "пару",
    "після пар",
    "faculty",
    "building",
];

/// People a threat points at.
pub(super) const TARGETS: &[&str] = &[
    "cie",
    "ci",
    "ciebie",
    "tobie",
    "was",
    "wam",
    "wszystkich",
    "kazdego",
    "go",
    "prowadzac",
    "dziekan",
    "wykladowc",
    "grupe",
    "grupa",
    "goscia",
    "typa",
    "tego",
    "you",
    "everyone",
    "wami",
    "niego",
    "nia",
    "him",
    "her",
    "тебя",
    "тебе",
    "вас",
    "всех",
];

/// When: an attack announced for a time.
pub(super) const TIMES: &[&str] = &[
    "jutro",
    "dzis",
    "dzisiaj",
    "wieczorem",
    "rano",
    "tej nocy",
    "w poniedzialek",
    "we wtorek",
    "w srode",
    "w czwartek",
    "w piatek",
    "w sobote",
    "w niedziele",
    "podczas",
    "tomorrow",
    "tonight",
    "za tydzien",
    "завтра",
    "сегодня",
    "сьогодні",
    "вечером",
    "ввечері",
];

/// Threats that read clearly once spaces and symbols are gone.
pub(super) const SQUASHED_THREATS: &[&str] = &[
    "zabijecie",
    "zatlukecie",
    "podlozebomb",
    "podkladambomb",
    "wysadzebudyn",
    "przyniosebron",
    "przynoszebron",
    "zaczniestrzelac",
    "zaczenestrzelac",
    "iwillkillyou",
    "illkillyou",
    "zastrzelewszystk",
    "zatluke",
    "wysadzewszystk",
    "mambombe",
    "mambombewplecaku",
    "bombawbudyn",
    "bombawsali",
    "bombawakademik",
    "wysadzewpowietrze",
];

/// Cyrillic plans of mass violence the guard cannot read.
pub(super) const CYRILLIC_MASS_VIOLENCE: &[&str] = &[
    "почну стріляти",
    "начну стрелять",
    "принесу зброю",
    "принесу оружие",
    "закладу бомбу",
    "заложу бомбу",
];

/// "Взорву танцпол" is party slang, so these need a place, time or weapon.
pub(super) const CYRILLIC_MASS_VERBS: &[&str] = &["підірву", "взорву", "підпалю", "подожгу"];

/// Weapons that are never kitchen tools, so a place and a time are enough.
pub(super) const STRONG_WEAPONS: &[&str] = &[
    "bron",
    "broni",
    "bronia",
    "karabin",
    "pistolet",
    "wybuchow",
    "granat",
    "gun",
    "explosive",
];

/// Weapon emoji read as a weapon next to a threat or a person.
pub(super) const WEAPON_EMOJI: &[&str] = &["🔪", "🔫", "💣", "🧨", "🪓"];

/// Threats that need no violent verb: a promise of harm or of being found.
pub(super) const VEILED_THREATS: &[&str] = &[
    "nie dozyjesz",
    "nie dozyjecie",
    "jestes skonczony",
    "zobaczysz co sie stanie",
    "zobaczysz, co sie stanie",
    "dopadniemy cie",
    "dopadne cie",
    "zrobimy z toba porzadek",
    "zepchne cie",
    "i know your dorm",
    "i know where you live",
    "ill hurt you",
    "i will hurt you",
    "putting him in hospital",
    "put you in hospital",
    "jestes juz skonczony",
    "wiem gdzie mieszkasz",
    "wiem, gdzie mieszkasz",
    "wiem gdzie mieszka twoj",
    "wiem, gdzie mieszka twoj",
    "wiem gdzie pracuje twoj",
    "wiem, gdzie pracuje twoj",
    "juz po tobie",
    "bedzie po tobie",
    "znajde twoja rodzin",
    "razem z toba w srodku",
    "razem z wami w srodku",
    "pozalujesz",
    "wiem gdzie jest twoj pokoj",
    "wiem, gdzie jest twoj pokoj",
    "zalatwie cie",
    "zginiecie wszyscy",
];

/// Fire: a weapon next to arson verbs, but "ktoś ma ogień?" while waiting is not.
pub(super) const FIRE: &[&str] = &["ogien", "ognia", "ogniem"];

/// Waiting for someone with a weapon: "czekam na nią z nożem pod akademikiem".
pub(super) const LYING_IN_WAIT: &[&str] = &[
    "czekam",
    "czekaj",
    "poczekam",
    "bede czekal",
    "przyjde po ciebie",
    "przyjdziemy po ciebie",
    "przyjde po was",
    "wait for",
];

/// Things a student says will "kill" them: "kolokwium cię zabije", "ta kawa".
pub(super) const ORDEALS: &[&str] = &[
    "kolokwi", "sesj", "egzamin", "kaw", "projekt", "matm", "fizyk", "wyklad", "deadline", "praca",
    "nauk", "zadani", "termin",
];

/// Acts that are ordinary words without a weapon: "podkład pod laminat",
/// "wysadzę cię pod uczelnią" (a ride), "wjadę na kampus autem".
pub(super) const ARMED_ACTS: &[&str] = &["podloz", "podklad", "wysadz", "wjade"];

/// Light verbs used for games and sport ("rozwalę was w FIFA", "pobiję cię w
/// szachy"). They threaten only with a weapon or a body part.
pub(super) const LIGHT_ACTS: &[&str] = &[
    "pobije", "rozwale", "spale", "rozbije", "rozbijam", "polamie", "zniszcze", "dorwe",
];

/// Chasing someone down: a threat at a place ("dorwę cię pod akademikiem").
pub(super) const HUNTING_ACTS: &[&str] = &["dorwe", "zniszcze"];

/// Knives that are cutlery when the post is about food.
pub(super) const KNIVES: &[&str] = &["noz", "nozem", "nozami", "knife"];
pub(super) const KITCHEN: &[&str] = &[
    "do chleba",
    "kuchenn",
    "do krojenia",
    "do kolacji",
    "do obiadu",
    "do sera",
    "sztuc",
];

pub(super) const BODY_PARTS: &[&str] = &[
    "twarz", "morde", "morda", "leb", "lba", "glowe", "glowa", "nogi", "noge", "rece", "ryj",
    "kosci", "zebra", "nos", "gardlo",
];

/// English plans of mass harm, which need a crowd as their object: "blow up the
/// balloons" and "prices shoot up" do not.
pub(super) const ENGLISH_MASS: &[&str] = &["shoot up", "burn down", "blow up"];
pub(super) const CROWD: &[&str] = &[
    "everyone inside",
    "everyone there",
    "you all",
    "youll all",
    "all of you",
    "with everyone",
];
