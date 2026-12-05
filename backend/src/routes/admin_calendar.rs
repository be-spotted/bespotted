//! `GET /api/admin/calendar`: the owner's Bespotted calendar (events and
//! tasks) for the operator panel. The backend reads one read-only iCalendar
//! export and hands the text on; the panel parses it. The export address
//! holds a share token, so it comes from a secret file and never reaches a
//! browser. Nothing is written back to the calendar.
use crate::routes::admin_reports::no_store_json;
use crate::secrets::load_optional_secret;
use crate::*;

const CACHE_TTL: StdDuration = StdDuration::from_secs(60);
const DEFAULT_FETCH_TIMEOUT: StdDuration = StdDuration::from_secs(5);
const MAX_CALENDAR_BYTES: usize = 1024 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) enum CalendarStatus {
    Ok,
    NotConfigured,
    Unavailable,
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct CalendarReport {
    pub(crate) status: CalendarStatus,
    pub(crate) ics: Option<String>,
}

pub(crate) struct OperatorCalendar {
    url: Option<reqwest::Url>,
    http: reqwest::Client,
    timeout: StdDuration,
    cache: Mutex<Option<(Instant, String)>>,
}

impl OperatorCalendar {
    pub(crate) fn new(
        url: Option<reqwest::Url>,
        http: reqwest::Client,
        timeout: StdDuration,
    ) -> Self {
        Self {
            url,
            http,
            timeout,
            cache: Mutex::new(None),
        }
    }

    /// No address leaves the page "not connected". The address may be plain
    /// http: in production it points at the calendar server on the same host.
    pub(crate) fn from_env(http: reqwest::Client) -> Result<Self> {
        let url = load_optional_secret(
            "OPERATOR_CALENDAR_ICS_URL",
            "OPERATOR_CALENDAR_ICS_URL_FILE",
        )?
        .map(|raw| {
            let url = reqwest::Url::parse(&raw)
                .ok()
                .filter(|url| matches!(url.scheme(), "http" | "https"));
            url.context("OPERATOR_CALENDAR_ICS_URL must be an http(s) URL")
        })
        .transpose()?;
        Ok(Self::new(url, http, DEFAULT_FETCH_TIMEOUT))
    }

    pub(crate) async fn report(&self) -> CalendarReport {
        let Some(url) = &self.url else {
            return CalendarReport {
                status: CalendarStatus::NotConfigured,
                ics: None,
            };
        };
        // Held across the fetch, so a burst of panel loads asks once.
        let mut cache = self.cache.lock().await;
        if let Some((at, ics)) = cache.as_ref()
            && at.elapsed() < CACHE_TTL
        {
            return CalendarReport {
                status: CalendarStatus::Ok,
                ics: Some(ics.clone()),
            };
        }
        match self.fetch(url).await {
            Some(ics) => {
                *cache = Some((Instant::now(), ics.clone()));
                CalendarReport {
                    status: CalendarStatus::Ok,
                    ics: Some(ics),
                }
            }
            None => CalendarReport {
                status: CalendarStatus::Unavailable,
                ics: None,
            },
        }
    }

    // The address is never logged: it holds the share token.
    async fn fetch(&self, url: &reqwest::Url) -> Option<String> {
        let response = match self
            .http
            .get(url.clone())
            .timeout(self.timeout)
            .send()
            .await
        {
            Ok(response) if response.status().is_success() => response,
            Ok(response) => {
                tracing::warn!(
                    status = response.status().as_u16(),
                    "Operator calendar refused"
                );
                return None;
            }
            Err(_) => {
                tracing::warn!("Operator calendar request failed");
                return None;
            }
        };
        let bytes = response.bytes().await.ok()?;
        if bytes.len() > MAX_CALENDAR_BYTES {
            tracing::warn!(bytes = bytes.len(), "Operator calendar is too large");
            return None;
        }
        let text = String::from_utf8(bytes.to_vec()).ok()?;
        // Anything else (a sign-in page, another app on the same host) is not
        // a calendar and must not reach the panel as one.
        if !text.trim_start().starts_with("BEGIN:VCALENDAR") {
            tracing::warn!("Operator calendar answer is not an iCalendar file");
            return None;
        }
        Some(text)
    }
}

pub(crate) async fn get_operator_calendar(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Extension(calendar): Extension<Arc<OperatorCalendar>>,
) -> Result<Response, ApiError> {
    require_admin(&state, &user)?;
    Ok(no_store_json(calendar.report().await))
}

pub(crate) fn admin_calendar_router(calendar: Arc<OperatorCalendar>) -> Router<AppState> {
    Router::new()
        .route("/api/admin/calendar", get(get_operator_calendar))
        .layer(Extension(calendar))
}
