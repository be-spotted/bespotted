use crate::*;
use base64::{Engine as _, engine::general_purpose::URL_SAFE_NO_PAD};

pub(crate) const PUSH_ANDROID_CHANNEL_ID: &str = "followed-posts";
const PUSH_TTL_SECONDS: u64 = 30 * 60;

#[derive(Clone, Debug)]
pub(crate) struct PushMessage {
    pub(crate) notification_id: String,
    pub(crate) spot_id: Option<String>,
    pub(crate) path: String,
    pub(crate) title: String,
    pub(crate) body: String,
}

impl PushMessage {
    fn data(&self) -> serde_json::Map<String, Value> {
        let mut data = serde_json::Map::new();
        if let Some(spot_id) = &self.spot_id {
            data.insert("spotId".into(), spot_id.clone().into());
        }
        data.insert("notificationId".into(), self.notification_id.clone().into());
        data.insert("path".into(), self.path.clone().into());
        data
    }
}

#[derive(Debug, PartialEq, Eq)]
pub(crate) enum DeliveryOutcome {
    Sent { ticket_id: Option<String> },
    InvalidSubscription,
    Retry,
    Drop,
}

pub(crate) async fn send_expo_batch(
    service: &PushService,
    items: &[(&str, &PushMessage)],
) -> Vec<DeliveryOutcome> {
    if items.is_empty() {
        return Vec::new();
    }
    let messages: Vec<Value> = items
        .iter()
        .map(|(token, message)| {
            serde_json::json!({
                "to": token,
                "title": message.title,
                "body": message.body,
                "data": message.data(),
                "sound": "default",
                "channelId": PUSH_ANDROID_CHANNEL_ID,
                "priority": "high",
                "ttl": PUSH_TTL_SECONDS,
            })
        })
        .collect();
    let mut request = service
        .client
        .post(format!("{}/send", service.config.expo_api_base_url))
        .header(header::ACCEPT, "application/json")
        .json(&messages);
    if let Some(token) = service.config.expo_access_token.as_deref() {
        request = request.bearer_auth(token);
    }
    let all = |outcome: fn() -> DeliveryOutcome| items.iter().map(|_| outcome()).collect();
    let response = match request.send().await {
        Ok(response) => response,
        Err(error) => {
            tracing::warn!(error = %error, "Expo push request failed");
            return all(|| DeliveryOutcome::Retry);
        }
    };
    let status = response.status();
    if status == StatusCode::TOO_MANY_REQUESTS || status.is_server_error() {
        tracing::warn!(status = status.as_u16(), "Expo push service is unavailable");
        return all(|| DeliveryOutcome::Retry);
    }
    if !status.is_success() {
        tracing::error!(
            status = status.as_u16(),
            "Expo push service rejected the batch"
        );
        return all(|| DeliveryOutcome::Drop);
    }
    let tickets = match response.json::<Value>().await {
        Ok(body) => body.get("data").and_then(Value::as_array).cloned(),
        Err(_) => None,
    };
    let Some(tickets) = tickets.filter(|tickets| tickets.len() == items.len()) else {
        tracing::error!("Expo push response did not match the batch; not retrying");
        return all(|| DeliveryOutcome::Drop);
    };
    tickets.iter().map(expo_ticket_outcome).collect()
}

pub(crate) fn expo_ticket_outcome(ticket: &Value) -> DeliveryOutcome {
    if ticket.get("status").and_then(Value::as_str) == Some("ok") {
        return DeliveryOutcome::Sent {
            ticket_id: ticket.get("id").and_then(Value::as_str).map(str::to_owned),
        };
    }
    match expo_error_code(ticket) {
        Some("DeviceNotRegistered") => DeliveryOutcome::InvalidSubscription,
        Some("MessageRateExceeded") => DeliveryOutcome::Retry,
        code => {
            tracing::warn!(code, "Expo push ticket reported an error");
            DeliveryOutcome::Drop
        }
    }
}

pub(crate) fn expo_error_code(value: &Value) -> Option<&str> {
    value
        .get("details")
        .and_then(|details| details.get("error"))
        .and_then(Value::as_str)
}

pub(crate) async fn fetch_expo_receipts(
    service: &PushService,
    ticket_ids: &[String],
) -> Option<serde_json::Map<String, Value>> {
    let mut request = service
        .client
        .post(format!("{}/getReceipts", service.config.expo_api_base_url))
        .header(header::ACCEPT, "application/json")
        .json(&serde_json::json!({ "ids": ticket_ids }));
    if let Some(token) = service.config.expo_access_token.as_deref() {
        request = request.bearer_auth(token);
    }
    let response = request.send().await.ok()?;
    if !response.status().is_success() {
        tracing::warn!(
            status = response.status().as_u16(),
            "Expo push receipts request failed"
        );
        return None;
    }
    let body = response.json::<Value>().await.ok()?;
    body.get("data").and_then(Value::as_object).cloned()
}

pub(crate) async fn send_web_push(
    service: &PushService,
    endpoint: &str,
    p256dh: &str,
    auth: &str,
    message: &PushMessage,
) -> DeliveryOutcome {
    let Some(vapid) = service.config.vapid.as_ref() else {
        return DeliveryOutcome::Drop;
    };
    let Ok(url) = reqwest::Url::parse(endpoint) else {
        return DeliveryOutcome::InvalidSubscription;
    };
    if !web_push_host_allowed(&url, service.config.allow_any_web_push_host) {
        return DeliveryOutcome::InvalidSubscription;
    }
    let Some((public_key, auth)) = decode_web_push_keys(p256dh, auth) else {
        return DeliveryOutcome::InvalidSubscription;
    };
    let mut payload = message.data();
    payload.insert("title".into(), message.title.clone().into());
    payload.insert("body".into(), message.body.clone().into());
    let payload = Value::Object(payload);
    let Ok(body) = encrypt_web_push(payload.to_string().as_bytes(), &public_key, &auth) else {
        return DeliveryOutcome::Drop;
    };
    let Ok(authorization) = vapid.authorization(&url) else {
        return DeliveryOutcome::Drop;
    };
    let request = service
        .client
        .post(url)
        .header("TTL", PUSH_TTL_SECONDS.to_string())
        .header("Urgency", "normal")
        .header(header::CONTENT_ENCODING, "aes128gcm")
        .header(header::CONTENT_TYPE, "application/octet-stream")
        .header(header::AUTHORIZATION, authorization)
        .body(body);
    let response = match request.send().await {
        Ok(response) => response,
        Err(error) => {
            tracing::warn!(error = %error, "Web push request failed");
            return DeliveryOutcome::Retry;
        }
    };
    web_push_status_outcome(response.status())
}

pub(crate) fn web_push_status_outcome(status: StatusCode) -> DeliveryOutcome {
    if status.is_success() {
        DeliveryOutcome::Sent { ticket_id: None }
    } else if status == StatusCode::NOT_FOUND || status == StatusCode::GONE {
        DeliveryOutcome::InvalidSubscription
    } else if status == StatusCode::TOO_MANY_REQUESTS || status.is_server_error() {
        DeliveryOutcome::Retry
    } else {
        tracing::warn!(
            status = status.as_u16(),
            "Web push service rejected a message"
        );
        DeliveryOutcome::Drop
    }
}

pub(crate) fn decode_web_push_keys(p256dh: &str, auth: &str) -> Option<(Vec<u8>, Vec<u8>)> {
    let public_key = URL_SAFE_NO_PAD.decode(p256dh.trim_end_matches('=')).ok()?;
    let auth = URL_SAFE_NO_PAD.decode(auth.trim_end_matches('=')).ok()?;
    (auth.len() == WEB_PUSH_AUTH_LEN && web_push_public_key_is_valid(&public_key))
        .then_some((public_key, auth))
}
