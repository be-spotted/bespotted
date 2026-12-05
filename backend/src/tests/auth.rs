use super::*;

#[test]
fn authorized_parties_validate_azp_only_when_clerk_includes_it() {
    let parties =
        parse_authorized_parties("https://app.example.com, app.bespotted.mobile").unwrap();

    assert!(authorized_party_allowed(
        Some("app.bespotted.mobile"),
        &parties
    ));
    assert!(!authorized_party_allowed(
        Some("https://evil.example"),
        &parties
    ));
    assert!(authorized_party_allowed(None, &parties));
    assert!(authorized_party_allowed(None, &[]));
}

#[test]
fn authorized_parties_reject_wildcards() {
    assert!(parse_authorized_parties("*").is_err());
}

#[test]
fn unknown_jwks_keys_are_refresh_throttled_after_a_fetch() {
    assert!(!jwks_refresh_is_throttled(&CachedJwks::default()));
    let cached = CachedJwks {
        set: Some(JwkSet { keys: Vec::new() }),
        refreshed_at: Some(Instant::now()),
        refresh_attempted_at: None,
    };
    assert!(jwks_refresh_is_throttled(&cached));
}

#[test]
fn cached_jwks_refresh_after_an_hour_and_not_after_every_failure() {
    let keys = || Some(JwkSet { keys: Vec::new() });
    let hours_ago = Instant::now().checked_sub(StdDuration::from_secs(7_200));
    assert!(!jwks_refresh_is_due(&CachedJwks::default()));
    assert!(!jwks_refresh_is_due(&CachedJwks {
        set: keys(),
        refreshed_at: Some(Instant::now()),
        refresh_attempted_at: None,
    }));
    assert!(jwks_refresh_is_due(&CachedJwks {
        set: keys(),
        refreshed_at: hours_ago,
        refresh_attempted_at: None,
    }));
    assert!(!jwks_refresh_is_due(&CachedJwks {
        set: keys(),
        refreshed_at: hours_ago,
        refresh_attempted_at: Some(Instant::now()),
    }));
}
