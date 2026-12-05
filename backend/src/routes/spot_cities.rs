use super::map_cities::{MAP_CITIES, MapCity};
use super::public_read::public_viewer;
use super::spot_feed_filter::*;
use crate::*;
use axum::http::HeaderValue;

// A post counts toward the nearest listed city within this reach. Every place
// in Poland lies closer than this to one of them (the farthest, around Gołdap,
// about 134 km from Olsztyn), so no post in the country is left out.
pub(crate) const CITY_REACH_KM: f64 = 150.0;
const TEASER_CHARS: usize = 120;
const PUBLIC_CACHE_CONTROL: &str = "public, max-age=10";
// A block or an unfollow must show on the next load, not after a cache lapse.
const PRIVATE_CACHE_CONTROL: &str = "private, no-store";
// Each answer reads every live post in the country; a burst of signed-in
// misses waits here instead of filling the pool.
static CITY_LOADS: Semaphore = Semaphore::const_new(4);

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SpotCitiesQuery {
    pub(crate) following_only: Option<bool>,
    pub(crate) hide_official: Option<bool>,
    pub(crate) meetup_only: Option<bool>,
    pub(crate) topic: Option<String>,
}

// The newest post of a city the viewer may see. No author: not for an
// anonymous post, and not needed for a named one.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct CityTeaser {
    pub(crate) id: String,
    pub(crate) excerpt: String,
    pub(crate) created_at: DateTime<Utc>,
    pub(crate) is_anonymous: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SpotCity {
    pub(crate) name: String,
    pub(crate) latitude: f64,
    pub(crate) longitude: f64,
    pub(crate) count: i64,
    pub(crate) events_today: i64,
    // Events starting today or in the six days after.
    pub(crate) events_week: i64,
    pub(crate) newest: Option<CityTeaser>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SpotCities {
    pub(crate) reach_km: f64,
    // Only cities with at least one post, by name.
    pub(crate) cities: Vec<SpotCity>,
}

// What the counts read of a post. Which city it belongs to is worked out here,
// not in SQL: there it cost a sorted pass over every city for every post.
#[derive(Debug, FromRow)]
pub(crate) struct PlacedSpot {
    pub(crate) id: String,
    pub(crate) latitude: f64,
    pub(crate) longitude: f64,
    pub(crate) created_at: DateTime<Utc>,
    pub(crate) is_meetup: bool,
    // Warsaw days from today to the event's start; none for a text-only date.
    pub(crate) start_day: Option<i32>,
    pub(crate) mine: bool,
}

pub(crate) struct CityCount {
    pub(crate) city: &'static MapCity,
    pub(crate) count: i64,
    pub(crate) events_today: i64,
    pub(crate) events_week: i64,
    newest_at: DateTime<Utc>,
    pub(crate) newest_id: String,
    pub(crate) newest_mine: bool,
}

pub(crate) fn spot_cities_router() -> Router<AppState> {
    Router::new().route("/api/spots/cities", get(list_spot_cities))
}

pub(crate) async fn list_spot_cities(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Query(query): Query<SpotCitiesQuery>,
) -> Result<Response, ApiError> {
    let cities = load_spot_cities(&state, &user.0, query).await?;
    Ok(with_cache_control(cities, PRIVATE_CACHE_CONTROL))
}

pub(crate) async fn list_public_spot_cities(
    State(state): State<AppState>,
    Query(query): Query<SpotCitiesQuery>,
) -> Result<Response, ApiError> {
    let Extension(viewer) = public_viewer();
    let cities = load_spot_cities(&state, &viewer.0, query).await?;
    Ok(with_cache_control(cities, PUBLIC_CACHE_CONTROL))
}

fn with_cache_control(cities: SpotCities, value: &'static str) -> Response {
    let mut response = Json(cities).into_response();
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static(value));
    response
}

// The first line of the caption, cut to a teaser.
pub(crate) fn teaser_excerpt(caption: &str) -> String {
    let line = caption
        .lines()
        .map(str::trim)
        .find(|line| !line.is_empty())
        .unwrap_or("");
    line.chars().take(TEASER_CHARS).collect()
}

// Post counts per city with the list's own visibility and feed filters, so a
// count or a teaser never stands for a post this viewer could not open.
// Events count by meetup_starts_at in Warsaw days; an old event with only a
// text date has none and is left out of those two numbers.
pub(crate) async fn load_spot_cities(
    state: &AppState,
    user_id: &str,
    query: SpotCitiesQuery,
) -> Result<SpotCities, ApiError> {
    let cache_key = format!("spots:cities-v1:{user_id}:{query:?}");
    let filter = SpotFeedFilter {
        following_only: query.following_only.unwrap_or(false),
        hide_official: query.hide_official.unwrap_or(false),
        saved_only: false,
        meetup_only: query.meetup_only.unwrap_or(false),
        topic: normalize_feed_topic(query.topic),
    };
    let mut qb = QueryBuilder::<Postgres>::new(
        "SELECT s.id, s.latitude, s.longitude, s.created_at, s.is_meetup,
                (s.meetup_starts_at AT TIME ZONE 'Europe/Warsaw')::date
                    - (NOW() AT TIME ZONE 'Europe/Warsaw')::date AS start_day,
                (s.author_id = ",
    );
    qb.push_bind(user_id.to_owned());
    qb.push(") AS mine FROM spots s");
    push_feed_visibility(&mut qb, state, user_id, Utc::now(), false);
    push_feed_filter(&mut qb, user_id, &filter);

    let loader_state = state.clone();
    let viewer_id = user_id.to_owned();
    cached_json_payload(
        state,
        cache_key,
        LIST_RESPONSE_CACHE_TTL,
        move || async move {
            let spots: Vec<PlacedSpot> = {
                let _permit = CITY_LOADS.acquire().await.map_err(ApiError::internal)?;
                qb.build_query_as::<PlacedSpot>()
                    .fetch_all(&loader_state.db)
                    .await
                    .map_err(ApiError::internal)?
            };
            let counts = count_by_city(spots);
            let picks: Vec<(String, bool)> = counts
                .iter()
                .map(|count| (count.newest_id.clone(), count.newest_mine))
                .collect();
            let cards = spot_cards_for_viewer(&loader_state, &viewer_id, &picks).await?;
            let cities = counts
                .into_iter()
                .map(|count| SpotCity {
                    newest: cards.get(&count.newest_id).map(|card| CityTeaser {
                        id: card.id.clone(),
                        excerpt: teaser_excerpt(&card.caption),
                        created_at: card.created_at,
                        is_anonymous: card.is_anonymous,
                    }),
                    name: count.city.name.to_owned(),
                    latitude: count.city.latitude,
                    longitude: count.city.longitude,
                    count: count.count,
                    events_today: count.events_today,
                    events_week: count.events_week,
                })
                .collect();
            Ok(SpotCities {
                reach_km: CITY_REACH_KM,
                cities,
            })
        },
    )
    .await
}

// Kilometres between a post and a city, flat at city scale: the same measure
// as `distance_km_sql`.
fn distance_km(spot: &PlacedSpot, city: &MapCity) -> f64 {
    let north = (spot.latitude - city.latitude) * 111.32;
    let east = (spot.longitude - city.longitude) * 111.32 * city.latitude.to_radians().cos();
    north.hypot(east)
}

/// Every post goes to its nearest city within reach, the earlier name on a
/// tie. Cities with a post, by name; the newest post of each by time, then id.
pub(crate) fn count_by_city(spots: Vec<PlacedSpot>) -> Vec<CityCount> {
    let mut counts: Vec<Option<CityCount>> = MAP_CITIES.iter().map(|_| None).collect();
    for spot in spots {
        let nearest = MAP_CITIES
            .iter()
            .enumerate()
            .map(|(index, city)| (distance_km(&spot, city), city.name, index))
            .filter(|(distance, _, _)| *distance <= CITY_REACH_KM)
            .min_by(|a, b| a.0.total_cmp(&b.0).then(a.1.cmp(b.1)));
        let Some((_, _, index)) = nearest else {
            continue;
        };
        let event_day = spot.start_day.filter(|_| spot.is_meetup);
        let today = i64::from(event_day == Some(0));
        let week = i64::from(event_day.is_some_and(|day| (0..=6).contains(&day)));
        match &mut counts[index] {
            Some(count) => {
                count.count += 1;
                count.events_today += today;
                count.events_week += week;
                if (spot.created_at, &spot.id) > (count.newest_at, &count.newest_id) {
                    count.newest_at = spot.created_at;
                    count.newest_id = spot.id;
                    count.newest_mine = spot.mine;
                }
            }
            empty => {
                *empty = Some(CityCount {
                    city: &MAP_CITIES[index],
                    count: 1,
                    events_today: today,
                    events_week: week,
                    newest_at: spot.created_at,
                    newest_id: spot.id,
                    newest_mine: spot.mine,
                });
            }
        }
    }
    let mut counts: Vec<CityCount> = counts.into_iter().flatten().collect();
    counts.sort_by(|a, b| a.city.name.cmp(b.city.name));
    counts
}
