use super::public_read::public_viewer;
use super::spot_feed_filter::*;
use super::spot_nearby::push_nearby_distance;
use crate::*;
use axum::http::HeaderValue;

// The map's min zoom shows a city: 30 km on the shorter side, about 72 km on
// the longer side of a 21:9 screen. Each side of the box may span this much.
pub(crate) const MAX_POINTS_BOX_SIDE_KM: f64 = 100.0;
// The web map keeps at most this many posts (MAP_SPOT_CAP), nearest first.
pub(crate) const MAX_SPOT_POINTS: usize = 300;
const PUBLIC_CACHE_CONTROL: &str = "public, max-age=10";
// A block or an unfollow must show on the next load, not after a cache lapse.
const PRIVATE_CACHE_CONTROL: &str = "private, no-store";

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SpotPointsQuery {
    pub(crate) west: Option<f64>,
    pub(crate) south: Option<f64>,
    pub(crate) east: Option<f64>,
    pub(crate) north: Option<f64>,
    pub(crate) following_only: Option<bool>,
    pub(crate) hide_official: Option<bool>,
    pub(crate) meetup_only: Option<bool>,
    pub(crate) topic: Option<String>,
}

// What the map's layout and pins read of a post, and nothing to read.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SpotPoint {
    pub(crate) id: String,
    pub(crate) latitude: f64,
    pub(crate) longitude: f64,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub(crate) is_meetup: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) meetup_at: Option<String>,
    pub(crate) created_at: DateTime<Utc>,
    pub(crate) expires_at: DateTime<Utc>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub(crate) is_anonymous: bool,
    // The pin's letter; never sent for an anonymous post.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) initial: Option<String>,
    // The photo or, for a named post, the author's picture the pin shows.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) picture: Option<String>,
    // The same picture as a square pin-size copy, for the app's map.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) pin_picture: Option<String>,
    #[serde(default, skip_serializing_if = "is_zero")]
    pub(crate) replies_count: i64,
    #[serde(default, skip_serializing_if = "is_zero")]
    pub(crate) likes_count: i64,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SpotPoints {
    pub(crate) points: Vec<SpotPoint>,
    // More posts lie in the box than MAX_SPOT_POINTS; the ones sent are the
    // nearest its center.
    pub(crate) truncated: bool,
}

fn is_zero(value: &i64) -> bool {
    *value == 0
}

struct PointsBox {
    west: f64,
    south: f64,
    east: f64,
    north: f64,
}

impl PointsBox {
    fn parse(query: &SpotPointsQuery) -> Result<Self, ApiError> {
        let (Some(west), Some(south), Some(east), Some(north)) =
            (query.west, query.south, query.east, query.north)
        else {
            return Err(ApiError::BadRequest("Brak obszaru mapy.".into()));
        };
        let finite = [west, south, east, north]
            .iter()
            .all(|value| value.is_finite());
        if !finite
            || !(-90.0..=90.0).contains(&south)
            || !(-90.0..=90.0).contains(&north)
            || !(-180.0..=180.0).contains(&west)
            || !(-180.0..=180.0).contains(&east)
            || south >= north
            || west >= east
        {
            return Err(ApiError::BadRequest("Nieprawidłowe współrzędne.".into()));
        }
        let height_km = (north - south) * 110.574;
        let width_km = (east - west) * longitude_degree_km((south + north) / 2.0);
        if height_km > MAX_POINTS_BOX_SIDE_KM || width_km > MAX_POINTS_BOX_SIDE_KM {
            return Err(ApiError::BadRequest("Obszar mapy jest za duży.".into()));
        }
        Ok(Self {
            west,
            south,
            east,
            north,
        })
    }
}

// The signed-in spot list, its light points twin and the city counts.
pub(crate) fn spot_reads_router() -> Router<AppState> {
    Router::new()
        .route("/api/spots", get(list_spots))
        .route("/api/spots/points", get(list_spot_points))
        .merge(super::spot_cities::spot_cities_router())
}

pub(crate) async fn list_spot_points(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Query(query): Query<SpotPointsQuery>,
) -> Result<Response, ApiError> {
    let points = load_spot_points(&state, &user.0, query).await?;
    Ok(with_cache_control(points, PRIVATE_CACHE_CONTROL))
}

pub(crate) async fn list_public_spot_points(
    State(state): State<AppState>,
    Query(query): Query<SpotPointsQuery>,
) -> Result<Response, ApiError> {
    let Extension(viewer) = public_viewer();
    let points = load_spot_points(&state, &viewer.0, query).await?;
    Ok(with_cache_control(points, PUBLIC_CACHE_CONTROL))
}

fn with_cache_control(points: SpotPoints, value: &'static str) -> Response {
    let mut response = Json(points).into_response();
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static(value));
    response
}

pub(crate) async fn load_spot_points(
    state: &AppState,
    user_id: &str,
    query: SpotPointsQuery,
) -> Result<SpotPoints, ApiError> {
    let bounds = PointsBox::parse(&query)?;
    let cache_key = format!("spots:points-v1:{user_id}:{query:?}");
    let filter = SpotFeedFilter {
        following_only: query.following_only.unwrap_or(false),
        hide_official: query.hide_official.unwrap_or(false),
        saved_only: false,
        meetup_only: query.meetup_only.unwrap_or(false),
        topic: normalize_feed_topic(query.topic),
    };
    let center_lat = (bounds.south + bounds.north) / 2.0;
    let center_lng = (bounds.west + bounds.east) / 2.0;

    let mut qb = QueryBuilder::<Postgres>::new("SELECT s.id, (s.author_id = ");
    qb.push_bind(user_id.to_owned());
    qb.push(") AS mine FROM spots s");
    push_feed_visibility(&mut qb, state, user_id, Utc::now(), false);
    push_feed_filter(&mut qb, user_id, &filter);
    qb.push(" AND point(s.longitude, s.latitude) <@ box(point(");
    qb.push_bind(bounds.west);
    qb.push(", ");
    qb.push_bind(bounds.south);
    qb.push("), point(");
    qb.push_bind(bounds.east);
    qb.push(", ");
    qb.push_bind(bounds.north);
    qb.push("))");
    // The list's nearby order, so the client measures what a cut list covers
    // the same way as for a feed page.
    qb.push(" ORDER BY ");
    push_nearby_distance(&mut qb, "s", center_lat, center_lng);
    qb.push(" ASC, s.id ASC LIMIT ");
    qb.push_bind(MAX_SPOT_POINTS as i64 + 1);

    let loader_state = state.clone();
    let viewer_id = user_id.to_owned();
    let mut result = cached_json_payload(
        state,
        cache_key,
        LIST_RESPONSE_CACHE_TTL,
        move || async move {
            let mut picks: Vec<(String, bool)> = qb
                .build_query_as::<SpotPick>()
                .fetch_all(&loader_state.db)
                .await
                .map_err(ApiError::internal)?
                .into_iter()
                .map(|pick| (pick.id, pick.mine))
                .collect();
            let truncated = picks.len() > MAX_SPOT_POINTS;
            picks.truncate(MAX_SPOT_POINTS);
            let cards = spot_cards_for_viewer(&loader_state, &viewer_id, &picks).await?;
            let points = picks
                .iter()
                .filter_map(|(id, _)| cards.get(id).map(point_of))
                .collect();
            Ok(SpotPoints { points, truncated })
        },
    )
    .await?;
    for point in &mut result.points {
        sign_spot_point_picture(
            state,
            &mut point.picture,
            ImageVariant::Small,
            point.expires_at,
        );
        sign_spot_point_picture(
            state,
            &mut point.pin_picture,
            ImageVariant::Pin,
            point.expires_at,
        );
    }
    Ok(result)
}

fn point_of(card: &Spot) -> SpotPoint {
    SpotPoint {
        id: card.id.clone(),
        latitude: card.latitude,
        longitude: card.longitude,
        is_meetup: card.is_meetup,
        meetup_at: card.meetup_at.clone(),
        created_at: card.created_at,
        expires_at: card.expires_at,
        is_anonymous: card.is_anonymous,
        initial: (!card.is_anonymous)
            .then(|| card.author_name.trim().chars().next().map(String::from))
            .flatten(),
        picture: pin_picture_of(card),
        pin_picture: pin_picture_of(card),
        replies_count: card.replies_count,
        likes_count: card.likes_count,
    }
}
