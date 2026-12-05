//! SQL for the operator's content view. `$1` is the range in Warsaw days and
//! `$2` the team's account ids, left out like in admin_stats.rs. Posts keep
//! only coordinates, so a city is the nearest one from a short built-in list
//! within `CITY_RADIUS_KM`, else `other` (the list is in map_cities.rs).

use super::map_cities::{cities_cte, distance_km_sql as distance_km};

pub(crate) const CITY_RADIUS_KM: f64 = 20.0;

const BASE: &str = "WITH team AS (SELECT UNNEST($2::text[]) AS user_id),
    since AS (
        SELECT ((NOW() AT TIME ZONE 'Europe/Warsaw')::date - ($1 - 1))::timestamp
            AT TIME ZONE 'Europe/Warsaw' AS at
    ),
    posts AS (
        SELECT s.id, s.author_id, s.created_at, s.latitude, s.longitude, s.is_meetup,
               s.is_anonymous, s.media_kind
        FROM spots s, since
        WHERE s.created_at >= since.at AND s.author_id NOT IN (SELECT user_id FROM team)
    ),
    human_replies AS (
        SELECT r.spot_id FROM replies r, since
        WHERE r.created_at >= since.at AND r.author_id NOT IN (SELECT user_id FROM team)
    ),
    located AS (
        SELECT TRUE AS is_post, p.latitude, p.longitude FROM posts p
        UNION ALL
        SELECT FALSE, s.latitude, s.longitude
        FROM human_replies r JOIN spots s ON s.id = r.spot_id
    )";

// A post is answered by a visible reply from someone other than its author
// and the team, the same rule as the daily "answered" count.
pub(crate) fn totals_sql() -> String {
    format!(
        "{BASE},
        first_replies AS (
            SELECT p.id, EXTRACT(EPOCH FROM MIN(r.created_at) - p.created_at) / 60.0 AS minutes
            FROM posts p
            JOIN replies r ON r.spot_id = p.id
            WHERE r.author_id <> p.author_id
              AND r.author_id NOT IN (SELECT user_id FROM team)
              AND r.moderation_hidden_at IS NULL
              AND r.author_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
              AND r.author_id NOT IN (SELECT user_id FROM bespotted_shadowed_accounts)
            GROUP BY p.id, p.created_at
        ),
        views AS (
            SELECT sv.kind
            FROM spot_views sv
            JOIN spots s ON s.id = sv.spot_id,
            since
            WHERE sv.created_at >= since.at
              AND s.author_id NOT IN (SELECT user_id FROM team)
        )
        SELECT
            (SELECT COUNT(*) FROM posts),
            (SELECT COUNT(*) FROM human_replies),
            (SELECT COUNT(*) FROM posts WHERE is_meetup),
            (SELECT COUNT(*) FROM posts WHERE is_anonymous),
            (SELECT COUNT(*) FROM posts WHERE media_kind = 'image'),
            (SELECT COUNT(*) FROM posts WHERE media_kind = 'video'),
            (SELECT COUNT(*) FROM first_replies),
            (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY minutes) FROM first_replies)::float8,
            (SELECT COUNT(*) FROM views WHERE kind = 'impression'),
            (SELECT COUNT(*) FROM views WHERE kind = 'open')"
    )
}

pub(crate) fn cities_sql() -> String {
    let distance = distance_km("l.latitude", "l.longitude", "c.lat", "c.lng");
    let cities = cities_cte();
    format!(
        "{BASE}, {cities}
        SELECT COALESCE(nearest.name, 'other') AS city,
               COUNT(*) FILTER (WHERE l.is_post) AS posts,
               COUNT(*) FILTER (WHERE NOT l.is_post) AS replies
        FROM located l
        LEFT JOIN LATERAL (
            SELECT c.name FROM cities c
            WHERE {distance} <= {CITY_RADIUS_KM}
            ORDER BY {distance}
            LIMIT 1
        ) nearest ON TRUE
        GROUP BY 1
        ORDER BY posts DESC, replies DESC, city"
    )
}

pub(crate) fn hours_sql() -> String {
    format!(
        "{BASE}
        SELECT EXTRACT(HOUR FROM p.created_at AT TIME ZONE 'Europe/Warsaw')::int, COUNT(*)
        FROM posts p GROUP BY 1"
    )
}

pub(crate) fn weekdays_sql() -> String {
    format!(
        "{BASE}
        SELECT EXTRACT(ISODOW FROM p.created_at AT TIME ZONE 'Europe/Warsaw')::int, COUNT(*)
        FROM posts p GROUP BY 1"
    )
}

pub(crate) fn topics_sql() -> String {
    format!(
        "{BASE}
        SELECT st.topic, COUNT(*) AS posts
        FROM posts p JOIN spot_topics st ON st.spot_id = p.id
        GROUP BY st.topic ORDER BY posts DESC, st.topic LIMIT 15"
    )
}

// Custom place hubs are the only named places stored here; automatic places
// come from map tiles in the apps. Circles may nest, so a post can count in
// more than one.
pub(crate) fn places_sql() -> String {
    let distance = distance_km("l.latitude", "l.longitude", "h.latitude", "h.longitude");
    format!(
        "{BASE}
        SELECT h.name, COUNT(*) FILTER (WHERE l.is_post) AS posts,
               COUNT(*) FILTER (WHERE NOT l.is_post) AS replies
        FROM place_hub_overrides h
        JOIN located l ON {distance} * 1000 <= h.radius_meters
        WHERE h.kind = 'custom'
        GROUP BY h.id, h.name
        ORDER BY posts DESC, replies DESC, h.name
        LIMIT 15"
    )
}

pub(crate) const ACCOUNTS_SQL: &str = "SELECT COUNT(*), COUNT(*) FILTER (WHERE analytics_consent)
    FROM legal_acceptances WHERE user_id <> ALL($1::text[])";
