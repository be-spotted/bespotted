//! Daily sums for the operator, so growth can be measured without analytics
//! consent: sign-ups, active accounts, posts, replies, and posts answered by
//! someone else within a day. Only counts leave the database, never an id or
//! a text. Accounts in ADMIN_USER_IDS and OFFICIAL_PUBLISHER_USER_IDS are left
//! out, so the team's own posting does not count as growth.
use crate::*;

const DEFAULT_DAYS: i64 = 14;
const MAX_DAYS: i64 = 60;

#[derive(Debug, Deserialize)]
pub(crate) struct StatsQuery {
    pub(crate) days: Option<i64>,
}

#[derive(Debug, Serialize, FromRow, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct DayStats {
    pub(crate) day: chrono::NaiveDate,
    pub(crate) new_accounts: i64,
    pub(crate) active_accounts: i64,
    pub(crate) posts: i64,
    pub(crate) replies: i64,
    pub(crate) posts_answered_in_day: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct OperatorStats {
    pub(crate) accounts: i64,
    pub(crate) active_last_7_days: i64,
    pub(crate) days: Vec<DayStats>,
}

// Days are Warsaw calendar days. Activity is a post, a reply, a thank-you or a
// save. A post counts as answered when someone other than its author and the
// team replied within 24 hours, with a reply that is visible: not hidden by
// moderation and not from a restricted or shadowbanned account. Each table is
// read once and grouped by day.
const DAILY_SQL: &str = "WITH team AS (SELECT UNNEST($2::text[]) AS user_id),
    since AS (
        SELECT ((NOW() AT TIME ZONE 'Europe/Warsaw')::date - ($1 - 1))::timestamp
            AT TIME ZONE 'Europe/Warsaw' AS at
    ),
    days AS (
        SELECT generate_series(
            (NOW() AT TIME ZONE 'Europe/Warsaw')::date - ($1 - 1),
            (NOW() AT TIME ZONE 'Europe/Warsaw')::date,
            INTERVAL '1 day'
        )::date AS day
    ),
    human_spots AS (
        SELECT s.id, s.author_id, s.created_at,
               (s.created_at AT TIME ZONE 'Europe/Warsaw')::date AS day
        FROM spots s, since
        WHERE s.created_at >= since.at AND s.author_id NOT IN (SELECT user_id FROM team)
    ),
    human_replies AS (
        SELECT r.author_id, (r.created_at AT TIME ZONE 'Europe/Warsaw')::date AS day
        FROM replies r, since
        WHERE r.created_at >= since.at AND r.author_id NOT IN (SELECT user_id FROM team)
    ),
    activity AS (
        SELECT day, COUNT(DISTINCT user_id) AS accounts FROM (
            SELECT author_id AS user_id, day FROM human_spots
            UNION ALL SELECT author_id, day FROM human_replies
            UNION ALL SELECT l.user_id, (l.created_at AT TIME ZONE 'Europe/Warsaw')::date
                FROM likes l, since WHERE l.created_at >= since.at
            UNION ALL SELECT sv.user_id, (sv.created_at AT TIME ZONE 'Europe/Warsaw')::date
                FROM spot_saves sv, since WHERE sv.created_at >= since.at
        ) acts
        WHERE user_id NOT IN (SELECT user_id FROM team)
        GROUP BY day
    ),
    sign_ups AS (
        SELECT (la.first_accepted_at AT TIME ZONE 'Europe/Warsaw')::date AS day,
               COUNT(*) AS accounts
        FROM legal_acceptances la, since
        WHERE la.first_accepted_at >= since.at
          AND la.user_id NOT IN (SELECT user_id FROM team)
        GROUP BY 1
    ),
    posts AS (
        SELECT hs.day, COUNT(*) AS posts,
            COUNT(*) FILTER (WHERE EXISTS (
                SELECT 1 FROM replies r
                WHERE r.spot_id = hs.id
                  AND r.author_id <> hs.author_id
                  AND r.author_id NOT IN (SELECT user_id FROM team)
                  AND r.moderation_hidden_at IS NULL
                  AND r.author_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
                  AND r.author_id NOT IN (SELECT user_id FROM bespotted_shadowed_accounts)
                  AND r.created_at <= hs.created_at + INTERVAL '24 hours'
            )) AS answered
        FROM human_spots hs
        GROUP BY hs.day
    ),
    reply_counts AS (
        SELECT day, COUNT(*) AS replies FROM human_replies GROUP BY day
    )
    SELECT d.day,
        COALESCE(sign_ups.accounts, 0) AS new_accounts,
        COALESCE(activity.accounts, 0) AS active_accounts,
        COALESCE(posts.posts, 0) AS posts,
        COALESCE(reply_counts.replies, 0) AS replies,
        COALESCE(posts.answered, 0) AS posts_answered_in_day
    FROM days d
    LEFT JOIN sign_ups ON sign_ups.day = d.day
    LEFT JOIN activity ON activity.day = d.day
    LEFT JOIN posts ON posts.day = d.day
    LEFT JOIN reply_counts ON reply_counts.day = d.day
    ORDER BY d.day DESC";

const TOTALS_SQL: &str = "WITH team AS (SELECT UNNEST($1::text[]) AS user_id)
    SELECT
        (SELECT COUNT(*) FROM legal_acceptances
         WHERE user_id NOT IN (SELECT user_id FROM team)),
        (SELECT COUNT(DISTINCT user_id) FROM (
            SELECT author_id AS user_id FROM spots WHERE created_at >= NOW() - INTERVAL '7 days'
            UNION SELECT author_id FROM replies WHERE created_at >= NOW() - INTERVAL '7 days'
            UNION SELECT user_id FROM likes WHERE created_at >= NOW() - INTERVAL '7 days'
            UNION SELECT user_id FROM spot_saves WHERE created_at >= NOW() - INTERVAL '7 days'
         ) recent WHERE user_id NOT IN (SELECT user_id FROM team))";

pub(crate) fn team_ids(state: &AppState) -> Vec<String> {
    let official = env::var(OFFICIAL_PUBLISHER_USER_IDS_ENV).unwrap_or_default();
    state
        .admin_user_ids
        .iter()
        .cloned()
        .chain(rate_limit_bypass_user_ids(&official))
        .collect()
}

pub(crate) async fn get_operator_stats(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Query(query): Query<StatsQuery>,
) -> Result<Json<OperatorStats>, ApiError> {
    require_admin(&state, &user)?;
    let days = query.days.unwrap_or(DEFAULT_DAYS).clamp(1, MAX_DAYS);
    let team = team_ids(&state);
    let day_rows: Vec<DayStats> = sqlx::query_as(DAILY_SQL)
        .bind(days as i32)
        .bind(&team)
        .fetch_all(&state.db)
        .await
        .map_err(ApiError::internal)?;
    let (accounts, active_last_7_days): (i64, i64) = sqlx::query_as(TOTALS_SQL)
        .bind(&team)
        .fetch_one(&state.db)
        .await
        .map_err(ApiError::internal)?;
    Ok(Json(OperatorStats {
        accounts,
        active_last_7_days,
        days: day_rows,
    }))
}
