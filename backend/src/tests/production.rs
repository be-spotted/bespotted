use super::*;
#[cfg(unix)]
use crate::secrets::secret_file_mode_is_acceptable;

fn valid_config() -> ProductionBackendConfig<'static> {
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

#[test]
fn production_config_rejects_unsafe_values() {
    let mut config = valid_config();
    config.authorized_parties_count = 0;
    assert!(validate_config_as_production(&config).is_err());

    let mut config = valid_config();
    config.clerk_secret_key = None;
    assert!(validate_config_as_production(&config).is_err());

    let mut config = valid_config();
    config.clerk_api_base_url = "https://api.other-clerk.example/v1";
    assert!(validate_config_as_production(&config).is_err());

    let mut config = valid_config();
    config.public_base_url = Some("http://api.be-spotted.org");
    assert!(validate_config_as_production(&config).is_err());

    let mut config = valid_config();
    config.polish_guard_api_url = None;
    assert!(validate_config_as_production(&config).is_err());

    let mut config = valid_config();
    config.openai_api_url = "http://api.openai.com/v1/moderations";
    assert!(validate_config_as_production(&config).is_err());

    let mut config = valid_config();
    config.moderation_fail_open = true;
    assert!(validate_config_as_production(&config).is_err());

    let mut config = valid_config();
    config.legal_documents_approved = false;
    assert!(validate_config_as_production(&config).is_err());

    let mut config = valid_config();
    config.database_url = "postgres://bespotted:bespotted-dev-change-me@db/bespotted";
    assert!(validate_config_as_production(&config).is_err());

    let mut config = valid_config();
    config.database_url = "postgres://bespotted:short@db/bespotted";
    assert!(validate_config_as_production(&config).is_err());

    let mut config = valid_config();
    config.rate_limit_bypass_user_ids_count = 1;
    assert!(validate_config_as_production(&config).is_err());

    let mut config = valid_config();
    config.public_base_url = Some("https://api.example.invalid");
    assert!(validate_config_as_production(&config).is_err());

    let mut config = valid_config();
    config.public_base_url = Some("https://127.0.0.1");
    assert!(validate_config_as_production(&config).is_err());

    let mut config = valid_config();
    config.issuer = "https://user:password@clerk.be-spotted.org";
    assert!(validate_config_as_production(&config).is_err());

    let mut config = valid_config();
    config.media_url_signing_secret = Some("change-me");
    assert!(validate_config_as_production(&config).is_err());

    let mut config = valid_config();
    config.admin_user_ids_count = 0;
    assert!(validate_config_as_production(&config).is_err());

    let mut config = valid_config();
    config.metrics_bearer_token = Some("change-me");
    assert!(validate_config_as_production(&config).is_err());

    let mut config = valid_config();
    config.issuer = "https://wanted-drum-58.clerk.accounts.dev";
    assert!(validate_config_as_production(&config).is_err());
}

#[test]
fn production_config_rejects_foreign_or_ambiguous_deployment_identity() {
    for issuer in [
        "https://clerk.other-live-domain.org",
        "https://clerk.be-spotted.org/path",
        "https://clerk.be-spotted.org?tenant=other",
    ] {
        let mut config = valid_config();
        config.issuer = issuer;
        assert!(validate_config_as_production(&config).is_err());
    }
    for public_url in [
        "https://api.other-live-domain.org",
        "https://user@api.be-spotted.org",
        "https://api.be-spotted.org:443",
    ] {
        let mut config = valid_config();
        config.public_base_url = Some(public_url);
        assert!(validate_config_as_production(&config).is_err());
    }
    for tile_url in [
        "https://api.other-live-domain.org/tiles",
        "https://api.be-spotted.org/other",
        "https://api.be-spotted.org/tiles#fragment",
    ] {
        let mut config = valid_config();
        config.tile_public_base_url = Some(tile_url);
        assert!(validate_config_as_production(&config).is_err());
    }
}

#[test]
fn deployment_identity_allows_only_one_optional_trailing_slash() {
    let mut config = valid_config();
    config.issuer = "https://clerk.be-spotted.org/";
    config.public_base_url = Some("https://api.be-spotted.org/");
    config.tile_public_base_url = Some("https://api.be-spotted.org/tiles/");
    assert!(validate_config_as_production(&config).is_ok());

    config.tile_public_base_url = Some("https://api.be-spotted.org/tiles//");
    assert!(validate_config_as_production(&config).is_err());
}

#[test]
fn production_config_accepts_https_fail_closed_setup() {
    assert!(validate_config_as_production(&valid_config()).is_ok());
}

#[test]
fn production_config_accepts_host_local_fail_closed_guard() {
    let mut config = valid_config();
    config.polish_guard_api_url = Some("http://127.0.0.1:18081/predict");
    assert!(validate_config_as_production(&config).is_ok());

    for unsafe_url in [
        "http://localhost:18081/predict",
        "http://127.0.0.1:18081/predict?model=other",
        "http://user@127.0.0.1:18081/predict",
        "http://127.0.0.2:18081/predict",
    ] {
        config.polish_guard_api_url = Some(unsafe_url);
        assert!(validate_config_as_production(&config).is_err());
    }
}

#[test]
fn production_judge_url_is_optional_and_stays_on_the_tailnet() {
    let mut config = valid_config();
    for safe_url in [
        "http://100.64.0.10:8095/v1/chat/completions",
        "http://machine.example.ts.net:8095/v1/chat/completions",
        "http://[fd7a:115c:a1e0::1]:8095/v1/chat/completions",
        "http://127.0.0.1:8095/v1/chat/completions",
        "https://judge.example.org/v1/chat/completions",
    ] {
        config.moderation_judge_url = Some(safe_url);
        assert!(validate_config_as_production(&config).is_ok(), "{safe_url}");
    }
    for unsafe_url in [
        "http://203.0.113.5:8095/v1/chat/completions",
        "http://100.200.0.1:8095/v1/chat/completions",
        "http://judge.internal:8095/v1/chat/completions",
        "http://100.64.0.10:8095/health",
        "http://user:pass@100.64.0.10:8095/v1/chat/completions",
        "http://100.64.0.10:8095/v1/chat/completions?debug=1",
    ] {
        config.moderation_judge_url = Some(unsafe_url);
        assert!(
            validate_config_as_production(&config).is_err(),
            "{unsafe_url}"
        );
    }
}

#[test]
fn production_requires_three_distinct_account_reviewers() {
    let mut config = valid_config();
    config.admin_user_ids_count = 2;
    assert!(validate_config_as_production(&config).is_err());

    config.admin_user_ids_count = 3;
    assert!(validate_config_as_production(&config).is_ok());
}

#[test]
fn production_accepts_one_operator_only_when_new_account_restrictions_are_disabled() {
    let mut config = valid_config();
    config.admin_user_ids_count = 1;
    assert!(validate_config_as_production(&config).is_err());

    config.account_restrictions_enabled = false;
    assert!(validate_config_as_production(&config).is_ok());

    config.admin_user_ids_count = 0;
    assert!(validate_config_as_production(&config).is_err());
}

#[cfg(unix)]
#[test]
fn credential_file_modes_accept_compose_secrets_but_reject_public_host_files() {
    use std::path::Path;

    assert!(secret_file_mode_is_acceptable(
        Path::new("/run/secrets/clerk-secret-key"),
        0o100444,
    ));
    assert!(!secret_file_mode_is_acceptable(
        Path::new("/run/secrets/clerk-secret-key"),
        0o100644,
    ));
    assert!(secret_file_mode_is_acceptable(
        Path::new("/var/lib/bespotted/secrets/clerk-secret-key"),
        0o100600,
    ));
    assert!(!secret_file_mode_is_acceptable(
        Path::new("/var/lib/bespotted/secrets/clerk-secret-key"),
        0o100644,
    ));
}

#[test]
fn development_does_not_require_release_legal_or_domain_identity() {
    let mut config = valid_config();
    config.legal_documents_approved = false;
    config.issuer = "http://127.0.0.1:9999";
    config.public_base_url = None;
    assert!(validate_production_backend_config_for_environment(&config, false).is_ok());
}

fn validate_config_as_production(config: &ProductionBackendConfig<'_>) -> Result<()> {
    validate_production_backend_config_for_environment(config, true)
}
