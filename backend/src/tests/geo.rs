use super::*;

#[test]
fn parse_bool_understands_common_truthy_tokens() {
    assert!(parse_bool("true"));
    assert!(parse_bool("TRUE"));
    assert!(parse_bool("yes"));
    assert!(parse_bool("on"));
    assert!(parse_bool("tak"));
    assert!(parse_bool("1"));
    assert!(!parse_bool("false"));
    assert!(!parse_bool("0"));
    assert!(!parse_bool("random"));
}

#[test]
fn parse_spot_ttl_hours_clamps_and_trims() {
    assert_eq!(
        parse_spot_ttl_hours(None).expect("default ttl should parse"),
        31 * 24
    );
    assert_eq!(
        parse_spot_ttl_hours(Some("  5 ")).expect("explicit ttl should parse"),
        5
    );
    assert_eq!(
        parse_spot_ttl_hours(Some("0")).expect("below min should clamp"),
        MIN_SPOT_TTL_HOURS
    );
    assert_eq!(
        parse_spot_ttl_hours(Some("10000")).expect("above max should clamp"),
        MAX_SPOT_TTL_DAYS * 24
    );
    assert!(parse_spot_ttl_hours(Some("abc")).is_err());
}

#[test]
fn normalize_spot_visibility_handles_input() {
    assert_eq!(
        normalize_spot_visibility(None).expect("default visibility"),
        "public"
    );
    assert_eq!(
        normalize_spot_visibility(Some(" FOLLOWERS ")).expect("follower visibility"),
        "followers"
    );
    assert_eq!(
        normalize_spot_visibility(Some("")).expect("empty maps to public"),
        "public"
    );
    assert!(normalize_spot_visibility(Some("private")).is_err());
}

#[test]
fn normalize_topics_deduplicates_and_normalizes() {
    assert_eq!(
        normalize_topics("  Kawa, #kawa, #POMOC, meetup, ,, ,".to_string()),
        "kawa,pomoc,meetup"
    );
}

#[test]
fn spot_topics_allow_five_unique_values_and_reject_the_sixth() {
    assert_eq!(
        validate_spot_topics("jeden,dwa,trzy,cztery,pięć".to_string()).unwrap(),
        "jeden,dwa,trzy,cztery,pięć"
    );
    assert!(matches!(
        validate_spot_topics("jeden,dwa,trzy,cztery,pięć,sześć".to_string()),
        Err(ApiError::BadRequest(_))
    ));
    assert!(validate_spot_topics("jeden,jeden,dwa".to_string()).is_ok());
}

#[test]
fn normalized_human_text_collapses_spaces_and_lowercases() {
    let normalized = normalized_human_text("  Witam\nSie\tŚwiat  ");
    assert_eq!(normalized, "witam sie świat");
}

#[test]
fn topic_icon_uses_fallback_value() {
    assert_eq!(topic_icon("nieznane"), "forum-outline");
    assert_eq!(topic_icon("spotkanie"), "account-group-outline");
}
