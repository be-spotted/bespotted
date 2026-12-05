use crate::*;

pub(crate) struct ProductionBackendConfig<'a> {
    pub(crate) database_url: &'a str,
    pub(crate) issuer: &'a str,
    pub(crate) clerk_api_base_url: &'a str,
    pub(crate) clerk_secret_key: Option<&'a str>,
    pub(crate) authorized_parties_count: usize,
    pub(crate) public_base_url: Option<&'a str>,
    pub(crate) tile_public_base_url: Option<&'a str>,
    pub(crate) tile_upstream_base_url: &'a str,
    pub(crate) openai_api_key: Option<&'a str>,
    pub(crate) openai_api_url: &'a str,
    pub(crate) polish_guard_api_url: Option<&'a str>,
    pub(crate) moderation_judge_url: Option<&'a str>,
    pub(crate) moderation_fail_open: bool,
    pub(crate) legal_documents_approved: bool,
    pub(crate) media_url_signing_secret: Option<&'a str>,
    pub(crate) admin_user_ids_count: usize,
    pub(crate) account_restrictions_enabled: bool,
    pub(crate) account_restrictions_solo_operator: bool,
    pub(crate) metrics_bearer_token: Option<&'a str>,
    pub(crate) rate_limit_bypass_user_ids_count: usize,
}

pub(crate) fn is_production_environment() -> bool {
    env::var("BESPOTTED_ENV").is_ok_and(|value| value.trim().eq_ignore_ascii_case("production"))
}

pub(crate) fn validate_production_backend_config(
    config: &ProductionBackendConfig<'_>,
) -> Result<()> {
    validate_production_backend_config_for_environment(config, is_production_environment())
}

pub(crate) fn validate_production_backend_config_for_environment(
    config: &ProductionBackendConfig<'_>,
    production: bool,
) -> Result<()> {
    if !production {
        return Ok(());
    }

    require_exact_deployment_url("CLERK_ISSUER", config.issuer, "clerk.be-spotted.org", "/")?;
    require_exact_deployment_url(
        "CLERK_BACKEND_API_URL",
        config.clerk_api_base_url,
        "api.clerk.com",
        "/v1",
    )?;
    if !config
        .clerk_secret_key
        .is_some_and(|secret| secret.starts_with("sk_live_") && secret.len() >= 32)
    {
        anyhow::bail!(
            "Production CLERK_SECRET_KEY must be a live backend key used for durable account deletion"
        );
    }
    if config.authorized_parties_count == 0 {
        anyhow::bail!("Production backend requires CLERK_AUTHORIZED_PARTIES");
    }
    if config.admin_user_ids_count == 0 {
        anyhow::bail!("Production backend requires at least one ADMIN_USER_IDS entry");
    }
    if config.account_restrictions_solo_operator
        && (!config.account_restrictions_enabled || config.admin_user_ids_count != 1)
    {
        anyhow::bail!(
            "Production solo-operator account bans require ACCOUNT_RESTRICTIONS_ENABLED=true and exactly one ADMIN_USER_IDS entry"
        );
    }
    if config.account_restrictions_enabled
        && !config.account_restrictions_solo_operator
        && config.admin_user_ids_count < 3
    {
        anyhow::bail!(
            "Production account restrictions require at least three distinct ADMIN_USER_IDS entries"
        );
    }
    require_exact_deployment_url(
        "PUBLIC_BASE_URL",
        config.public_base_url.unwrap_or_default(),
        "api.be-spotted.org",
        "/",
    )?;
    require_exact_deployment_url(
        "TILE_PUBLIC_BASE_URL",
        config.tile_public_base_url.unwrap_or_default(),
        "api.be-spotted.org",
        "/tiles",
    )?;
    require_https(
        "TILE_UPSTREAM_BASE_URL",
        Some(config.tile_upstream_base_url),
    )?;
    let database_url = reqwest::Url::parse(config.database_url)
        .context("Production DATABASE_URL must be a valid PostgreSQL URL")?;
    if !matches!(database_url.scheme(), "postgres" | "postgresql")
        || database_url.username().is_empty()
        || database_url
            .password()
            .is_none_or(|password| password.len() < 24)
        || database_url.host_str().is_none()
        || database_url.path().trim_matches('/').is_empty()
        || config.database_url.contains("bespotted-dev-change-me")
    {
        anyhow::bail!(
            "Production DATABASE_URL requires PostgreSQL, a database name and a unique password of at least 24 characters"
        );
    }
    if config.rate_limit_bypass_user_ids_count > 0 {
        anyhow::bail!("Production backend forbids RATE_LIMIT_BYPASS_USER_IDS");
    }
    let official_publishers =
        rate_limit_bypass_user_ids(&env::var(OFFICIAL_PUBLISHER_USER_IDS_ENV).unwrap_or_default());
    if official_publishers.len() > MAX_OFFICIAL_PUBLISHERS {
        anyhow::bail!(
            "OFFICIAL_PUBLISHER_USER_IDS allows at most {MAX_OFFICIAL_PUBLISHERS} accounts"
        );
    }
    let polish_guard_api_url = config
        .polish_guard_api_url
        .ok_or_else(|| anyhow::anyhow!("Production backend requires POLISH_GUARD_API_URL"))?;
    if config.openai_api_key.is_some() {
        require_https("OPENAI_MODERATION_API_URL", Some(config.openai_api_url))?;
    }
    require_private_guard_url(polish_guard_api_url)?;
    if let Some(judge_url) = config.moderation_judge_url {
        require_private_judge_url(judge_url)?;
    }
    if config.moderation_fail_open {
        anyhow::bail!("Production backend requires MODERATION_FAIL_OPEN=false");
    }
    if !config.legal_documents_approved {
        anyhow::bail!("Production backend requires LEGAL_DOCUMENTS_APPROVED=true");
    }
    if !config
        .media_url_signing_secret
        .is_some_and(is_strong_media_signing_secret)
    {
        anyhow::bail!(
            "Production MEDIA_URL_SIGNING_SECRET must contain at least 43 high-entropy characters"
        );
    }
    if !config
        .metrics_bearer_token
        .is_some_and(is_strong_media_signing_secret)
    {
        anyhow::bail!(
            "Production METRICS_BEARER_TOKEN must contain at least 43 high-entropy characters"
        );
    }
    Ok(())
}

fn require_private_guard_url(value: &str) -> Result<()> {
    let parsed = reqwest::Url::parse(value.trim())
        .context("Production POLISH_GUARD_API_URL must be a valid URL")?;
    if !parsed.username().is_empty()
        || parsed.password().is_some()
        || parsed.path() != "/predict"
        || parsed.query().is_some()
        || parsed.fragment().is_some()
    {
        anyhow::bail!(
            "Production POLISH_GUARD_API_URL must end exactly in /predict and contain no credentials"
        );
    }
    match (parsed.scheme(), parsed.host_str()) {
        ("https", Some(_)) => Ok(()),
        ("http", Some("moderation-pl")) => Ok(()),
        ("http", Some("127.0.0.1" | "[::1]" | "::1")) => Ok(()),
        _ => anyhow::bail!(
            "Production POLISH_GUARD_API_URL must use HTTPS, the private Compose service, or an exact loopback address"
        ),
    }
}

// The judge runs on another host, reached over Tailscale, which encrypts the
// link itself. Plain HTTP is allowed only to a tailnet or loopback address.
fn require_private_judge_url(value: &str) -> Result<()> {
    let parsed = reqwest::Url::parse(value.trim())
        .context("Production MODERATION_JUDGE_URL must be a valid URL")?;
    if !parsed.username().is_empty()
        || parsed.password().is_some()
        || parsed.path() != "/v1/chat/completions"
        || parsed.query().is_some()
        || parsed.fragment().is_some()
    {
        anyhow::bail!(
            "Production MODERATION_JUDGE_URL must end exactly in /v1/chat/completions and contain no credentials"
        );
    }
    let host = parsed.host_str().unwrap_or_default();
    let tailnet = match host.trim_matches(['[', ']']).parse::<std::net::IpAddr>() {
        Ok(std::net::IpAddr::V4(address)) => {
            address.is_loopback()
                || (address.octets()[0] == 100 && address.octets()[1] & 0xc0 == 64)
        }
        Ok(std::net::IpAddr::V6(address)) => {
            address.is_loopback() || address.segments()[..3] == [0xfd7a, 0x115c, 0xa1e0]
        }
        Err(_) => host.to_ascii_lowercase().ends_with(".ts.net"),
    };
    match parsed.scheme() {
        "https" if !host.is_empty() => Ok(()),
        "http" if tailnet => Ok(()),
        _ => anyhow::bail!(
            "Production MODERATION_JUDGE_URL must use HTTPS, or HTTP to a Tailscale or loopback address"
        ),
    }
}

fn require_exact_deployment_url(
    label: &str,
    value: &str,
    expected_host: &str,
    expected_path: &str,
) -> Result<()> {
    let expected_path = if expected_path == "/" {
        ""
    } else {
        expected_path
    };
    let expected = format!("https://{expected_host}{expected_path}");
    let value = value.trim();
    let normalized = value
        .strip_suffix('/')
        .filter(|_| !value.ends_with("//"))
        .unwrap_or(value);
    let valid = normalized == expected && reqwest::Url::parse(value).is_ok();
    if !valid {
        anyhow::bail!(
            "Production {label} must identify exactly https://{expected_host}{expected_path}"
        );
    }
    Ok(())
}

pub(crate) fn require_https(label: &str, value: Option<&str>) -> Result<()> {
    let value = value.map(str::trim).filter(|value| !value.is_empty());
    let parsed = value.and_then(|value| reqwest::Url::parse(value).ok());
    if parsed.as_ref().is_none_or(|url| {
        url.scheme() != "https"
            || !url.username().is_empty()
            || url.password().is_some()
            || url.host_str().is_none_or(reserved_hostname)
    }) {
        anyhow::bail!("Production {label} must be a non-empty HTTPS URL");
    }
    Ok(())
}

fn reserved_hostname(hostname: &str) -> bool {
    let host = hostname.trim_end_matches('.').to_ascii_lowercase();
    ["localhost", "example.com", "example.net", "example.org"]
        .iter()
        .any(|name| host == *name || host.ends_with(&format!(".{name}")))
        || [".localhost", ".invalid", ".test", ".example"]
            .iter()
            .any(|suffix| host.ends_with(suffix))
}
