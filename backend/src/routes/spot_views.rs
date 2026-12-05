//! Internal view tracking for posts: list/card impressions and detail opens.
//! Counts once per viewer (account or daily rotating IP+UA hash) per Warsaw day.
use std::net::{IpAddr, Ipv4Addr, SocketAddr};

use axum::{extract::ConnectInfo, http::HeaderMap};
use sha2::{Digest, Sha256};

use crate::ip_rate_limit::{client_ip, rate_limit_key};
use crate::routes::admin_stats::team_ids;
use crate::*;

const MAX_IDS_PER_KIND: usize = 50;
const MAX_SPOT_ID_CHARS: usize = 128;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct RecordSpotViewsRequest {
    pub(crate) impressions: Option<Vec<String>>,
    pub(crate) opens: Option<Vec<String>>,
}

fn normalize_ids(raw: Option<Vec<String>>) -> Vec<String> {
    let Some(raw) = raw else {
        return Vec::new();
    };
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for id in raw {
        let trimmed = id.trim();
        if trimmed.is_empty() || trimmed.len() > MAX_SPOT_ID_CHARS {
            continue;
        }
        let owned = trimmed.to_owned();
        if seen.insert(owned.clone()) {
            out.push(owned);
            if out.len() >= MAX_IDS_PER_KIND {
                break;
            }
        }
    }
    out
}

fn collect_view_pairs(request: RecordSpotViewsRequest) -> (Vec<String>, Vec<String>) {
    let impressions = normalize_ids(request.impressions);
    let opens = normalize_ids(request.opens);
    let mut spot_ids = Vec::with_capacity(impressions.len() + opens.len());
    let mut kinds = Vec::with_capacity(impressions.len() + opens.len());
    for id in impressions {
        spot_ids.push(id);
        kinds.push("impression".to_owned());
    }
    for id in opens {
        spot_ids.push(id);
        kinds.push("open".to_owned());
    }
    (spot_ids, kinds)
}

fn guest_viewer_seed(peer: Option<IpAddr>, headers: &HeaderMap) -> String {
    let ip = peer.unwrap_or(IpAddr::V4(Ipv4Addr::LOCALHOST));
    let key_ip = rate_limit_key(client_ip(ip, headers));
    let ua = headers
        .get(header::USER_AGENT)
        .and_then(|value| value.to_str().ok())
        .unwrap_or("");
    let mut hasher = Sha256::new();
    hasher.update(key_ip.to_string().as_bytes());
    hasher.update(b":");
    hasher.update(ua.as_bytes());
    hex::encode(hasher.finalize())
}

pub(crate) async fn record_spot_views(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Json(request): Json<RecordSpotViewsRequest>,
) -> Result<StatusCode, ApiError> {
    if team_ids(&state).iter().any(|id| id == &user.0) {
        return Ok(StatusCode::NO_CONTENT);
    }
    let (spot_ids, kinds) = collect_view_pairs(request);
    if spot_ids.is_empty() {
        return Ok(StatusCode::NO_CONTENT);
    }
    let viewer_key = format!("u:{}", user.0);
    sqlx::query(
        "INSERT INTO spot_views (spot_id, kind, viewer_key)
         SELECT s.id, v.kind, $3
         FROM UNNEST($1::text[], $2::text[]) AS v(spot_id, kind)
         JOIN spots s ON s.id = v.spot_id
         WHERE s.author_id <> $4
           AND s.moderation_hidden_at IS NULL
           AND s.expires_at > NOW()
           AND s.author_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
           AND s.author_id NOT IN (SELECT user_id FROM bespotted_shadowed_accounts)
           AND NOT bespotted_account_is_restricted($4)
           AND $4 NOT IN (SELECT user_id FROM bespotted_shadowed_accounts)
           AND (
               s.visibility = 'public'
               OR (s.visibility = 'followers' AND EXISTS (
                   SELECT 1 FROM follows f
                   WHERE f.follower_id = $4 AND f.following_id = s.author_id
               ))
           )
           AND (s.is_anonymous OR NOT EXISTS (
               SELECT 1 FROM blocks b
               WHERE (b.blocker_id = s.author_id AND b.blocked_id = $4)
                  OR (b.blocked_id = s.author_id AND b.blocker_id = $4)
           ))
         ON CONFLICT (spot_id, kind, viewer_key, view_date) DO NOTHING",
    )
    .bind(&spot_ids)
    .bind(&kinds)
    .bind(&viewer_key)
    .bind(&user.0)
    .execute(&state.db)
    .await
    .map_err(ApiError::internal)?;

    Ok(StatusCode::NO_CONTENT)
}

pub(crate) async fn record_public_spot_views(
    State(state): State<AppState>,
    connect_info: Option<Extension<ConnectInfo<SocketAddr>>>,
    headers: HeaderMap,
    Json(request): Json<RecordSpotViewsRequest>,
) -> Result<StatusCode, ApiError> {
    let (spot_ids, kinds) = collect_view_pairs(request);
    if spot_ids.is_empty() {
        return Ok(StatusCode::NO_CONTENT);
    }
    let viewer_seed = guest_viewer_seed(connect_info.map(|Extension(info)| info.0.ip()), &headers);
    sqlx::query(
        "INSERT INTO spot_views (spot_id, kind, viewer_key)
         SELECT s.id, v.kind,
                'g:' || md5(to_char((NOW() AT TIME ZONE 'Europe/Warsaw')::date, 'YYYY-MM-DD') || ':' || $3)
         FROM UNNEST($1::text[], $2::text[]) AS v(spot_id, kind)
         JOIN spots s ON s.id = v.spot_id
         WHERE s.visibility = 'public'
           AND s.moderation_hidden_at IS NULL
           AND s.expires_at > NOW()
           AND s.author_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
           AND s.author_id NOT IN (SELECT user_id FROM bespotted_shadowed_accounts)
         ON CONFLICT (spot_id, kind, viewer_key, view_date) DO NOTHING",
    )
    .bind(&spot_ids)
    .bind(&kinds)
    .bind(&viewer_seed)
    .execute(&state.db)
    .await
    .map_err(ApiError::internal)?;

    Ok(StatusCode::NO_CONTENT)
}
