use super::duplicate_submit::SubmitFingerprint;
use crate::*;

/// How long an event post stays on the map after the event starts.
pub(crate) const EVENT_VISIBLE_AFTER_START_HOURS: i64 = 6;
/// The furthest an event can start after its post goes live, the same 31 days
/// as planning a post and as the longest lifetime.
pub(crate) const MAX_EVENT_AHEAD_DAYS: i64 = 31;

/// Reads an RFC 3339 start time. An empty value means no start time.
pub(crate) fn parse_event_start(raw: Option<&str>) -> Result<Option<DateTime<Utc>>, ApiError> {
    let Some(value) = raw.map(str::trim).filter(|value| !value.is_empty()) else {
        return Ok(None);
    };
    DateTime::parse_from_rfc3339(value)
        .map(|value| Some(value.with_timezone(&Utc)))
        .map_err(|_| ApiError::BadRequest("Podaj datę i godzinę wydarzenia.".into()))
}

/// An event starts after its post goes live and at most 31 days later.
pub(crate) fn validate_event_start(
    starts_at: DateTime<Utc>,
    live_at: DateTime<Utc>,
) -> Result<(), ApiError> {
    if starts_at <= live_at {
        return Err(ApiError::BadRequest(
            "Wydarzenie musi zacząć się po publikacji wpisu.".into(),
        ));
    }
    if starts_at > live_at + ChronoDuration::days(MAX_EVENT_AHEAD_DAYS) {
        return Err(ApiError::BadRequest(format!(
            "Wydarzenie może zacząć się najwyżej {MAX_EVENT_AHEAD_DAYS} dni po publikacji."
        )));
    }
    Ok(())
}

/// The server, not the client, sets an event's lifetime: a few hours after it
/// starts, never longer than the longest lifetime a post can have.
pub(crate) fn event_expires_at(starts_at: DateTime<Utc>, live_at: DateTime<Utc>) -> DateTime<Utc> {
    let after_start = starts_at + ChronoDuration::hours(EVENT_VISIBLE_AFTER_START_HOURS);
    after_start.min(live_at + ChronoDuration::days(MAX_SPOT_TTL_DAYS))
}

/// The lifetime in whole hours, for a planned event that stores one.
pub(crate) fn event_ttl_hours(starts_at: DateTime<Utc>, live_at: DateTime<Utc>) -> i64 {
    let seconds = (event_expires_at(starts_at, live_at) - live_at).num_seconds();
    ((seconds + 3_599) / 3_600).max(MIN_SPOT_TTL_HOURS)
}

/// The same event at another time is another post.
pub(crate) fn event_fingerprint(fingerprint: &str, starts_at: DateTime<Utc>) -> String {
    SubmitFingerprint::new("event")
        .text(fingerprint)
        .field(&starts_at.timestamp().to_le_bytes())
        .finish()
}
