//! The first page of the plain nearby feed, read from a small area.
//!
//! The feed orders by true distance: longitude shrunk to its length at the
//! viewer's latitude. The location index orders by raw degrees, so the general
//! query can only use it for the area and then sorts every active post there.
//! Here the index first hands over the nearest posts by raw degrees, one page
//! of them. The farthest of those, in true distance, is a radius that surely
//! holds a full page, so the feed's own query then runs on that small box
//! instead of the whole area and gives the same page.
use super::spot_feed_filter::*;
use crate::*;

// Room for rounding between the distance read back and the box built from it.
const BOX_MARGIN: f64 = 1.0 + 1e-9;

pub(crate) struct NearbyFirstPage {
    nearest: QueryBuilder<'static, Postgres>,
    // The feed's query up to its area; the box and the order come in `load`.
    page: QueryBuilder<'static, Postgres>,
    area: NearbyArea,
    limit: usize,
}

pub(crate) struct NearbyArea {
    pub(crate) lat: f64,
    pub(crate) lng: f64,
    pub(crate) radius_km: f64,
}

impl NearbyFirstPage {
    // A filter that keeps few posts would make the index walk the whole area
    // post by post, which is slower than the general query's one pass.
    pub(crate) fn suits(filter: &SpotFeedFilter) -> bool {
        !filter.following_only
            && !filter.saved_only
            && !filter.meetup_only
            && filter.topic.is_none()
    }

    pub(crate) fn new(
        state: &AppState,
        user_id: &str,
        now: DateTime<Utc>,
        filter: &SpotFeedFilter,
        area: NearbyArea,
        limit: i64,
    ) -> Self {
        let limit = limit.max(1) as usize;
        let (lat_delta, lng_delta) = geo_deltas(area.lat, area.radius_km);
        let mut nearest =
            QueryBuilder::<Postgres>::new("SELECT MAX(near.distance), COUNT(*) FROM (SELECT ");
        push_nearby_distance(&mut nearest, "s", area.lat, area.lng);
        nearest.push(" AS distance FROM spots s");
        push_feed_visibility(&mut nearest, state, user_id, now, false);
        push_feed_filter(&mut nearest, user_id, filter);
        push_box(&mut nearest, &area, lat_delta, lng_delta);
        nearest.push(" ORDER BY point(s.longitude, s.latitude) <-> point(");
        nearest.push_bind(area.lng);
        nearest.push(", ");
        nearest.push_bind(area.lat);
        nearest.push(") LIMIT ");
        nearest.push_bind(limit as i64);
        nearest.push(") near");

        let mut page = QueryBuilder::<Postgres>::new("SELECT s.id, (s.author_id = ");
        page.push_bind(user_id.to_owned());
        page.push(") AS mine FROM spots s");
        push_feed_visibility(&mut page, state, user_id, now, false);
        push_feed_filter(&mut page, user_id, filter);
        Self {
            nearest,
            page,
            area,
            limit,
        }
    }

    /// The page, or `None` when the area holds less than a page and the
    /// general query answers as cheaply.
    pub(crate) async fn load(
        mut self,
        db: &PgPool,
    ) -> Result<Option<Vec<(String, bool)>>, ApiError> {
        let (farthest, found): (Option<f64>, i64) = self
            .nearest
            .build_query_as()
            .fetch_one(db)
            .await
            .map_err(ApiError::internal)?;
        let Some(farthest) = farthest.filter(|_| found as usize >= self.limit) else {
            return Ok(None);
        };
        let (lat_delta, lng_delta) = tight_deltas(&self.area, farthest);
        let mut page = self.page;
        push_box(&mut page, &self.area, lat_delta, lng_delta);
        page.push(" ORDER BY ");
        push_nearby_distance(&mut page, "s", self.area.lat, self.area.lng);
        page.push(" ASC, s.created_at DESC, s.id ASC LIMIT ");
        page.push_bind(self.limit as i64);
        let picks = page
            .build_query_as::<(String, bool)>()
            .fetch_all(db)
            .await
            .map_err(ApiError::internal)?;
        // A post that left between the two reads would make a short page,
        // and a short page tells the client the feed has ended.
        Ok((picks.len() >= self.limit).then_some(picks))
    }
}

/// Half the height and width of the box that holds every post no farther
/// than `farthest` (the feed's squared distance), never past the asked area.
/// A whole page lies within `farthest`, so the feed's order on this box
/// gives the same page as on the whole area.
pub(crate) fn tight_deltas(area: &NearbyArea, farthest: f64) -> (f64, f64) {
    let (lat_delta, lng_delta) = geo_deltas(area.lat, area.radius_km);
    let reach = farthest.max(0.0).sqrt() * BOX_MARGIN;
    let lon_scale = area.lat.to_radians().cos().abs().max(0.01);
    (reach.min(lat_delta), (reach / lon_scale).min(lng_delta))
}

fn push_box(qb: &mut QueryBuilder<Postgres>, area: &NearbyArea, lat_delta: f64, lng_delta: f64) {
    qb.push(" AND point(s.longitude, s.latitude) <@ box(point(");
    qb.push_bind(area.lng - lng_delta);
    qb.push(", ");
    qb.push_bind(area.lat - lat_delta);
    qb.push("), point(");
    qb.push_bind(area.lng + lng_delta);
    qb.push(", ");
    qb.push_bind(area.lat + lat_delta);
    qb.push("))");
}

// Squared distance in latitude degrees, with longitude shrunk to its true
// length at the viewer's latitude. ORDER BY and the cursor must use this exact
// expression, or a page boundary skips or repeats spots.
pub(crate) fn push_nearby_distance(
    qb: &mut QueryBuilder<Postgres>,
    alias: &str,
    lat: f64,
    lng: f64,
) {
    let lon_scale = lat.to_radians().cos().abs().max(0.01);
    qb.push(format!("(({alias}.latitude - "));
    qb.push_bind(lat);
    qb.push(format!(")*({alias}.latitude - "));
    qb.push_bind(lat);
    qb.push(format!(") + (({alias}.longitude - "));
    qb.push_bind(lng);
    qb.push(")*");
    qb.push_bind(lon_scale);
    qb.push(format!(")*(({alias}.longitude - "));
    qb.push_bind(lng);
    qb.push(")*");
    qb.push_bind(lon_scale);
    qb.push("))");
}

// The cursor spot's distance is recomputed here, so it matches the ORDER BY
// bit for bit. The client's value only stands in when that spot is gone.
pub(crate) fn push_nearby_cursor_distance(
    qb: &mut QueryBuilder<Postgres>,
    lat: f64,
    lng: f64,
    cursor_id: &str,
    fallback: f64,
    user_id: &str,
) {
    qb.push("COALESCE((SELECT ");
    push_nearby_distance(qb, "c", lat, lng);
    qb.push(" FROM spots c WHERE c.id = ");
    qb.push_bind(cursor_id.to_owned());
    // Without this, the id of a followers-only spot would work as a ruler for
    // its position.
    qb.push(" AND c.moderation_hidden_at IS NULL AND (c.visibility = 'public' OR c.author_id = ");
    qb.push_bind(user_id.to_owned());
    qb.push(" OR (c.visibility = 'followers' AND EXISTS (SELECT 1 FROM follows cf WHERE cf.follower_id = ");
    qb.push_bind(user_id.to_owned());
    qb.push(" AND cf.following_id = c.author_id)))");
    qb.push("), ");
    qb.push_bind(fallback);
    qb.push(")");
}
