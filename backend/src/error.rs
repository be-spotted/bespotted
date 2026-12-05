use crate::*;
use axum::http::HeaderValue;

#[derive(Debug)]
pub(crate) enum ApiError {
    Unauthorized,
    Forbidden(String),
    /// A write by a banned account. Same status and code as `Forbidden`, so
    /// released clients show the message; newer ones also read the flag.
    AccountRestricted(String),
    BadRequest(String),
    Conflict(String),
    NotFound(String),
    TooManyRequests(String),
    ModerationBlocked(Rejection),
    ModerationHeld(Option<ModeratedField>),
    /// The judge reads a real crisis: held for a person, and the author is
    /// pointed to help at once.
    ModerationCrisisHeld(Option<ModeratedField>),
    /// Blocked, but a provider or the judge also read self-harm: the author is
    /// pointed to help and a person is alerted.
    ModerationSelfHarmBlocked(Option<ModeratedField>),
    /// Anonymous and the judge did not read it: stored unpublished, and it goes
    /// live on its own once checked.
    ModerationAwaitingCheck,
    ModerationUnavailable,
    FeatureDisabled(String),
    Internal(String),
    /// About one picture of a post with several, named by its position from 0.
    MediaItem(usize, Box<ApiError>),
}

/// What an automatic block stopped, and the Terms section 05 rule it broke
/// when the check that blocked can tell (DSA Art. 17).
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct Rejection {
    pub(crate) field: Option<ModeratedField>,
    pub(crate) rule: Option<&'static str>,
}

impl ApiError {
    pub(crate) fn internal(error: impl std::fmt::Display) -> Self {
        tracing::error!(%error);
        Self::Internal("Błąd serwera".into())
    }

    pub(crate) fn bad_request(error: impl std::fmt::Display) -> Self {
        Self::BadRequest(error.to_string())
    }

    /// Only a rejected file is that picture's fault; a busy or failing server is not.
    pub(crate) fn for_media_item(self, index: usize) -> Self {
        match self {
            Self::BadRequest(_) | Self::ModerationBlocked(_) => {
                Self::MediaItem(index, Box::new(self))
            }
            other => other,
        }
    }
}

pub(crate) const AWAITING_CHECK_MESSAGE: &str = "Ten wpis czeka na sprawdzenie i nie jest jeszcze widoczny. Jeśli je przejdzie, opublikujemy go sami. Nie musisz wysyłać go ponownie.";

impl IntoResponse for ApiError {
    fn into_response(self) -> Response<Body> {
        self.response_for(None)
    }
}

impl ApiError {
    fn response_for(self, media_index: Option<usize>) -> Response<Body> {
        let account_restricted = matches!(self, Self::AccountRestricted(_));
        let mut rule = None;
        let mut reason = account_restricted.then_some("account_restricted");
        let (status, message, code, field, retryable) = match self {
            Self::MediaItem(index, inner) => return inner.response_for(Some(index)),
            Self::Unauthorized => (
                StatusCode::UNAUTHORIZED,
                "Brak ważnej sesji".into(),
                "unauthorized",
                None,
                false,
            ),
            Self::Forbidden(message) | Self::AccountRestricted(message) => {
                (StatusCode::FORBIDDEN, message, "forbidden", None, false)
            }
            Self::BadRequest(message) => (
                StatusCode::BAD_REQUEST,
                message,
                "validation_error",
                None,
                false,
            ),
            Self::Conflict(message) => (StatusCode::CONFLICT, message, "conflict", None, false),
            Self::NotFound(message) => (StatusCode::NOT_FOUND, message, "not_found", None, false),
            Self::TooManyRequests(message) => (
                StatusCode::TOO_MANY_REQUESTS,
                message,
                "rate_limited",
                None,
                true,
            ),
            Self::ModerationBlocked(rejection) => {
                rule = rejection.rule;
                reason = Some("content_rejected");
                (
                    StatusCode::UNPROCESSABLE_ENTITY,
                    "Nie możemy opublikować tej treści.".into(),
                    "moderation_blocked",
                    rejection.field,
                    false,
                )
            }
            // Same code as a block so released clients already handle it; the
            // message is what tells the author a person will decide.
            Self::ModerationHeld(field) => {
                reason = Some("held_for_review");
                (
                StatusCode::UNPROCESSABLE_ENTITY,
                "Ten wpis nie jest opublikowany i czeka na przegląd moderatora. Jeśli zostanie zatwierdzony, dostaniesz powiadomienie.".into(),
                "moderation_blocked",
                field,
                false,
            )
            }
            Self::ModerationCrisisHeld(field) => {
                reason = Some("crisis_held");
                (
                StatusCode::UNPROCESSABLE_ENTITY,
                "Ten wpis czeka na moderatora. Jeśli jest Ci teraz ciężko, zadzwoń pod bezpłatny numer 800 70 2222 (całą dobę). Do 18 lat: 116 111. W nagłym zagrożeniu: 112.".into(),
                "moderation_blocked",
                field,
                false,
            )
            }
            Self::ModerationSelfHarmBlocked(field) => {
                rule = Some(SELF_HARM_RULE);
                reason = Some("content_rejected_self_harm");
                (
                StatusCode::UNPROCESSABLE_ENTITY,
                "Nie możemy opublikować tej treści. Jeśli jest Ci teraz ciężko, zadzwoń pod bezpłatny numer 800 70 2222 (całą dobę). Do 18 lat: 116 111. W nagłym zagrożeniu: 112.".into(),
                "moderation_blocked",
                field,
                false,
            )
            }
            // Same code as a hold so released clients show the message and keep
            // the draft; its reason (`awaiting_check`) lets newer clients tell it apart.
            Self::ModerationAwaitingCheck => (
                StatusCode::UNPROCESSABLE_ENTITY,
                AWAITING_CHECK_MESSAGE.into(),
                "moderation_blocked",
                None,
                false,
            ),
            Self::ModerationUnavailable => (
                StatusCode::SERVICE_UNAVAILABLE,
                "Nie możemy teraz sprawdzić treści. Spróbuj ponownie za moment.".into(),
                "moderation_unavailable",
                None,
                true,
            ),
            Self::FeatureDisabled(message) => (
                StatusCode::SERVICE_UNAVAILABLE,
                message,
                "feature_disabled",
                None,
                true,
            ),
            Self::Internal(message) => (
                StatusCode::INTERNAL_SERVER_ERROR,
                message,
                "internal_error",
                None,
                true,
            ),
        };
        let reason = reason.or_else(|| crate::error_reason::reason_for(&message));
        let mut payload = serde_json::json!({
            "error": message,
            "code": code,
            "retryable": retryable,
        });
        if account_restricted {
            payload["accountRestricted"] = Value::Bool(true);
        }
        if let Some(reason) = reason {
            payload["reason"] = reason.into();
        }
        if let Some(rule) = rule {
            payload["rule"] = rule.into();
        }
        if let Some(field) = field {
            payload["field"] = serde_json::to_value(field).unwrap_or(Value::Null);
        }
        if let Some(index) = media_index {
            payload["mediaIndex"] = index.into();
        }
        let mut response = (status, Json(payload)).into_response();
        if status == StatusCode::SERVICE_UNAVAILABLE {
            response
                .headers_mut()
                .insert(header::RETRY_AFTER, HeaderValue::from_static("5"));
        }
        response
            .headers_mut()
            .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
        response.headers_mut().insert(
            header::X_CONTENT_TYPE_OPTIONS,
            HeaderValue::from_static("nosniff"),
        );
        response
    }
}
