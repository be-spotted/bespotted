use super::*;

#[test]
fn moderation_cache_key_ignores_spacing_but_keeps_case() {
    let key = moderation_cache_key("openai", "model", "  Hej   Tam  ");
    assert_eq!(key, moderation_cache_key("openai", "model", "Hej Tam"));
    assert_ne!(key, moderation_cache_key("openai", "model", "hej tam"));
    assert!(!key.contains("Hej Tam"), "cache keys must not retain UGC");
}

#[test]
fn provider_statuses_map_to_bounded_outcomes() {
    for (status, expected) in [
        (401, ModerationOutcome::Upstream4xx),
        (429, ModerationOutcome::RateLimited),
        (503, ModerationOutcome::Upstream5xx),
        (302, ModerationOutcome::InvalidResponse),
    ] {
        assert_eq!(ModerationFailure::from_status(status).0, expected);
    }
}

#[test]
fn human_text_accepts_normal_neighborhood_post() {
    assert!(
        ensure_human_text(
            "Kto zgubil klucze przy sklepie? Zostawilem u obslugi.",
            "Opis spotu",
        )
        .is_ok()
    );
}

#[test]
fn human_text_rejects_link_dump() {
    assert!(
        ensure_human_text(
            "https://example.com www.example.org http://example.net",
            "Opis spotu",
        )
        .is_err()
    );
}

#[test]
fn human_text_counts_one_www_link_once() {
    for caption in [
        "Koncert w sobote https://www.example.pl/koncert",
        "Koncert w sobote http://www.example.pl/koncert",
        "Koncert w sobote www.example.pl/koncert",
        "Koncert w sobote https://example.pl/koncert",
    ] {
        assert!(
            ensure_human_text(caption, "Opis spotu").is_ok(),
            "{caption}"
        );
    }
}

#[test]
fn human_text_rejects_two_links_in_any_form() {
    for caption in [
        "https://www.example.pl https://www.example.org",
        "https://www.example.pl www.example.org",
        "http://www.example.pl https://example.org",
        "www.example.pl www.example.org",
        "https://www.example.pl,https://www.example.org",
    ] {
        assert!(
            ensure_human_text(caption, "Opis spotu").is_err(),
            "{caption}"
        );
    }
}

#[test]
fn human_text_rejects_repeated_noise() {
    assert!(ensure_human_text("aaaaaaaaaaaaaa", "Odpowiedź").is_err());
}
