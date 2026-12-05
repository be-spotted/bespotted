use crate::*;

pub(crate) const PUSH_REGISTER_ACTION: &str = "push_register";
const PUSH_REGISTER_LIMIT: i64 = 30;
const PUSH_SUBSCRIPTIONS_PER_USER: i64 = 10;
const WEB_PUSH_ENDPOINT_MAX_CHARS: usize = 1024;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PushRegistrationInput {
    pub(crate) platform: String,
    pub(crate) token: Option<String>,
    pub(crate) endpoint: Option<String>,
    pub(crate) keys: Option<WebPushKeysInput>,
    pub(crate) locale: Option<String>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct WebPushKeysInput {
    pub(crate) p256dh: String,
    pub(crate) auth: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PushUnregisterInput {
    pub(crate) token: Option<String>,
    pub(crate) endpoint: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PushConfigResponse {
    pub(crate) web_push_public_key: Option<String>,
}

pub(crate) async fn get_push_config(State(state): State<AppState>) -> Json<PushConfigResponse> {
    Json(PushConfigResponse {
        web_push_public_key: state
            .push
            .config
            .vapid
            .as_ref()
            .map(|vapid| vapid.public_key.clone()),
    })
}

pub(crate) async fn register_push_subscription(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Json(input): Json<PushRegistrationInput>,
) -> Result<StatusCode, ApiError> {
    let subscription = validate_push_registration(&state, input)?;
    require_account_unrestricted(&state.db, &user.0).await?;
    enforce_action_rate_limit(
        &state.db,
        &user.0,
        PUSH_REGISTER_ACTION,
        PUSH_REGISTER_LIMIT,
        ChronoDuration::hours(1),
    )
    .await?;

    let mut transaction = state.db.begin().await.map_err(ApiError::internal)?;
    sqlx::query(
        "INSERT INTO push_subscriptions (id, user_id, platform, token, p256dh, auth, locale)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (token) DO UPDATE SET
            user_id = EXCLUDED.user_id,
            platform = EXCLUDED.platform,
            p256dh = EXCLUDED.p256dh,
            auth = EXCLUDED.auth,
            locale = EXCLUDED.locale,
            last_seen_at = NOW()",
    )
    .bind(Uuid::new_v4().to_string())
    .bind(&user.0)
    .bind(subscription.platform)
    .bind(&subscription.token)
    .bind(&subscription.p256dh)
    .bind(&subscription.auth)
    .bind(subscription.locale)
    .execute(&mut *transaction)
    .await
    .map_err(ApiError::internal)?;
    sqlx::query(
        "DELETE FROM push_subscriptions
         WHERE user_id = $1 AND id NOT IN (
             SELECT id FROM push_subscriptions WHERE user_id = $1
             ORDER BY last_seen_at DESC, created_at DESC LIMIT $2
         )",
    )
    .bind(&user.0)
    .bind(PUSH_SUBSCRIPTIONS_PER_USER)
    .execute(&mut *transaction)
    .await
    .map_err(ApiError::internal)?;
    transaction.commit().await.map_err(ApiError::internal)?;
    Ok(StatusCode::NO_CONTENT)
}

pub(crate) async fn unregister_push_subscription(
    State(state): State<AppState>,
    Json(input): Json<PushUnregisterInput>,
) -> Result<StatusCode, ApiError> {
    let Some(token) = input.token.or(input.endpoint) else {
        return Err(ApiError::BadRequest("Brak tokenu powiadomień.".into()));
    };
    sqlx::query("DELETE FROM push_subscriptions WHERE token = $1")
        .bind(token.trim())
        .execute(&state.db)
        .await
        .map_err(ApiError::internal)?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Debug)]
pub(crate) struct ValidPushSubscription {
    pub(crate) platform: &'static str,
    pub(crate) token: String,
    pub(crate) p256dh: Option<String>,
    pub(crate) auth: Option<String>,
    pub(crate) locale: &'static str,
}

pub(crate) fn validate_push_registration(
    state: &AppState,
    input: PushRegistrationInput,
) -> Result<ValidPushSubscription, ApiError> {
    let locale = match input.locale.as_deref() {
        Some(locale) if locale.trim().to_ascii_lowercase().starts_with("en") => "en",
        _ => "pl",
    };
    let invalid = || ApiError::BadRequest("Nieprawidłowy token powiadomień.".into());
    match input.platform.as_str() {
        "android" | "ios" => {
            let platform = if input.platform == "ios" {
                "ios"
            } else {
                "android"
            };
            let token = input
                .token
                .map(|t| t.trim().to_owned())
                .ok_or_else(invalid)?;
            if !is_expo_push_token(&token) {
                return Err(invalid());
            }
            Ok(ValidPushSubscription {
                platform,
                token,
                p256dh: None,
                auth: None,
                locale,
            })
        }
        "web" => {
            if state.push.config.vapid.is_none() {
                return Err(ApiError::FeatureDisabled(
                    "Powiadomienia w przeglądarce są wyłączone.".into(),
                ));
            }
            let endpoint = input
                .endpoint
                .map(|e| e.trim().to_owned())
                .ok_or_else(invalid)?;
            let keys = input.keys.ok_or_else(invalid)?;
            let url = reqwest::Url::parse(&endpoint).map_err(|_| invalid())?;
            if !endpoint.is_ascii()
                || endpoint.len() > WEB_PUSH_ENDPOINT_MAX_CHARS
                || !web_push_host_allowed(&url, state.push.config.allow_any_web_push_host)
                || decode_web_push_keys(&keys.p256dh, &keys.auth).is_none()
            {
                return Err(invalid());
            }
            Ok(ValidPushSubscription {
                platform: "web",
                token: endpoint,
                p256dh: Some(keys.p256dh.trim_end_matches('=').to_owned()),
                auth: Some(keys.auth.trim_end_matches('=').to_owned()),
                locale,
            })
        }
        _ => Err(invalid()),
    }
}

pub(crate) fn is_expo_push_token(token: &str) -> bool {
    let inner = token
        .strip_prefix("ExponentPushToken[")
        .or_else(|| token.strip_prefix("ExpoPushToken["))
        .and_then(|rest| rest.strip_suffix(']'));
    inner.is_some_and(|inner| {
        (1..=200).contains(&inner.len())
            && inner
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    })
}
