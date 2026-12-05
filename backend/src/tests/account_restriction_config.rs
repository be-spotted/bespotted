use super::*;

fn parse(
    enabled: Option<&str>,
    solo: Option<&str>,
    admins: usize,
) -> Result<AccountRestrictionConfig> {
    parse_account_restriction_config(enabled, solo, admins)
}

#[test]
fn defaults_keep_dual_review_mode() {
    let config = parse(None, None, 3).unwrap();
    assert!(config.enabled);
    assert!(!config.solo_operator);
    assert!(parse(Some("true"), Some("false"), 3).is_ok());
}

#[test]
fn disabled_mode_is_unchanged() {
    let config = parse(Some("false"), None, 1).unwrap();
    assert!(!config.enabled);
    assert!(!config.solo_operator);
    assert!(parse(Some("false"), Some("false"), 0).is_ok());
}

#[test]
fn solo_mode_needs_enabled_restrictions_and_exactly_one_admin() {
    let config = parse(Some("true"), Some("true"), 1).unwrap();
    assert!(config.enabled);
    assert!(config.solo_operator);
    assert!(parse(None, Some("true"), 1).is_ok());

    assert!(parse(Some("false"), Some("true"), 1).is_err());
    assert!(parse(Some("true"), Some("true"), 0).is_err());
    assert!(parse(Some("true"), Some("true"), 2).is_err());
    assert!(parse(Some("true"), Some("true"), 3).is_err());
}

#[test]
fn flags_accept_only_exact_true_or_false() {
    for invalid in ["TRUE", "1", "yes", "", "True"] {
        assert!(
            parse(Some(invalid), None, 3).is_err(),
            "enabled {invalid:?}"
        );
        assert!(parse(None, Some(invalid), 1).is_err(), "solo {invalid:?}");
    }
}

#[test]
fn production_accepts_solo_in_place_of_three_admins() {
    let mut config = production_config();
    config.admin_user_ids_count = 1;
    assert!(validate_production_backend_config_for_environment(&config, true).is_err());

    config.account_restrictions_solo_operator = true;
    assert!(validate_production_backend_config_for_environment(&config, true).is_ok());

    config.admin_user_ids_count = 2;
    assert!(validate_production_backend_config_for_environment(&config, true).is_err());

    config.admin_user_ids_count = 1;
    config.account_restrictions_enabled = false;
    assert!(validate_production_backend_config_for_environment(&config, true).is_err());
}

fn production_config() -> ProductionBackendConfig<'static> {
    ProductionBackendConfig {
        database_url: "postgres://bespotted:strong-unique-production-password@db/bespotted",
        issuer: "https://clerk.be-spotted.org",
        clerk_api_base_url: "https://api.clerk.com/v1",
        clerk_secret_key: Some("sk_live_test-only-long-secret-value"),
        authorized_parties_count: 1,
        public_base_url: Some("https://api.be-spotted.org"),
        tile_public_base_url: Some("https://api.be-spotted.org/tiles"),
        tile_upstream_base_url: "https://tiles.openfreemap.org",
        openai_api_key: Some("configured"),
        openai_api_url: "https://api.openai.com/v1/moderations",
        polish_guard_api_url: Some("http://moderation-pl/predict"),
        moderation_judge_url: None,
        moderation_fail_open: false,
        legal_documents_approved: true,
        media_url_signing_secret: Some("pK8u3CXwMta1BvQ7zY2HsN4eL9rD6fJ0gW5cSxUqEoI7A2mZ"),
        admin_user_ids_count: 3,
        account_restrictions_enabled: true,
        account_restrictions_solo_operator: false,
        metrics_bearer_token: Some("vQ9tR2nF8mZ4xK7sW1cD6pL3hJ0uY5bE9aG2oI8qT4rN7fX"),
        rate_limit_bypass_user_ids_count: 0,
    }
}
