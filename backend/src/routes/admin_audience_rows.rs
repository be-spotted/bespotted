//! Typed rows of the audience queries. A row that does not match its query's
//! shape makes the whole block unavailable instead of showing a wrong number.
use crate::posthog_query::HogqlRows;
use crate::routes::admin_audience_queries::FUNNEL_EVENTS;
use crate::*;

/// Unique installs and sessions over the whole range, and over the same
/// number of days before it. A sum of the daily rows would count a person
/// once per day.
#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AudienceSummary {
    pub(crate) visitors: i64,
    pub(crate) previous_visitors: i64,
    pub(crate) sessions: i64,
    pub(crate) previous_sessions: i64,
    pub(crate) new_visitors: i64,
    pub(crate) returning_visitors: i64,
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct VisitorDay {
    pub(crate) day: String,
    pub(crate) visitors: i64,
    pub(crate) app_sessions: i64,
    pub(crate) web_visits: i64,
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct NewReturningDay {
    pub(crate) day: String,
    pub(crate) new_visitors: i64,
    pub(crate) returning_visitors: i64,
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct LabelVisitors {
    pub(crate) label: String,
    pub(crate) visitors: i64,
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PlatformVersion {
    pub(crate) platform: String,
    pub(crate) app_version: String,
    pub(crate) visitors: i64,
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct EventCount {
    pub(crate) event: String,
    pub(crate) events: i64,
    pub(crate) visitors: i64,
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct FunnelStep {
    pub(crate) event: String,
    pub(crate) visitors: i64,
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SessionLength {
    pub(crate) sessions: i64,
    pub(crate) average_seconds: f64,
    pub(crate) median_seconds: f64,
    pub(crate) average_active_seconds: f64,
}

fn int(value: &Value) -> Option<i64> {
    match value {
        Value::Number(number) => number
            .as_i64()
            .or_else(|| number.as_f64().map(|f| f.round() as i64)),
        Value::String(text) => text.parse().ok(),
        _ => None,
    }
}

fn float(value: &Value) -> Option<f64> {
    match value {
        Value::Number(number) => number.as_f64(),
        Value::String(text) => text.parse().ok(),
        _ => None,
    }
    .filter(|value| value.is_finite())
}

fn text(value: &Value) -> Option<String> {
    match value {
        Value::String(text) => Some(text.clone()),
        Value::Number(number) => Some(number.to_string()),
        _ => None,
    }
}

fn cell(row: &[Value], index: usize) -> Option<&Value> {
    row.get(index)
}

fn rounded(seconds: f64) -> f64 {
    (seconds * 10.0).round() / 10.0
}

pub(crate) fn visitor_days(rows: &HogqlRows) -> Option<Vec<VisitorDay>> {
    rows.iter()
        .map(|row| {
            Some(VisitorDay {
                day: text(cell(row, 0)?)?,
                visitors: int(cell(row, 1)?)?,
                app_sessions: int(cell(row, 2)?)?,
                web_visits: int(cell(row, 3)?)?,
            })
        })
        .collect()
}

pub(crate) fn new_returning_days(rows: &HogqlRows) -> Option<Vec<NewReturningDay>> {
    rows.iter()
        .map(|row| {
            Some(NewReturningDay {
                day: text(cell(row, 0)?)?,
                new_visitors: int(cell(row, 1)?)?,
                returning_visitors: int(cell(row, 2)?)?,
            })
        })
        .collect()
}

pub(crate) fn label_visitors(rows: &HogqlRows) -> Option<Vec<LabelVisitors>> {
    rows.iter()
        .map(|row| {
            Some(LabelVisitors {
                label: text(cell(row, 0)?)?,
                visitors: int(cell(row, 1)?)?,
            })
        })
        .collect()
}

pub(crate) fn platform_versions(rows: &HogqlRows) -> Option<Vec<PlatformVersion>> {
    rows.iter()
        .map(|row| {
            Some(PlatformVersion {
                platform: text(cell(row, 0)?)?,
                app_version: text(cell(row, 1)?)?,
                visitors: int(cell(row, 2)?)?,
            })
        })
        .collect()
}

pub(crate) fn event_counts(rows: &HogqlRows) -> Option<Vec<EventCount>> {
    rows.iter()
        .map(|row| {
            Some(EventCount {
                event: text(cell(row, 0)?)?,
                events: int(cell(row, 1)?)?,
                visitors: int(cell(row, 2)?)?,
            })
        })
        .collect()
}

/// An empty list when nobody opened the map in the range.
pub(crate) fn funnel_steps(rows: &HogqlRows) -> Option<Vec<FunnelStep>> {
    let Some(row) = rows.first() else {
        return Some(Vec::new());
    };
    let steps = FUNNEL_EVENTS
        .iter()
        .enumerate()
        .map(|(index, event)| {
            Some(FunnelStep {
                event: (*event).to_owned(),
                visitors: int(cell(row, index)?)?,
            })
        })
        .collect::<Option<Vec<_>>>()?;
    Some(if steps[0].visitors == 0 {
        Vec::new()
    } else {
        steps
    })
}

/// `None` inside `Some` when no session summary arrived in the range.
pub(crate) fn session_length(rows: &HogqlRows) -> Option<Option<SessionLength>> {
    let Some(row) = rows.first() else {
        return Some(None);
    };
    let sessions = int(cell(row, 0)?)?;
    if sessions == 0 {
        return Some(None);
    }
    Some(Some(SessionLength {
        sessions,
        average_seconds: rounded(float(cell(row, 1)?)?),
        median_seconds: rounded(float(cell(row, 2)?)?),
        average_active_seconds: rounded(float(cell(row, 3)?).unwrap_or(0.0)),
    }))
}

/// `None` inside `Some` when nobody sent an event in either period.
pub(crate) fn audience_summary(rows: &HogqlRows) -> Option<Option<AudienceSummary>> {
    let Some(row) = rows.first() else {
        return Some(None);
    };
    let visitors = int(cell(row, 0)?)?;
    let previous_visitors = int(cell(row, 1)?)?;
    if visitors == 0 && previous_visitors == 0 {
        return Some(None);
    }
    let new_visitors = int(cell(row, 4)?)?.min(visitors);
    Some(Some(AudienceSummary {
        visitors,
        previous_visitors,
        sessions: int(cell(row, 2)?)?,
        previous_sessions: int(cell(row, 3)?)?,
        new_visitors,
        returning_visitors: visitors - new_visitors,
    }))
}
