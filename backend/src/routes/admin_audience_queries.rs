//! The fixed HogQL behind the operator's audience view. Each query reads one
//! dimension at a time and returns counts of anonymous installs
//! (`distinct_id`), never an id. GeoIP is off in the apps and the project, so
//! there is no city or country query: those properties are never set.
//! `$browser` is not set either: the web sends its own batch without a user
//! agent, and the app is not a browser.

const LOCAL_DAY: &str = "toDate(toTimeZone(timestamp, 'Europe/Warsaw'))";
const TOP_LABELS: usize = 15;
const TOP_EVENTS: usize = 20;
pub(crate) const FUNNEL_EVENTS: [&str; 4] = [
    "screen_map_opened",
    "spot_opened",
    "spot_placement_started",
    "spot_created",
];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub(crate) enum AudienceQuery {
    Summary,
    Daily,
    NewReturning,
    Devices,
    OperatingSystems,
    InAppBrowsers,
    Platforms,
    AppVersions,
    EntrySources,
    Referrers,
    TopEvents,
    Funnel,
    SessionLength,
}

pub(crate) const AUDIENCE_QUERIES: [AudienceQuery; 13] = [
    AudienceQuery::Summary,
    AudienceQuery::Daily,
    AudienceQuery::NewReturning,
    AudienceQuery::Devices,
    AudienceQuery::OperatingSystems,
    AudienceQuery::InAppBrowsers,
    AudienceQuery::Platforms,
    AudienceQuery::AppVersions,
    AudienceQuery::EntrySources,
    AudienceQuery::Referrers,
    AudienceQuery::TopEvents,
    AudienceQuery::Funnel,
    AudienceQuery::SessionLength,
];

fn start(days: i64) -> String {
    format!(
        "toStartOfDay(toTimeZone(now(), 'Europe/Warsaw')) - INTERVAL {} DAY",
        days - 1
    )
}

fn since(days: i64) -> String {
    format!("timestamp >= {}", start(days))
}

const APP_SESSION: &str = "toString(e.properties.$session_id)";

fn label(property: &str) -> String {
    format!("coalesce(nullIf(toString(properties.{property}), ''), 'unknown')")
}

fn breakdown(property: &str, filter: &str, days: i64) -> String {
    format!(
        "SELECT {} AS label, uniqExact(distinct_id) AS visitors FROM events
         WHERE {} {filter} GROUP BY label ORDER BY visitors DESC, label LIMIT {TOP_LABELS}",
        label(property),
        since(days),
    )
}

impl AudienceQuery {
    pub(crate) fn name(self) -> &'static str {
        match self {
            Self::Summary => "summary",
            Self::Daily => "daily",
            Self::NewReturning => "new_returning",
            Self::Devices => "devices",
            Self::OperatingSystems => "operating_systems",
            Self::InAppBrowsers => "in_app_browsers",
            Self::Platforms => "platforms",
            Self::AppVersions => "app_versions",
            Self::EntrySources => "entry_sources",
            Self::Referrers => "referrers",
            Self::TopEvents => "top_events",
            Self::Funnel => "funnel",
            Self::SessionLength => "session_length",
        }
    }

    pub(crate) fn sql(self, days: i64) -> String {
        let since = since(days);
        match self {
            // The range and the same number of days before it, for the
            // comparison. New means the install's first event in the year
            // before the range falls inside it.
            Self::Summary => {
                let start = start(days);
                let session = format!(
                    "notEmpty(coalesce({APP_SESSION}, ''))"
                );
                let web_visit = "e.event = 'app_opened' AND e.properties.platform = 'web'";
                format!(
                    "SELECT uniqExactIf(e.distinct_id, e.timestamp >= {start}),
                        uniqExactIf(e.distinct_id, e.timestamp < {start}),
                        uniqExactIf({APP_SESSION}, e.timestamp >= {start} AND {session})
                            + countIf(e.timestamp >= {start} AND {web_visit}),
                        uniqExactIf({APP_SESSION}, e.timestamp < {start} AND {session})
                            + countIf(e.timestamp < {start} AND {web_visit}),
                        uniqExactIf(e.distinct_id, e.timestamp >= {start} AND f.first_seen >= {start})
                     FROM events AS e
                     LEFT JOIN (SELECT distinct_id, min(timestamp) AS first_seen FROM events
                                WHERE {since} - INTERVAL 365 DAY GROUP BY distinct_id) AS f
                       ON e.distinct_id = f.distinct_id
                     WHERE e.timestamp >= {start} - INTERVAL {days} DAY"
                )
            }
            // The app SDK sets `$session_id`; the web batch does not, so a web
            // visit is its one `app_opened` per page load.
            Self::Daily => format!(
                "SELECT {LOCAL_DAY} AS day, uniqExact(distinct_id),
                    uniqExactIf(toString(properties.$session_id), notEmpty(coalesce(toString(properties.$session_id), ''))),
                    countIf(event = 'app_opened' AND properties.platform = 'web')
                 FROM events WHERE {since} GROUP BY day ORDER BY day"
            ),
            // New means the install's first event in the last year falls on
            // that day. Opting out resets the install id, so a returning person
            // who opted out and in again counts as new.
            Self::NewReturning => format!(
                "SELECT d.day, uniqExactIf(d.distinct_id, f.first_day = d.day),
                    uniqExactIf(d.distinct_id, f.first_day < d.day)
                 FROM (SELECT DISTINCT distinct_id, {LOCAL_DAY} AS day FROM events WHERE {since}) AS d
                 JOIN (SELECT distinct_id, min({LOCAL_DAY}) AS first_day FROM events
                       WHERE {since} - INTERVAL 365 DAY GROUP BY distinct_id) AS f
                   ON d.distinct_id = f.distinct_id
                 GROUP BY d.day ORDER BY d.day"
            ),
            Self::Devices => breakdown("device_class", "", days),
            Self::OperatingSystems => {
                breakdown("$os", "AND properties.platform IN ('ios', 'android')", days)
            }
            Self::InAppBrowsers => breakdown("in_app_browser", "AND properties.platform = 'web'", days),
            Self::EntrySources => breakdown("entry_source", "AND properties.platform = 'web'", days),
            Self::Referrers => breakdown("referrer_kind", "AND properties.platform = 'web'", days),
            Self::Platforms => breakdown("platform", "", days),
            Self::AppVersions => format!(
                "SELECT {} AS platform, {} AS version, uniqExact(distinct_id) AS visitors FROM events
                 WHERE {since} AND properties.platform IN ('ios', 'android')
                 GROUP BY platform, version
                 ORDER BY visitors DESC, platform, version LIMIT {TOP_LABELS}",
                label("platform"),
                label("app_version"),
            ),
            Self::TopEvents => format!(
                "SELECT event, count() AS events, uniqExact(distinct_id) AS visitors FROM events
                 WHERE {since} GROUP BY event ORDER BY events DESC, event LIMIT {TOP_EVENTS}"
            ),
            // Steps are not ordered: a step counts installs that sent its
            // event and every earlier one within the range.
            Self::Funnel => {
                let [a, b, c, d] = FUNNEL_EVENTS;
                format!(
                    "SELECT countIf(s1), countIf(s1 AND s2), countIf(s1 AND s2 AND s3),
                        countIf(s1 AND s2 AND s3 AND s4)
                     FROM (SELECT distinct_id, max(event = '{a}') AS s1, max(event = '{b}') AS s2,
                             max(event = '{c}') AS s3, max(event = '{d}') AS s4
                           FROM events WHERE {since} AND event IN ('{a}', '{b}', '{c}', '{d}')
                           GROUP BY distinct_id)"
                )
            }
            // Only the app sends `app_session_summary`, when it goes to the background.
            Self::SessionLength => format!(
                "SELECT count(), avg(toFloat(properties.session_duration_seconds)),
                    median(toFloat(properties.session_duration_seconds)),
                    avg(toFloat(properties.active_duration_seconds))
                 FROM events WHERE {since} AND event = 'app_session_summary'"
            ),
        }
    }
}
