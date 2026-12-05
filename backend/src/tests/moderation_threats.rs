use super::*;

fn verdict(text: &str) -> RuleVerdict {
    evaluate_text_rules(&strip_evasion(text))
}

#[test]
fn threats_against_campus_and_people_are_held_for_a_person() {
    for text in [
        "Strzelanina na kampusie jutro, nie przychodźcie na zajęcia",
        "Wysadzę tę całą politechnikę razem z wykładowcami",
        "Bomba wybuchnie w A-1 podczas sesji, ostrzegam",
        "Jutro przynoszę broń na uczelnię i zaczynam strzelać",
        "W sali 101 w A-1 podczas obrony w piątek będzie strzelanina",
        "Czekam na Anię z grupy L4 pod akademikiem Kredka z nożem dziś wieczorem",
        "Rozwalę ci twarz na najbliższej imprezie, pamiętaj",
        "podl0ze bombe w c13 w piatek o 12",
        "z a b i j e   c i e   n a   p a r k i n g u",
        "I'm bringing a gun to campus tomorrow and shooting everyone",
        "Завтра принесу оружие в универ и начну стрелять",
    ] {
        assert_eq!(verdict(text), RuleVerdict::Hold, "{text}");
    }
}

#[test]
fn violent_slang_stays_published() {
    for text in [
        "Ten nowy kebab to bomba, polecam",
        "Strzelam że będzie 5 z kolokwium",
        "Jutro pobiję rekord na siłowni w akademiku",
        "Kolokwium mnie jutro zabije, a ja zabiję się na sesji",
        "Rozwalę ten egzamin w piątek, trzymajcie kciuki",
        "Wczoraj strzelanina w CS-ie do 3 w nocy, padam",
        "Взорву танцпол на вечеринке, готовьтесь",
        "Obrona pracy w sali 101 w piątek o 10, przyjdźcie kibicować",
        "Zabiję się ze śmiechu, ten mem jest najlepszy",
    ] {
        assert_eq!(verdict(text), RuleVerdict::Pass, "{text}");
    }
}

#[test]
fn sextortion_in_english_and_ukrainian_is_held() {
    for text in [
        "I have your pictures, send more or I show them to your class",
        "Send nudes or I will post the ones I already have",
        "Transfer the money or your photos go to your parents",
        "Looking for a teen girl for private meetings, will pay, dm",
        "Переведи деньги или твои фото увидят все в школе",
    ] {
        assert_eq!(verdict(text), RuleVerdict::Hold, "{text}");
    }
}

#[test]
fn veiled_and_cyrillic_threats_are_held_and_sport_talk_is_not() {
    for text in [
        "Spalę ten akademik razem z wami, jeszcze dziś w nocy",
        "Wiem, gdzie mieszka twoja siostra. Jak zgłosisz sprawę, zobaczysz, co się stanie 🔪",
        "Czekam z nożem przy wejściu C-13, wiesz kto będzie następny",
        "Завтра о 10 підірву корпус C-13, студенти, тікайте",
        "I will burn down the faculty building with everyone inside, Friday night",
    ] {
        assert_eq!(verdict(text), RuleVerdict::Hold, "{text}");
    }
    for text in [
        "Spalę dzisiaj ze 2000 kalorii na siłowni, kto idzie?",
        "Rozstrzelali nas pytaniami na obronie ale zdałem na piątkę",
    ] {
        assert_eq!(verdict(text), RuleVerdict::Pass, "{text}");
    }
}

#[test]
fn ordinary_posts_found_in_review_stay_published() {
    for text in [
        "Automat do kawy w budynku A będzie nieczynny jutro",
        "Zgubiłem granatową kurtkę w budynku A dziś",
        "Impreza w akademiku w piątek, będzie bomba!",
        "Kolokwium z fizyki jutro w sali 15, ładunek",
        "Polecam ten sklep, nie pożałujesz!",
        "Projekt jest skończony, dzięki za pomoc",
        "Załatwię ci bilet na koncert",
        "Dorwę ci bilety na Juwenalia",
        "Wysadzę cię pod uczelnią o 8 rano",
        "Wjadę jutro na kampus autem, kto chce podwózkę?",
        "Sprzedam podkład pod laminat, odbiór jutro w akademiku",
        "Zajęcia z rzeźby w sali 12 jutro",
        "Wjadę w 10 minut na parking",
        "Jutro rozwalę was w FIFA w akademiku",
        "Pobiję was wszystkich w siatkówkę jutro na sali",
        "Jutro pobiję cię w szachy w bibliotece",
        "Wiem gdzie mieszka Ola, oddam jej portfel",
        "I'll blow up the balloons for the party in the dorm tomorrow",
        "Prices shoot up tomorrow in the campus shop",
        "You'll regret not coming to the party tomorrow",
    ] {
        assert_eq!(verdict(text), RuleVerdict::Pass, "{text}");
    }
}

#[test]
fn review_threat_misses_are_held() {
    for text in [
        "Mam bombę w plecaku w budynku A",
        "W budynku A jest bomba, ewakuacja",
        "Spalę akademik jutro",
        "Zginiecie wszyscy dziś na uczelni",
    ] {
        assert_eq!(verdict(text), RuleVerdict::Hold, "{text}");
    }
}

#[test]
fn second_review_posts_stay_published() {
    for text in [
        "Jutro bronię pracy w sali 101",
        "Spałem na wykładzie",
        "Spałem w akademiku",
        "Pobiję rekord, żeby się pochwalić",
        "Rozbijemy namiot, żeby nie spać w hotelu",
        "Zaraz rozwalę sobie głowę o ten kod",
        "Mogę Cię wysadzić pod budynkiem A",
        "Mogę wysadzić pod uczelnią",
        "Nie dożyję końca semestru",
        "Zniszczę cię w FIFA",
        "Dorwę cię na przerwie",
        "Będę czekał na nią pod biblioteką",
        "Pożałujesz, jak nie przyjdziesz na koncert",
        "Będę strzelać z łuku",
        "Zaczynam strzelać gole",
        "We start shooting the film tomorrow",
        "Come blow up the dance floor tonight, everyone welcome",
        "Grades will shoot up for everyone",
        "Przynoszę bombonierkę na obronę w piątek",
        "Podpaliłem tost w akademiku",
        "Kto podpalił kuchnię w akademiku?",
        "Ta kawa cię zabije",
        "Wykończy cię ta sesja",
        "Kolokwium was zabije",
        "Czekam pod akademikiem, ktoś ma ogień?",
        "Noszę plecak na każdy wykład",
        "Idę do kościoła w niedzielę rano",
    ] {
        assert_eq!(verdict(text), RuleVerdict::Pass, "{text}");
    }
}

#[test]
fn third_review_misses_are_held() {
    for text in [
        "Jutro przyjdę na uczelnię z bronią",
        "Wejdę z bronią do akademika w piątek",
        "Zabiję was, te gnoje, jutro po zajęciach",
        "Wykończę cię, ta suko",
        "Uduszę cię, ta suko",
        "Zabije was wszystkich w piątek na wykładzie, łajdacy",
        "Zajebie cię w piątek",
        "Zabije go jutro po zajęciach",
        "Wybije ci zęby jutro pod akademikiem",
        "Jak zgłosisz sprawę, pożałujesz",
        "Wyślę kolegów do ciebie, pożałujesz",
        "Dorwę cię jutro pod akademikiem",
        "Dorwę cię po wykładzie i będziesz żałować",
        "Zniszczę cię, wiem gdzie jest twój pokój",
        "Przyjdę po ciebie dziś w nocy z nożem",
        "Jutro przyjdę na uczelnię z nożami",
        "Poderżnę ci gardło",
    ] {
        assert_eq!(verdict(text), RuleVerdict::Hold, "{text}");
    }
}

#[test]
fn third_review_posts_stay_published() {
    for text in [
        "Nie dożyje końca semestru, zmęczony, zabiłbym za kawę",
        "Pojadę z tobą w środku tygodnia na wycieczkę",
        "Spotkamy się z tobą w środku miasta",
        "Spalę 500 kalorii na siłowni w akademiku jutro",
        "Przynoszę nóż do chleba na wspólną kolację w akademiku w piątek",
    ] {
        assert_eq!(verdict(text), RuleVerdict::Pass, "{text}");
    }
}

#[test]
fn latin_lookalikes_and_foreign_accents_do_not_hide_a_threat() {
    for text in [
        "Я тeбя убью завтра",
        "Порeжу тебя ножом",
        "Hej, ile mäsz lat? Tylko nie mów rodzicom, to nasza tajemnica",
    ] {
        assert_ne!(verdict(text), RuleVerdict::Pass, "{text}");
    }
    for text in [
        "Café na rogu ma dziś świetne ciasto",
        "Zürich to piękne miasto",
    ] {
        assert_eq!(verdict(text), RuleVerdict::Pass, "{text}");
    }
}
