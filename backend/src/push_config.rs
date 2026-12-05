use crate::secrets::load_optional_secret;
use crate::*;
use base64::{Engine as _, engine::general_purpose::URL_SAFE_NO_PAD};
use ring::{
    rand::SystemRandom,
    signature::{ECDSA_P256_SHA256_FIXED_SIGNING, EcdsaKeyPair, KeyPair},
};
use tokio::sync::Notify;

pub(crate) const DEFAULT_EXPO_PUSH_API_URL: &str = "https://exp.host/--/api/v2/push";
const DEFAULT_PUSH_MAX_PER_USER_PER_HOUR: u64 = 10;
const VAPID_TOKEN_LIFETIME_SECONDS: i64 = 12 * 60 * 60;

pub(crate) struct PushConfig {
    pub(crate) delivery_enabled: bool,
    pub(crate) expo_api_base_url: String,
    pub(crate) expo_access_token: Option<String>,
    pub(crate) vapid: Option<VapidKey>,
    pub(crate) max_per_user_per_hour: i64,
    pub(crate) allow_any_web_push_host: bool,
}

impl PushConfig {
    pub(crate) fn from_env() -> Result<Self> {
        let delivery_enabled = match env::var("PUSH_DELIVERY_ENABLED") {
            Ok(value) => match value.trim() {
                "true" => true,
                "false" => false,
                _ => anyhow::bail!("PUSH_DELIVERY_ENABLED must be exactly true or false"),
            },
            Err(env::VarError::NotPresent) => true,
            Err(error) => return Err(error.into()),
        };
        let expo_api_base_url = env::var("EXPO_PUSH_API_URL")
            .ok()
            .map(|value| value.trim().trim_end_matches('/').to_owned())
            .filter(|value| !value.is_empty())
            .unwrap_or_else(|| DEFAULT_EXPO_PUSH_API_URL.into());
        let expo_access_token =
            load_optional_secret("EXPO_ACCESS_TOKEN", "EXPO_ACCESS_TOKEN_FILE")?;
        let vapid_private_key =
            load_optional_secret("VAPID_PRIVATE_KEY", "VAPID_PRIVATE_KEY_FILE")?;
        let vapid_subject = env::var("VAPID_SUBJECT")
            .ok()
            .map(|value| value.trim().to_owned())
            .filter(|value| !value.is_empty());
        let vapid = match (vapid_private_key, vapid_subject) {
            (Some(key), Some(subject)) => Some(VapidKey::from_base64url(&key, &subject)?),
            (Some(_), None) => anyhow::bail!("VAPID_SUBJECT is required when a VAPID key is set"),
            (None, _) => None,
        };
        let max_per_user_per_hour = match env::var("PUSH_MAX_PER_USER_PER_HOUR") {
            Ok(raw) => {
                let value = raw
                    .trim()
                    .parse::<u64>()
                    .context("PUSH_MAX_PER_USER_PER_HOUR must be an integer")?;
                if !(1..=60).contains(&value) {
                    anyhow::bail!("PUSH_MAX_PER_USER_PER_HOUR must be between 1 and 60");
                }
                value
            }
            Err(_) => DEFAULT_PUSH_MAX_PER_USER_PER_HOUR,
        };
        Ok(Self {
            delivery_enabled,
            expo_api_base_url,
            expo_access_token,
            vapid,
            max_per_user_per_hour: max_per_user_per_hour as i64,
            allow_any_web_push_host: false,
        })
    }
}

pub(crate) struct PushService {
    pub(crate) config: PushConfig,
    pub(crate) client: reqwest::Client,
    wake: Notify,
}

impl PushService {
    pub(crate) fn new(config: PushConfig) -> Result<Self> {
        let client = reqwest::Client::builder()
            .connect_timeout(StdDuration::from_secs(5))
            .timeout(StdDuration::from_secs(15))
            .redirect(reqwest::redirect::Policy::none())
            .user_agent("bespotted-push/0.1")
            .build()?;
        Ok(Self {
            config,
            client,
            wake: Notify::new(),
        })
    }

    pub(crate) fn wake(&self) {
        self.wake.notify_one();
    }

    pub(crate) async fn woken(&self) {
        self.wake.notified().await;
    }
}

pub(crate) struct VapidKey {
    key_pair: EcdsaKeyPair,
    rng: SystemRandom,
    pub(crate) public_key: String,
    subject: String,
}

impl VapidKey {
    /// `private_key` is a base64url PKCS#8 DER P-256 key that includes its
    /// public key, as Node and OpenSSL export it.
    pub(crate) fn from_base64url(private_key: &str, subject: &str) -> Result<Self> {
        if !(subject.starts_with("mailto:") || subject.starts_with("https://")) {
            anyhow::bail!("VAPID_SUBJECT must start with mailto: or https://");
        }
        let der = URL_SAFE_NO_PAD
            .decode(private_key.trim().trim_end_matches('='))
            .context("VAPID private key must be base64url")?;
        let rng = SystemRandom::new();
        let key_pair = EcdsaKeyPair::from_pkcs8(&ECDSA_P256_SHA256_FIXED_SIGNING, &der, &rng)
            .map_err(|_| anyhow::anyhow!("VAPID private key must be a PKCS#8 P-256 key"))?;
        let public_key = URL_SAFE_NO_PAD.encode(key_pair.public_key().as_ref());
        Ok(Self {
            key_pair,
            rng,
            public_key,
            subject: subject.to_owned(),
        })
    }

    pub(crate) fn authorization(&self, endpoint: &reqwest::Url) -> Result<String> {
        let audience = endpoint.origin().ascii_serialization();
        let header = URL_SAFE_NO_PAD.encode(br#"{"typ":"JWT","alg":"ES256"}"#);
        let claims = serde_json::json!({
            "aud": audience,
            "exp": Utc::now().timestamp() + VAPID_TOKEN_LIFETIME_SECONDS,
            "sub": self.subject,
        });
        let claims = URL_SAFE_NO_PAD.encode(claims.to_string());
        let signing_input = format!("{header}.{claims}");
        let signature = self
            .key_pair
            .sign(&self.rng, signing_input.as_bytes())
            .map_err(|_| anyhow::anyhow!("VAPID signing failed"))?;
        let signature = URL_SAFE_NO_PAD.encode(signature.as_ref());
        Ok(format!(
            "vapid t={signing_input}.{signature}, k={}",
            self.public_key
        ))
    }
}

pub(crate) fn web_push_host_allowed(url: &reqwest::Url, allow_any_host: bool) -> bool {
    if allow_any_host {
        return matches!(url.scheme(), "http" | "https");
    }
    if url.scheme() != "https"
        || !url.username().is_empty()
        || url.password().is_some()
        || url.port().is_some_and(|port| port != 443)
    {
        return false;
    }
    let Some(host) = url.host_str() else {
        return false;
    };
    let host = host.to_ascii_lowercase();
    host == "fcm.googleapis.com"
        || host == "updates.push.services.mozilla.com"
        || host == "web.push.apple.com"
        || host.ends_with(".push.apple.com")
        || host.ends_with(".notify.windows.com")
}
