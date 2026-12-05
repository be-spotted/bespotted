use crate::*;

pub(crate) fn longitude_degree_km(lat: f64) -> f64 {
    (111.320 * lat.to_radians().cos().abs()).max(1.0)
}

pub(crate) fn geo_deltas(lat: f64, radius_km: f64) -> (f64, f64) {
    (radius_km / 110.574, radius_km / longitude_degree_km(lat))
}

pub(crate) fn parse_spot_ttl_hours(raw: Option<&str>) -> Result<i64, ApiError> {
    let Some(raw) = raw else {
        return Ok(DEFAULT_SPOT_TTL_DAYS * 24);
    };
    let hours = raw
        .trim()
        .parse::<i64>()
        .map_err(|_| ApiError::BadRequest("Nieprawidłowy czas aktywności spotu.".into()))?;
    Ok(hours.clamp(MIN_SPOT_TTL_HOURS, MAX_SPOT_TTL_DAYS * 24))
}

pub(crate) fn normalize_spot_visibility(raw: Option<&str>) -> Result<String, ApiError> {
    let value = raw.unwrap_or("public").trim().to_lowercase();
    match value.as_str() {
        "" | "public" => Ok("public".to_owned()),
        "followers" => Ok("followers".to_owned()),
        _ => Err(ApiError::BadRequest(
            "Nieprawidłowa widoczność spotu.".into(),
        )),
    }
}

pub(crate) fn push_active_visible_spot_filter(
    qb: &mut QueryBuilder<Postgres>,
    user_id: &str,
    now: DateTime<Utc>,
) {
    push_visible_spot_filter(qb, user_id, now, false, false);
}

pub(crate) fn push_profile_visible_spot_filter(
    qb: &mut QueryBuilder<Postgres>,
    user_id: &str,
    now: DateTime<Utc>,
    include_expired_own: bool,
    operator: bool,
) {
    push_visible_spot_filter(qb, user_id, now, include_expired_own, operator);
}

/// The operator sees shadowbanned content, marked, so they can act on it.
pub(crate) fn sees_shadowed_content(state: &AppState, user_id: &str) -> bool {
    state.admin_user_ids.contains(user_id)
}

/// Hides shadowbanned authors from everyone but themselves. `column` must be
/// NOT NULL, as for bespotted_restricted_accounts.
pub(crate) fn push_shadow_filter(qb: &mut QueryBuilder<Postgres>, column: &str, viewer_id: &str) {
    qb.push(format!(
        " AND {column} NOT IN (SELECT user_id FROM bespotted_shadowed_accounts WHERE user_id <> "
    ));
    qb.push_bind(viewer_id.to_owned());
    qb.push(")");
}

fn push_visible_spot_filter(
    qb: &mut QueryBuilder<Postgres>,
    user_id: &str,
    now: DateTime<Utc>,
    include_expired_own: bool,
    operator: bool,
) {
    if !operator {
        push_shadow_filter(qb, "s.author_id", user_id);
    }
    qb.push(" AND s.moderation_hidden_at IS NULL AND s.author_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts) AND (");
    qb.push("s.expires_at > ");
    qb.push_bind(now);
    if include_expired_own {
        qb.push(" OR s.author_id = ");
        qb.push_bind(user_id.to_owned());
    }
    qb.push(")");
    qb.push(" AND (s.visibility = 'public' OR s.author_id = ");
    qb.push_bind(user_id.to_owned());
    qb.push(" OR (s.visibility = 'followers' AND EXISTS (SELECT 1 FROM follows vf WHERE vf.follower_id = ");
    qb.push_bind(user_id.to_owned());
    qb.push(" AND vf.following_id = s.author_id AND vf.follower_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts) AND vf.following_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts))))");
}

pub(crate) fn topic_icon(topic: &str) -> &'static str {
    match topic {
        "pomoc" | "zguba" | "oddam" | "bezpieczeństwo" => "hand-heart-outline",
        "meetup" | "spotkanie" | "sąsiedzi" => "account-group-outline",
        "sport" | "bieganie" | "rower" => "run",
        "kawa" | "praca" => "coffee-outline",
        "park" | "rośliny" | "spacer" => "tree-outline",
        "książki" | "wymiana" => "book-open-page-variant-outline",
        _ => "forum-outline",
    }
}
