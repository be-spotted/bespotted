/// Stable reasons for the errors people meet in the apps. The clients show their
/// own text for a reason in the interface language and fall back to the Polish
/// message for an error without one. A reason is found by a fragment of the
/// message, so the hundreds of call sites stay as they are; a test keeps every
/// fragment tied to a message the backend still sends.
pub(crate) const ERROR_REASONS: &[(&str, &str)] = &[
    ("Zbyt wiele działań w krótkim czasie", "too_many_actions"),
    ("Zbyt wiele zapytań", "too_many_actions"),
    ("Trwa wysyłanie wielu plików", "server_busy"),
    ("Trwa przetwarzanie innych zdjęć", "server_busy"),
    ("Trwa przetwarzanie innych filmów", "server_busy"),
    (
        "Eksport danych jest już przygotowywany",
        "export_in_progress",
    ),
    (
        "czeka na sprawdzenie i nie jest jeszcze widoczny",
        "awaiting_check",
    ),
    ("Zwolnij chwilę. Bespotted", "spot_pace"),
    ("Zwolnij chwilę z odpowiedziami", "reply_pace"),
    ("Dzisiejszy limit pinezek", "spot_daily_limit"),
    ("Ten sam opis już dziś dodałeś", "duplicate_caption"),
    (
        "Masz już zaplanowany wpis z tym samym opisem",
        "duplicate_scheduled",
    ),
    ("Nie wysyłaj tej samej odpowiedzi", "duplicate_reply"),
    ("nie listę linków", "link_list"),
    ("wygląda jak automatyczny spam", "spam_like"),
    ("usuń powtarzające się znaki", "repeated_characters"),
    ("Tekst jest za długi do sprawdzenia", "text_too_long"),
    ("Opis musi mieć 1-280 znaków", "caption_length"),
    ("Odpowiedź musi mieć 1-280 znaków", "reply_length"),
    ("Termin i miejsce mogą mieć maksymalnie", "meetup_length"),
    ("Tematy nie mogą być dłuższe", "topics_length"),
    ("Odpowiadaj w głównym wątku komentarza", "reply_depth"),
    (
        "Dodaj zdjęcie lub film do wydarzenia",
        "event_media_required",
    ),
    ("Podaj datę i godzinę wydarzenia", "event_time_required"),
    (
        "Wydarzenie musi zacząć się po publikacji",
        "event_before_publish",
    ),
    ("Wydarzenie może zacząć się najwyżej", "event_too_far"),
    ("Podaj datę i godzinę publikacji", "schedule_time_required"),
    ("Wpis można zaplanować najwyżej", "schedule_too_far"),
    ("Nazwa profilu musi mieć 1-64 znaki", "name_length"),
    ("Ta nazwa jest zarezerwowana", "name_reserved"),
    ("Tag musi mieć 3-20 znaków", "handle_format"),
    ("Ten tag jest już zajęty", "handle_taken"),
    ("Ten tag jest zarezerwowany", "handle_reserved"),
    ("Status jest za długi", "status_length"),
    ("Najpierw uzupełnij profil", "profile_required"),
    ("Nie masz jeszcze profilu", "profile_required"),
    ("Zdjęcie jest za duże", "image_too_large"),
    ("Przetworzony obraz przekracza limit", "image_too_large"),
    ("Film jest za duży", "video_too_large"),
    ("Przetworzony film przekracza limit", "video_too_large"),
    ("Obsługiwane są tylko obrazy", "image_unsupported"),
    ("nie odpowiada formatowi obrazu", "image_unsupported"),
    ("Do jednego wpisu można dodać najwyżej", "too_many_pictures"),
    (
        "Film nie może być w jednym wpisie ze zdjęciami",
        "video_with_pictures",
    ),
    ("Zdjęcia są razem za duże", "pictures_too_large"),
    ("Obsługiwane są filmy", "video_unsupported"),
    ("nie odpowiada formatowi wideo", "video_unsupported"),
    ("Plik obrazu jest", "image_unreadable"),
    ("Nie można odczytać wymiarów obrazu", "image_unreadable"),
    ("Nie można odczytać orientacji obrazu", "image_unreadable"),
    (
        "Obraz ma nieprawidłowe lub zbyt duże wymiary",
        "image_unreadable",
    ),
    ("Nie można bezpiecznie zapisać obrazu", "image_unreadable"),
    ("Plik wideo jest pusty", "video_unreadable"),
    ("Plik nie zawiera obrazu wideo", "video_unreadable"),
    ("Nie można odczytać metadanych filmu", "video_unreadable"),
    ("Nie można odczytać długości filmu", "video_unreadable"),
    ("Przetworzony film jest pusty", "video_unreadable"),
    ("Nie udało się sprawdzić filmu", "video_unreadable"),
    ("Wysyłanie pliku trwało zbyt długo", "upload_timeout"),
    ("Zaakceptuj aktualną wersję dokumentów", "terms_required"),
    ("zaakceptuj aktualny regulamin", "terms_required"),
    ("Bespotted jest dostępne dla osób 16+", "age_required"),
    ("Nie znaleziono spotu", "spot_not_found"),
    ("Nie znaleziono wpisu.", "spot_not_found"),
    ("Nie znaleziono wpisu albo", "spot_not_found"),
    ("Nie znaleziono komentarza", "reply_not_found"),
    ("Nie znaleziono użytkownika.", "user_not_found"),
    ("Wyjaśnienie może mieć maksymalnie", "report_details_length"),
    ("Powód zgłoszenia jest za długi", "report_details_length"),
    ("zgłaszasz w dobrej wierze", "report_good_faith"),
    ("Wiadomość musi mieć 3-2000 znaków", "feedback_length"),
    (
        "Powiadomienia w przeglądarce są wyłączone",
        "web_push_disabled",
    ),
];

pub(crate) fn reason_for(message: &str) -> Option<&'static str> {
    ERROR_REASONS
        .iter()
        .find(|(fragment, _)| message.contains(fragment))
        .map(|(_, reason)| *reason)
}
