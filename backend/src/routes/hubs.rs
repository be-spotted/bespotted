use crate::*;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct HubQuery {
    pub(crate) lat: Option<f64>,
    pub(crate) lng: Option<f64>,
    pub(crate) radius_km: Option<f64>,
    pub(crate) limit: Option<i64>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct HubSummary {
    pub(crate) id: String,
    pub(crate) kind: String,
    pub(crate) title: String,
    pub(crate) subtitle: String,
    pub(crate) topic: Option<String>,
    pub(crate) icon: String,
    pub(crate) posts_count: i64,
    pub(crate) active_people_count: i64,
    pub(crate) replies_count: i64,
    pub(crate) likes_count: i64,
    pub(crate) distance_km: Option<f64>,
    pub(crate) radius_km: f64,
    pub(crate) score: i64,
}

const HUB_GRID_DEGREES: f64 = 0.02;
// The feed asks for a wide radius, where a few kilometres move the answer very
// little, and every extra cell is another expensive aggregate per refresh.
const HUB_WIDE_GRID_DEGREES: f64 = 0.05;
const HUB_WIDE_RADIUS_KM: f64 = 20.0;
const HUB_MAX_CANDIDATE_SPOTS: i64 = 1_000;
const HUB_TTL_SPREAD_SECONDS: i64 = 60;
// Cells go cold together, so refills wait their turn instead of filling the pool.
static HUB_LOADS: Semaphore = Semaphore::const_new(2);
pub(crate) const HUB_SHARED_VIEWER_ID: &str = "__bespotted_hub_viewer__";

#[derive(Debug, FromRow)]
struct TopicHubRow {
    topic: String,
    posts_count: i64,
    active_people_count: i64,
    replies_count: i64,
    likes_count: i64,
    closest_distance_score: Option<f64>,
}

// Hubs are counts of what is public nearby, so viewers in one grid cell share an
// answer. That keeps a miss from costing one aggregate per user and per position.
// Followers-only posts are left out, and a block does not change the counts.
// Shadowbanned content is left out for everyone, its author included, so no
// author's own view lands in this shared cache.
pub(crate) async fn list_hubs(
    State(state): State<AppState>,
    Extension(_user): Extension<UserId>,
    Query(query): Query<HubQuery>,
) -> Result<Json<Vec<HubSummary>>, ApiError> {
    let radius_km = query.radius_km.unwrap_or(35.0).clamp(2.0, 80.0);
    let grid = if radius_km >= HUB_WIDE_RADIUS_KM {
        HUB_WIDE_GRID_DEGREES
    } else {
        HUB_GRID_DEGREES
    };
    let cell = query
        .lat
        .zip(query.lng)
        .map(|(lat, lng)| (hub_grid_cell(lat, grid), hub_grid_cell(lng, grid)));
    let coordinates = cell.map(|(lat, lng)| (lat as f64 * grid, lng as f64 * grid));
    let limit = query.limit.unwrap_or(16).clamp(4, 40);
    let cache_key = format!("hubs:v2:{cell:?}:{radius_km}:{limit}");
    let now = Utc::now();

    let mut qb = QueryBuilder::<Postgres>::new(
        "SELECT
            st.topic,
            COUNT(*) AS posts_count,
            COUNT(DISTINCT CASE WHEN candidate.is_anonymous THEN 'anonymous:' || candidate.id ELSE candidate.author_id END) AS active_people_count,
            COALESCE(SUM(candidate.replies_count), 0)::BIGINT AS replies_count,
            COALESCE(SUM(candidate.likes_count), 0)::BIGINT AS likes_count,",
    );

    if let Some((lat, lng)) = coordinates {
        let lon_scale = lat.to_radians().cos().abs().max(0.01);
        qb.push(" MIN(((candidate.latitude - ");
        qb.push_bind(lat);
        qb.push(")*(candidate.latitude - ");
        qb.push_bind(lat);
        qb.push(") + ((candidate.longitude - ");
        qb.push_bind(lng);
        qb.push(")*");
        qb.push_bind(lon_scale);
        qb.push(")*((candidate.longitude - ");
        qb.push_bind(lng);
        qb.push(")*");
        qb.push_bind(lon_scale);
        qb.push("))) AS closest_distance_score");
    } else {
        qb.push(" NULL AS closest_distance_score");
    }

    qb.push(
        " FROM (
            SELECT s.id, s.author_id, s.is_anonymous, s.latitude, s.longitude,
              (SELECT COUNT(*) FROM replies r
               WHERE r.spot_id = s.id AND r.moderation_hidden_at IS NULL
                 AND r.author_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
                 AND r.author_id NOT IN (SELECT user_id FROM bespotted_shadowed_accounts)) AS replies_count,
              (SELECT COUNT(*) FROM likes l
               WHERE l.spot_id = s.id
                 AND l.user_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)) AS likes_count
            FROM spots s
            WHERE s.visibility = 'public'",
    );
    push_active_visible_spot_filter(&mut qb, HUB_SHARED_VIEWER_ID, now);

    if let Some((lat, lng)) = coordinates {
        let (lat_delta, lng_delta) = geo_deltas(lat, radius_km);
        qb.push(" AND point(s.longitude, s.latitude) <@ box(point(");
        qb.push_bind(lng - lng_delta);
        qb.push(", ");
        qb.push_bind(lat - lat_delta);
        qb.push("), point(");
        qb.push_bind(lng + lng_delta);
        qb.push(", ");
        qb.push_bind(lat + lat_delta);
        qb.push("))");
    }

    qb.push(" ORDER BY s.created_at DESC LIMIT ");
    qb.push_bind(HUB_MAX_CANDIDATE_SPOTS);
    qb.push(
        ") candidate
          JOIN spot_topics st ON st.spot_id = candidate.id
          GROUP BY st.topic
          ORDER BY (
              COUNT(*) * 4
              + COUNT(DISTINCT CASE WHEN candidate.is_anonymous THEN 'anonymous:' || candidate.id ELSE candidate.author_id END) * 3
              + COALESCE(SUM(candidate.replies_count), 0)::BIGINT * 2
              + COALESCE(SUM(candidate.likes_count), 0)::BIGINT
          ) DESC,
          COUNT(*) DESC
          LIMIT ",
    );
    qb.push_bind(limit);

    let db = state.db.clone();
    let hubs =
        cached_shared_json_payload(&state, cache_key, hub_cache_ttl(cell), move || async move {
            let _permit = HUB_LOADS.acquire().await.map_err(ApiError::internal)?;
            let rows = qb
                .build_query_as::<TopicHubRow>()
                .fetch_all(&db)
                .await
                .map_err(ApiError::internal)?;

            Ok(rows
                .into_iter()
                .map(|row| {
                    let distance_km = row
                        .closest_distance_score
                        .map(|score| ((score.max(0.0).sqrt() * 111.0) * 10.0).round() / 10.0);
                    let score = row.posts_count * 4
                        + row.active_people_count * 3
                        + row.replies_count * 2
                        + row.likes_count;
                    HubSummary {
                        id: format!("topic:{}", row.topic),
                        kind: "topic".to_owned(),
                        title: format!("#{}", row.topic),
                        subtitle: hub_subtitle(row.posts_count, row.active_people_count),
                        icon: topic_icon(&row.topic).to_owned(),
                        topic: Some(row.topic),
                        posts_count: row.posts_count,
                        active_people_count: row.active_people_count,
                        replies_count: row.replies_count,
                        likes_count: row.likes_count,
                        distance_km,
                        radius_km,
                        score,
                    }
                })
                .collect::<Vec<HubSummary>>())
        })
        .await?;

    Ok(Json(hubs))
}

pub(crate) fn hub_subtitle(posts: i64, people: i64) -> String {
    format!(
        "{posts} {} · {people} {}",
        polish_plural(posts, "wpis", "wpisy", "wpisów"),
        polish_plural(people, "osoba", "osoby", "osób"),
    )
}

fn polish_plural(
    count: i64,
    one: &'static str,
    few: &'static str,
    many: &'static str,
) -> &'static str {
    if count == 1 {
        return one;
    }
    let tens = count.rem_euclid(100);
    match count.rem_euclid(10) {
        2..=4 if !(12..=14).contains(&tens) => few,
        _ => many,
    }
}

pub(crate) fn hub_cache_ttl(cell: Option<(i64, i64)>) -> StdDuration {
    let (lat, lng) = cell.unwrap_or_default();
    let spread = lat
        .wrapping_mul(31)
        .wrapping_add(lng)
        .rem_euclid(HUB_TTL_SPREAD_SECONDS);
    HUB_RESPONSE_CACHE_TTL + StdDuration::from_secs(spread as u64)
}

fn hub_grid_cell(value: f64, grid: f64) -> i64 {
    (value / grid).round() as i64
}
