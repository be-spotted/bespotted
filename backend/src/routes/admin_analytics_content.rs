//! `GET /api/admin/analytics/content`: what people post, from our own
//! database, so it covers every account and needs no analytics consent.
//! Only counts leave the database, one dimension at a time, never an id or a
//! text. Team accounts are left out like in the daily stats.
use crate::routes::admin_analytics_content_sql::*;
use crate::routes::admin_audience::{AnalyticsRange, checked_range};
use crate::routes::admin_reports::no_store_json;
use crate::routes::admin_stats::team_ids;
use crate::*;

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ContentTotals {
    pub(crate) posts: i64,
    pub(crate) replies: i64,
    pub(crate) events: i64,
    pub(crate) normal_posts: i64,
    pub(crate) anonymous_posts: i64,
    pub(crate) signed_posts: i64,
    pub(crate) photo_posts: i64,
    pub(crate) video_posts: i64,
    pub(crate) answered_posts: i64,
    pub(crate) median_minutes_to_first_reply: Option<f64>,
    pub(crate) impressions: i64,
    pub(crate) opens: i64,
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AreaCount {
    pub(crate) name: String,
    pub(crate) posts: i64,
    pub(crate) replies: i64,
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SlotCount {
    pub(crate) slot: i32,
    pub(crate) posts: i64,
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct TopicCount {
    pub(crate) topic: String,
    pub(crate) posts: i64,
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AccountTotals {
    pub(crate) accounts: i64,
    /// The choice saved with the account. The apps keep the real switch per
    /// device, so this is close to, not equal to, who PostHog sees.
    pub(crate) analytics_consent_saved: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ContentReport {
    pub(crate) days: i64,
    pub(crate) time_zone: &'static str,
    /// `ADMIN_USER_IDS` and `OFFICIAL_PUBLISHER_USER_IDS`.
    pub(crate) team_accounts_excluded: usize,
    pub(crate) city_method: &'static str,
    pub(crate) city_radius_km: f64,
    pub(crate) totals: ContentTotals,
    pub(crate) cities: Vec<AreaCount>,
    pub(crate) hours: Vec<SlotCount>,
    pub(crate) weekdays: Vec<SlotCount>,
    pub(crate) topics: Vec<TopicCount>,
    pub(crate) places: Vec<AreaCount>,
    pub(crate) accounts: AccountTotals,
}

type TotalsRow = (i64, i64, i64, i64, i64, i64, i64, Option<f64>, i64, i64);

/// Every slot from `first` to `last`, zero where nothing was posted.
fn filled(rows: Vec<(i32, i64)>, first: i32, last: i32) -> Vec<SlotCount> {
    let counts: HashMap<i32, i64> = rows.into_iter().collect();
    (first..=last)
        .map(|slot| SlotCount {
            slot,
            posts: counts.get(&slot).copied().unwrap_or(0),
        })
        .collect()
}

async fn slot_rows(
    db: &PgPool,
    sql: &str,
    days: i64,
    team: &[String],
) -> Result<Vec<(i32, i64)>, ApiError> {
    sqlx::query_as(sql)
        .bind(days as i32)
        .bind(team)
        .fetch_all(db)
        .await
        .map_err(ApiError::internal)
}

pub(crate) async fn content_report(
    db: &PgPool,
    days: i64,
    team: &[String],
) -> Result<ContentReport, ApiError> {
    let (
        posts,
        replies,
        events,
        anonymous,
        photos,
        videos,
        answered,
        median,
        impressions,
        opens,
    ): TotalsRow = sqlx::query_as(&totals_sql())
        .bind(days as i32)
        .bind(team)
        .fetch_one(db)
        .await
        .map_err(ApiError::internal)?;
    let cities: Vec<AreaCount> = sqlx::query_as::<_, (String, i64, i64)>(&cities_sql())
        .bind(days as i32)
        .bind(team)
        .fetch_all(db)
        .await
        .map_err(ApiError::internal)?
        .into_iter()
        .map(|(name, posts, replies)| AreaCount {
            name,
            posts,
            replies,
        })
        .collect();
    let places: Vec<AreaCount> = sqlx::query_as::<_, (String, i64, i64)>(&places_sql())
        .bind(days as i32)
        .bind(team)
        .fetch_all(db)
        .await
        .map_err(ApiError::internal)?
        .into_iter()
        .map(|(name, posts, replies)| AreaCount {
            name,
            posts,
            replies,
        })
        .collect();
    let topics = sqlx::query_as::<_, (String, i64)>(&topics_sql())
        .bind(days as i32)
        .bind(team)
        .fetch_all(db)
        .await
        .map_err(ApiError::internal)?
        .into_iter()
        .map(|(topic, posts)| TopicCount { topic, posts })
        .collect();
    let hours = filled(slot_rows(db, &hours_sql(), days, team).await?, 0, 23);
    let weekdays = filled(slot_rows(db, &weekdays_sql(), days, team).await?, 1, 7);
    let (accounts, analytics_consent_saved): (i64, i64) = sqlx::query_as(ACCOUNTS_SQL)
        .bind(team)
        .fetch_one(db)
        .await
        .map_err(ApiError::internal)?;
    Ok(ContentReport {
        days,
        time_zone: "Europe/Warsaw",
        team_accounts_excluded: team.len(),
        city_method: "nearestBuiltInCity",
        city_radius_km: CITY_RADIUS_KM,
        totals: ContentTotals {
            posts,
            replies,
            events,
            normal_posts: posts - events,
            anonymous_posts: anonymous,
            signed_posts: posts - anonymous,
            photo_posts: photos,
            video_posts: videos,
            answered_posts: answered,
            median_minutes_to_first_reply: median.map(|minutes| (minutes * 10.0).round() / 10.0),
            impressions,
            opens,
        },
        cities,
        hours,
        weekdays,
        topics,
        places,
        accounts: AccountTotals {
            accounts,
            analytics_consent_saved,
        },
    })
}

pub(crate) async fn get_content_analytics(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Query(range): Query<AnalyticsRange>,
) -> Result<Response, ApiError> {
    require_admin(&state, &user)?;
    let days = checked_range(&range)?;
    let team = team_ids(&state);
    Ok(no_store_json(content_report(&state.db, days, &team).await?))
}
