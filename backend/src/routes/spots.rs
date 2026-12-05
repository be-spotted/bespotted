use super::spot_event_order::*;
use super::spot_feed_filter::*;
use super::spot_helpers::*;
use super::spot_nearby::*;
use crate::*;

pub(crate) async fn list_spots(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Query(query): Query<SpotQuery>,
) -> Result<Json<Vec<Spot>>, ApiError> {
    let user_id = user.0;
    let cache_key = format!("spots:v1:{user_id}:{query:?}");
    let coordinates = query.lat.zip(query.lng);
    if coordinates.is_some_and(|(lat, lng)| {
        !(-90.0..=90.0).contains(&lat) || !(-180.0..=180.0).contains(&lng)
    }) {
        return Err(ApiError::BadRequest("Nieprawidłowe współrzędne.".into()));
    }
    let requested_id = query.id.filter(|value| !value.is_empty());
    let filter = SpotFeedFilter {
        following_only: query.following_only.unwrap_or(false),
        hide_official: query.hide_official.unwrap_or(false),
        saved_only: query.saved_only.unwrap_or(false),
        meetup_only: query.meetup_only.unwrap_or(false),
        topic: normalize_feed_topic(query.topic),
    };
    let sort_mode = query.sort.as_deref().unwrap_or("nearby").to_lowercase();
    let radius_km = coordinates.map(|_| {
        query
            .radius_km
            .filter(|value| value.is_finite())
            .unwrap_or(80.0)
            .clamp(0.5, 80.0)
    });
    let min_distance_km = query
        .min_distance_km
        .filter(|value| value.is_finite() && *value > 0.0)
        .map(|value| value.clamp(0.2, 80.0));
    let cursor_before = parse_spot_cursor_before(query.cursor_before.as_deref())?;
    let cursor_distance = query
        .cursor_distance
        .filter(|value| value.is_finite() && *value >= 0.0);
    let cursor_id = query.cursor_id.filter(|value| !value.is_empty());
    let include_expired_own = requested_id.is_some();
    let rising = sort_mode == "rising";
    let limit = query
        .limit
        .unwrap_or(DEFAULT_SPOT_LIMIT)
        .clamp(1, MAX_SPOT_LIMIT);
    let now = Utc::now();
    let plain_first_page = !rising
        && requested_id.is_none()
        && cursor_before.is_none()
        && cursor_distance.is_none()
        && cursor_id.is_none()
        && min_distance_km.is_none()
        && NearbyFirstPage::suits(&filter);
    let nearby_first = match (coordinates, radius_km) {
        (Some((lat, lng)), Some(radius_km)) if plain_first_page => {
            let area = NearbyArea {
                lat,
                lng,
                radius_km,
            };
            Some(NearbyFirstPage::new(
                &state, &user_id, now, &filter, area, limit,
            ))
        }
        _ => None,
    };

    let mut qb = QueryBuilder::<Postgres>::new("SELECT s.id, (s.author_id = ");
    qb.push_bind(&user_id);
    qb.push(") AS mine FROM spots s");
    push_feed_visibility(&mut qb, &state, &user_id, now, include_expired_own);
    push_feed_filter(&mut qb, &user_id, &filter);
    if let Some(requested_id) = requested_id {
        qb.push(" AND s.id = ");
        qb.push_bind(requested_id);
    }
    let saved_order = filter.saved_only && sort_mode == "saved";
    let event_order = filter.meetup_only && !rising && !saved_order;
    if rising {
        push_rising_cursor(&mut qb, cursor_id.as_deref(), cursor_before);
    } else if event_order {
        if let Some(cursor_id) = cursor_id.as_deref() {
            push_event_cursor(&mut qb, cursor_id, now);
        }
    } else if coordinates.is_none()
        && let Some(cursor_before) = cursor_before
    {
        push_created_at_cursor(&mut qb, cursor_before, cursor_id.as_deref());
    }

    if let (Some((lat, lng)), Some(radius_km)) = (coordinates, radius_km) {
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

    if let (Some((lat, lng)), Some(min_distance_km)) = (coordinates, min_distance_km) {
        qb.push(" AND ");
        push_nearby_distance(&mut qb, "s", lat, lng);
        qb.push(" >= ");
        qb.push_bind((min_distance_km / 111.0).powi(2));
    }

    if !rising
        && !event_order
        && let (Some((lat, lng)), Some(cursor_distance), Some(cursor_before), Some(cursor_id)) =
            (coordinates, cursor_distance, cursor_before, cursor_id)
    {
        qb.push(" AND (");
        push_nearby_distance(&mut qb, "s", lat, lng);
        qb.push(" > ");
        push_nearby_cursor_distance(&mut qb, lat, lng, &cursor_id, cursor_distance, &user_id);
        qb.push(" OR (");
        push_nearby_distance(&mut qb, "s", lat, lng);
        qb.push(" = ");
        push_nearby_cursor_distance(&mut qb, lat, lng, &cursor_id, cursor_distance, &user_id);
        qb.push(" AND (s.created_at < ");
        qb.push_bind(cursor_before);
        qb.push(" OR (s.created_at = ");
        qb.push_bind(cursor_before);
        qb.push(" AND s.id > ");
        qb.push_bind(cursor_id);
        qb.push("))))");
    }

    if saved_order {
        push_saved_order(&mut qb, &user_id, now);
        qb.push_bind(limit);
    } else if event_order {
        push_event_order(&mut qb, now);
        qb.push_bind(limit);
    } else if rising {
        qb.push(format!(
            " ORDER BY {} DESC, s.created_at DESC, s.id ASC LIMIT ",
            rising_score("s")
        ));
        qb.push_bind(limit);
    } else if let Some((lat, lng)) = coordinates {
        qb.push(" ORDER BY ");
        push_nearby_distance(&mut qb, "s", lat, lng);
        qb.push(" ASC, s.created_at DESC, s.id ASC LIMIT ");
        qb.push_bind(limit);
    } else {
        qb.push(" ORDER BY s.created_at DESC, s.id ASC LIMIT ");
        qb.push_bind(limit);
    }
    let loader_state = state.clone();
    let viewer_id = user_id.clone();
    let mut rows = cached_json_payload(
        &state,
        cache_key,
        LIST_RESPONSE_CACHE_TTL,
        move || async move {
            let indexed = match nearby_first {
                Some(page) => page.load(&loader_state.db).await?,
                None => None,
            };
            let picks: Vec<(String, bool)> = match indexed {
                Some(picks) => picks,
                None => qb
                    .build_query_as::<SpotPick>()
                    .fetch_all(&loader_state.db)
                    .await
                    .map_err(ApiError::internal)?
                    .into_iter()
                    .map(|pick| (pick.id, pick.mine))
                    .collect(),
            };
            let mut cards = spot_cards_for_viewer(&loader_state, &viewer_id, &picks).await?;
            Ok(picks
                .iter()
                .filter_map(|(id, _)| cards.remove(id))
                .collect::<Vec<Spot>>())
        },
    )
    .await?;
    if include_expired_own {
        sign_owned_profile_spot_collection(&state, &mut rows);
    } else {
        sign_spot_collection(&state, &mut rows);
    }

    Ok(Json(rows))
}

// The saved list: upcoming events first, soonest at the top, then everything
// else by when it was saved, newest first. It has no cursor; the apps load
// one page.
fn push_saved_order(qb: &mut QueryBuilder<Postgres>, user_id: &str, now: DateTime<Utc>) {
    let start = "bespotted_event_start(s.is_meetup, s.meetup_starts_at, s.meetup_at)";
    qb.push(format!(" ORDER BY ({start} > "));
    qb.push_bind(now);
    qb.push(format!(") IS TRUE DESC, CASE WHEN {start} > "));
    qb.push_bind(now);
    qb.push(format!(" THEN {start} END ASC, (SELECT ss.created_at FROM spot_saves ss WHERE ss.spot_id = s.id AND ss.user_id = "
    ));
    qb.push_bind(user_id.to_owned());
    qb.push(") DESC NULLS LAST, s.id ASC LIMIT ");
}

fn rising_score(alias: &str) -> String {
    format!(
        "((SELECT COUNT(*) FROM replies rc_rank
           WHERE rc_rank.spot_id = {alias}.id AND rc_rank.moderation_hidden_at IS NULL
             AND rc_rank.author_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
             AND rc_rank.author_id NOT IN (SELECT user_id FROM bespotted_shadowed_accounts)) * 4
          + (SELECT COUNT(*) FROM likes lc_rank WHERE lc_rank.spot_id = {alias}.id
             AND lc_rank.user_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)) * 2)"
    )
}

// Rising is ordered by score, so the next page starts after the last spot's
// score, not its distance. Clients name that spot by id, or only by its time
// when they have no location.
fn push_rising_cursor(
    qb: &mut QueryBuilder<Postgres>,
    cursor_id: Option<&str>,
    cursor_before: Option<DateTime<Utc>>,
) {
    if cursor_id.is_none() && cursor_before.is_none() {
        return;
    }
    qb.push(format!(
        " AND EXISTS (SELECT 1 FROM (SELECT {} AS score, c.created_at, c.id FROM spots c WHERE ",
        rising_score("c")
    ));
    match cursor_id {
        Some(cursor_id) => {
            qb.push("c.id = ");
            qb.push_bind(cursor_id.to_owned());
        }
        None => {
            qb.push("c.created_at = ");
            qb.push_bind(cursor_before);
        }
    }
    qb.push(format!(
        " ORDER BY c.id DESC LIMIT 1) cursor_spot
         WHERE {score} < cursor_spot.score
            OR ({score} = cursor_spot.score AND (s.created_at < cursor_spot.created_at
                OR (s.created_at = cursor_spot.created_at AND s.id > cursor_spot.id))))",
        score = rising_score("s")
    ));
}

fn push_created_at_cursor(
    qb: &mut QueryBuilder<Postgres>,
    cursor_before: DateTime<Utc>,
    cursor_id: Option<&str>,
) {
    qb.push(" AND (s.created_at < ");
    qb.push_bind(cursor_before);
    if let Some(cursor_id) = cursor_id {
        qb.push(" OR (s.created_at = ");
        qb.push_bind(cursor_before);
        qb.push(" AND s.id > ");
        qb.push_bind(cursor_id.to_owned());
        qb.push(")");
    }
    qb.push(")");
}

pub(crate) async fn get_spot(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(id): Path<String>,
) -> Result<Json<Spot>, ApiError> {
    let Json(mut spots) = list_spots(
        State(state),
        Extension(user),
        Query(SpotQuery {
            lat: None,
            lng: None,
            id: Some(id),
            following_only: None,
            hide_official: None,
            saved_only: None,
            topic: None,
            meetup_only: None,
            cursor_before: None,
            cursor_distance: None,
            cursor_id: None,
            sort: None,
            min_distance_km: None,
            radius_km: None,
            limit: Some(1),
        }),
    )
    .await?;
    spots
        .pop()
        .map(Json)
        .ok_or_else(|| ApiError::NotFound("Nie znaleziono spotu.".into()))
}

pub(crate) async fn delete_spot(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(id): Path<String>,
) -> Result<StatusCode, ApiError> {
    require_account_unrestricted(&state.db, &user.0).await?;
    let media_urls = find_owned_spot_media_files(&state.db, &id, &user.0).await?;
    let result = sqlx::query("DELETE FROM spots WHERE id = $1 AND author_id = $2")
        .bind(&id)
        .bind(&user.0)
        .execute(&state.db)
        .await
        .map_err(map_account_write_error)?;

    if result.rows_affected() == 0 {
        return Err(ApiError::NotFound(
            "Nie znaleziono spotu albo nie masz uprawnień do usunięcia.".into(),
        ));
    }
    if let Some(files) = media_urls {
        files.remove().await;
    }
    clear_response_cache(&state).await;

    Ok(StatusCode::NO_CONTENT)
}

pub(crate) async fn toggle_like(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(id): Path<String>,
) -> Result<Json<Value>, ApiError> {
    require_account_unrestricted(&state.db, &user.0).await?;
    require_current_legal_acceptance(&state.db, &user.0).await?;
    ensure_spot_visible_to_user(&state.db, &id, &user.0).await?;

    let owns_spot: bool =
        sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM spots WHERE id = $1 AND author_id = $2)")
            .bind(&id)
            .bind(&user.0)
            .fetch_one(&state.db)
            .await
            .map_err(ApiError::internal)?;
    if owns_spot {
        return Err(ApiError::Forbidden(
            "Nie możesz polubić własnego wpisu.".into(),
        ));
    }

    let liked = {
        let has: i64 =
            sqlx::query_scalar("SELECT COUNT(*) FROM likes WHERE spot_id = $1 AND user_id = $2")
                .bind(&id)
                .bind(&user.0)
                .fetch_one(&state.db)
                .await
                .map_err(ApiError::internal)?;
        has == 0
    };

    if liked {
        let now = Utc::now();
        let inserted: Option<i32> = sqlx::query_scalar(
            "INSERT INTO likes (spot_id, user_id, created_at)
             SELECT $1, $2, $3 WHERE EXISTS (SELECT 1 FROM spots WHERE id = $4)
             ON CONFLICT DO NOTHING
             RETURNING 1",
        )
        .bind(&id)
        .bind(&user.0)
        .bind(now)
        .bind(&id)
        .fetch_optional(&state.db)
        .await
        .map_err(map_account_write_error)?;
        if inserted.is_some()
            && crate::routes::like_notifications::notify_like(&state.db, &id, &user.0, now).await?
        {
            state.push.wake();
        }
    } else {
        sqlx::query("DELETE FROM likes WHERE spot_id = $1 AND user_id = $2")
            .bind(&id)
            .bind(&user.0)
            .execute(&state.db)
            .await
            .map_err(map_account_write_error)?;
        crate::routes::like_notifications::clear_unread_like_notification(&state.db, &id, &user.0)
            .await?;
    }

    forget_spot_card(&state, &id).await;
    clear_user_response_cache(&state, &user.0).await;

    let count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM likes
         WHERE spot_id = $1 AND user_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)",
    )
    .bind(&id)
    .fetch_one(&state.db)
    .await
    .map_err(ApiError::internal)?;
    Ok(Json(
        serde_json::json!({ "liked": liked, "likesCount": count }),
    ))
}

pub(crate) async fn toggle_save(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(id): Path<String>,
) -> Result<Json<Value>, ApiError> {
    require_account_unrestricted(&state.db, &user.0).await?;
    require_current_legal_acceptance(&state.db, &user.0).await?;
    ensure_spot_visible_to_user(&state.db, &id, &user.0).await?;

    let saved = {
        let has: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM spot_saves WHERE spot_id = $1 AND user_id = $2",
        )
        .bind(&id)
        .bind(&user.0)
        .fetch_one(&state.db)
        .await
        .map_err(ApiError::internal)?;
        has == 0
    };

    if saved {
        sqlx::query(
            "INSERT INTO spot_saves (spot_id, user_id, created_at)
             SELECT $1, $2, $3 WHERE EXISTS (SELECT 1 FROM spots WHERE id = $4)
             ON CONFLICT DO NOTHING",
        )
        .bind(&id)
        .bind(&user.0)
        .bind(Utc::now())
        .bind(&id)
        .execute(&state.db)
        .await
        .map_err(map_account_write_error)?;
    } else {
        sqlx::query("DELETE FROM spot_saves WHERE spot_id = $1 AND user_id = $2")
            .bind(&id)
            .bind(&user.0)
            .execute(&state.db)
            .await
            .map_err(map_account_write_error)?;
    }

    forget_spot_card(&state, &id).await;
    clear_user_response_cache(&state, &user.0).await;

    let count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM spot_saves
         WHERE spot_id = $1 AND user_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)",
    )
    .bind(&id)
    .fetch_one(&state.db)
    .await
    .map_err(ApiError::internal)?;
    Ok(Json(
        serde_json::json!({ "saved": saved, "savesCount": count }),
    ))
}
