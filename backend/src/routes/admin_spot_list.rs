use crate::routes::admin_content::{AdminSpot, SpotRow, admin_spot_from_row, spot_select};
use crate::*;

const DEFAULT_LIMIT: i64 = 20;
const MAX_LIMIT: i64 = 50;

#[derive(Debug, Deserialize)]
pub(crate) struct AdminSpotListQuery {
    pub(crate) sort: Option<String>,
    pub(crate) cursor: Option<String>,
    pub(crate) limit: Option<i64>,
    pub(crate) state: Option<String>,
    pub(crate) q: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AdminSpotPage {
    items: Vec<AdminSpot>,
    next_cursor: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq)]
enum Sort {
    Recent,
    Active,
}

#[derive(Debug, PartialEq)]
struct Cursor {
    activity: i64,
    created_at: DateTime<Utc>,
    id: String,
}

fn bad_request(message: &str) -> ApiError {
    ApiError::BadRequest(message.into())
}

fn parse_sort(raw: Option<&str>) -> Result<Sort, ApiError> {
    match raw.map(str::trim).unwrap_or("recent") {
        "" | "recent" => Ok(Sort::Recent),
        "active" => Ok(Sort::Active),
        _ => Err(bad_request("Sortowanie: recent albo active.")),
    }
}

/// The SQL condition on the hide, if any.
fn parse_state(raw: Option<&str>) -> Result<Option<&'static str>, ApiError> {
    match raw.map(str::trim).unwrap_or("all") {
        "" | "all" => Ok(None),
        "visible" => Ok(Some("spot.hidden_at IS NULL")),
        "hidden" => Ok(Some("spot.hidden_at IS NOT NULL")),
        _ => Err(bad_request("Stan: all, visible albo hidden.")),
    }
}

// Opaque to the client. The sort is part of it, so a cursor from the other
// sort is refused instead of skipping rows.
fn encode_cursor(sort: Sort, cursor: &Cursor) -> String {
    let micros = cursor.created_at.timestamp_micros();
    match sort {
        Sort::Recent => format!("r:{micros}:{}", cursor.id),
        Sort::Active => format!("a:{}:{micros}:{}", cursor.activity, cursor.id),
    }
}

fn parse_cursor(sort: Sort, raw: &str) -> Result<Cursor, ApiError> {
    let invalid = || bad_request("Nieprawidłowy kursor.");
    let (activity, rest) = match sort {
        Sort::Recent => (0, raw.strip_prefix("r:").ok_or_else(invalid)?),
        Sort::Active => {
            let (activity, rest) = raw
                .strip_prefix("a:")
                .and_then(|rest| rest.split_once(':'))
                .ok_or_else(invalid)?;
            (activity.parse::<i64>().map_err(|_| invalid())?, rest)
        }
    };
    let (micros, id) = rest.split_once(':').ok_or_else(invalid)?;
    let created_at = micros
        .parse::<i64>()
        .ok()
        .and_then(DateTime::from_timestamp_micros)
        .ok_or_else(invalid)?;
    let id = normalize_action_target_id(id)?;
    Ok(Cursor {
        activity,
        created_at,
        id,
    })
}

/// A page of posts for the operator, whatever their visibility, hide or
/// author ban. `active` ranks by replies (hidden ones too) plus likes.
pub(crate) async fn list_admin_spots(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Query(query): Query<AdminSpotListQuery>,
) -> Result<Response, ApiError> {
    require_admin(&state, &user)?;
    // No index serves a caption search, so it is refused rather than ignored.
    if query.q.as_deref().is_some_and(|q| !q.trim().is_empty()) {
        return Err(bad_request("Wyszukiwanie w treści nie jest dostępne."));
    }
    let sort = parse_sort(query.sort.as_deref())?;
    let hidden_filter = parse_state(query.state.as_deref())?;
    let cursor = query
        .cursor
        .as_deref()
        .filter(|raw| !raw.is_empty())
        .map(|raw| parse_cursor(sort, raw))
        .transpose()?;
    let limit = query.limit.unwrap_or(DEFAULT_LIMIT).clamp(1, MAX_LIMIT);

    let activity = "spot.reply_count + spot.like_count";
    let mut sql = QueryBuilder::<Postgres>::new("SELECT * FROM (");
    sql.push(spot_select()).push(") spot WHERE TRUE");
    if let Some(filter) = hidden_filter {
        sql.push(" AND ").push(filter);
    }
    if let Some(cursor) = cursor {
        match sort {
            Sort::Recent => sql.push(" AND (spot.created_at, spot.id) < ("),
            Sort::Active => sql
                .push(format!(" AND ({activity}, spot.created_at, spot.id) < ("))
                .push_bind(cursor.activity)
                .push(", "),
        };
        sql.push_bind(cursor.created_at)
            .push(", ")
            .push_bind(cursor.id)
            .push(")");
    }
    match sort {
        Sort::Recent => sql.push(" ORDER BY spot.created_at DESC, spot.id DESC"),
        Sort::Active => sql.push(format!(
            " ORDER BY {activity} DESC, spot.created_at DESC, spot.id DESC"
        )),
    };
    sql.push(" LIMIT ").push_bind(limit + 1);

    let mut rows = sql
        .build_query_as::<SpotRow>()
        .fetch_all(&state.db)
        .await
        .map_err(ApiError::internal)?;
    let next_cursor = if rows.len() as i64 > limit {
        rows.truncate(limit as usize);
        rows.last().map(|row| {
            encode_cursor(
                sort,
                &Cursor {
                    activity: row.reply_count + row.like_count,
                    created_at: row.target.created_at,
                    id: row.target.id.clone(),
                },
            )
        })
    } else {
        None
    };
    let items = rows
        .into_iter()
        .map(|row| admin_spot_from_row(&state, row))
        .collect();
    Ok(no_store_action_json(AdminSpotPage { items, next_cursor }))
}
