//! `GET /api/admin/analytics/audience`: how people use the product, from
//! PostHog, for the operator only. PostHog sees only people who agreed to
//! analytics, as anonymous installs, so every number here is "of people who
//! agreed to analytics" and totals come from our own database. Each block
//! stands alone: one slow or refused query leaves the others intact.
use crate::posthog_query::{HogqlRows, PosthogQueries, QueryFailure};
use crate::routes::admin_audience_queries::*;
use crate::routes::admin_audience_rows::*;
use crate::routes::admin_reports::no_store_json;
use crate::*;
use tokio::task::JoinSet;

pub(crate) const ANALYTICS_RANGES: [i64; 5] = [7, 14, 30, 60, 90];
const DEFAULT_RANGE: i64 = 30;

#[derive(Debug, Deserialize)]
pub(crate) struct AnalyticsRange {
    pub(crate) days: Option<i64>,
}

pub(crate) fn checked_range(range: &AnalyticsRange) -> Result<i64, ApiError> {
    let days = range.days.unwrap_or(DEFAULT_RANGE);
    if ANALYTICS_RANGES.contains(&days) {
        Ok(days)
    } else {
        Err(ApiError::BadRequest(
            "Zakres to 7, 14, 30, 60 albo 90 dni.".into(),
        ))
    }
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(tag = "status", rename_all = "camelCase")]
pub(crate) enum Block<T> {
    Ok { data: T },
    Empty,
    Unavailable { reason: QueryFailure },
    NotCollected,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AudienceBlocks {
    pub(crate) summary: Block<AudienceSummary>,
    pub(crate) daily: Block<Vec<VisitorDay>>,
    pub(crate) new_returning: Block<Vec<NewReturningDay>>,
    pub(crate) devices: Block<Vec<LabelVisitors>>,
    pub(crate) operating_systems: Block<Vec<LabelVisitors>>,
    pub(crate) browsers: Block<Vec<LabelVisitors>>,
    pub(crate) in_app_browsers: Block<Vec<LabelVisitors>>,
    pub(crate) platforms: Block<Vec<LabelVisitors>>,
    pub(crate) app_versions: Block<Vec<PlatformVersion>>,
    pub(crate) entry_sources: Block<Vec<LabelVisitors>>,
    pub(crate) referrers: Block<Vec<LabelVisitors>>,
    pub(crate) cities: Block<Vec<LabelVisitors>>,
    pub(crate) countries: Block<Vec<LabelVisitors>>,
    pub(crate) top_events: Block<Vec<EventCount>>,
    pub(crate) funnel: Block<Vec<FunnelStep>>,
    pub(crate) session_length: Block<SessionLength>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AudienceReport {
    pub(crate) days: i64,
    pub(crate) configured: bool,
    /// Who the numbers describe: only people who agreed to analytics.
    pub(crate) population: &'static str,
    /// What one "visitor" is: an anonymous install or browser id that resets
    /// when analytics is turned off. Never an account.
    pub(crate) visitor: &'static str,
    pub(crate) time_zone: &'static str,
    pub(crate) blocks: Option<AudienceBlocks>,
}

type Answers = HashMap<AudienceQuery, Result<Arc<HogqlRows>, QueryFailure>>;

async fn run_all(queries: Arc<PosthogQueries>, days: i64) -> Answers {
    let mut tasks = JoinSet::new();
    for query in AUDIENCE_QUERIES {
        let queries = queries.clone();
        tasks.spawn(async move {
            let name = format!("{}_{days}", query.name());
            (query, queries.run(&name, &query.sql(days)).await)
        });
    }
    let mut answers = HashMap::new();
    while let Some(joined) = tasks.join_next().await {
        if let Ok((query, answer)) = joined {
            answers.insert(query, answer);
        }
    }
    answers
}

fn list_block<T>(
    answers: &Answers,
    query: AudienceQuery,
    map: impl Fn(&HogqlRows) -> Option<Vec<T>>,
) -> Block<Vec<T>> {
    match answers.get(&query) {
        None => Block::Unavailable {
            reason: QueryFailure::Error,
        },
        Some(Err(reason)) => Block::Unavailable { reason: *reason },
        Some(Ok(rows)) => match map(rows) {
            None => Block::Unavailable {
                reason: QueryFailure::Error,
            },
            Some(data) if data.is_empty() => Block::Empty,
            Some(data) => Block::Ok { data },
        },
    }
}

fn single_block<T>(
    answers: &Answers,
    query: AudienceQuery,
    map: impl Fn(&HogqlRows) -> Option<Option<T>>,
) -> Block<T> {
    match answers.get(&query) {
        None => Block::Unavailable {
            reason: QueryFailure::Error,
        },
        Some(Err(reason)) => Block::Unavailable { reason: *reason },
        Some(Ok(rows)) => match map(rows) {
            None => Block::Unavailable {
                reason: QueryFailure::Error,
            },
            Some(None) => Block::Empty,
            Some(Some(data)) => Block::Ok { data },
        },
    }
}

pub(crate) async fn audience_report(queries: Arc<PosthogQueries>, days: i64) -> AudienceReport {
    let blocks = if queries.is_configured() {
        let answers = run_all(queries, days).await;
        Some(AudienceBlocks {
            summary: single_block(&answers, AudienceQuery::Summary, audience_summary),
            daily: list_block(&answers, AudienceQuery::Daily, visitor_days),
            new_returning: list_block(&answers, AudienceQuery::NewReturning, new_returning_days),
            devices: list_block(&answers, AudienceQuery::Devices, label_visitors),
            operating_systems: list_block(
                &answers,
                AudienceQuery::OperatingSystems,
                label_visitors,
            ),
            browsers: Block::NotCollected,
            in_app_browsers: list_block(&answers, AudienceQuery::InAppBrowsers, label_visitors),
            platforms: list_block(&answers, AudienceQuery::Platforms, label_visitors),
            app_versions: list_block(&answers, AudienceQuery::AppVersions, platform_versions),
            entry_sources: list_block(&answers, AudienceQuery::EntrySources, label_visitors),
            referrers: list_block(&answers, AudienceQuery::Referrers, label_visitors),
            cities: Block::NotCollected,
            countries: Block::NotCollected,
            top_events: list_block(&answers, AudienceQuery::TopEvents, event_counts),
            funnel: list_block(&answers, AudienceQuery::Funnel, funnel_steps),
            session_length: single_block(&answers, AudienceQuery::SessionLength, session_length),
        })
    } else {
        None
    };
    AudienceReport {
        days,
        configured: blocks.is_some(),
        population: "analyticsOptIn",
        visitor: "anonymousInstall",
        time_zone: "Europe/Warsaw",
        blocks,
    }
}

pub(crate) fn admin_analytics_router() -> Router<AppState> {
    Router::new()
        .route("/api/admin/analytics/audience", get(get_audience_analytics))
        .route(
            "/api/admin/analytics/content",
            get(crate::routes::admin_analytics_content::get_content_analytics),
        )
}

pub(crate) async fn get_audience_analytics(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Query(range): Query<AnalyticsRange>,
) -> Result<Response, ApiError> {
    require_admin(&state, &user)?;
    let days = checked_range(&range)?;
    Ok(no_store_json(
        audience_report(state.posthog.clone(), days).await,
    ))
}
