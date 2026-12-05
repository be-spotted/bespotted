use crate::*;

const DEFAULT_FOLLOWED_LIMIT: i64 = 5;
const MAX_FOLLOWED_LIMIT: i64 = 50;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct FollowedPeopleQuery {
    pub(crate) limit: Option<i64>,
}

#[derive(Debug, FromRow, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct FollowedPerson {
    pub(crate) id: String,
    pub(crate) handle: String,
    pub(crate) display_name: String,
    pub(crate) avatar_url: Option<String>,
    pub(crate) unseen: bool,
    #[sqlx(skip)]
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) avatar_small_url: Option<String>,
}

fn followed_cache_prefix(viewer_id: &str) -> String {
    format!("followed:v1:{viewer_id}:")
}

// People the viewer follows, newest visible post first. Anonymous posts never
// count: the order or the mark would name their author.
pub(crate) async fn list_followed_people(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Query(query): Query<FollowedPeopleQuery>,
) -> Result<Json<Vec<FollowedPerson>>, ApiError> {
    let limit = query
        .limit
        .unwrap_or(DEFAULT_FOLLOWED_LIMIT)
        .clamp(1, MAX_FOLLOWED_LIMIT);
    let cache_key = format!("{}{limit}", followed_cache_prefix(&user.0));
    let operator = sees_shadowed_content(&state, &user.0);
    let db = state.db.clone();
    let viewer_id = user.0.clone();
    let mut people = cached_json_payload(
        &state,
        cache_key,
        LIST_RESPONSE_CACHE_TTL,
        move || async move {
            let mut qb = QueryBuilder::<Postgres>::new(
                "SELECT
                    f.following_id AS id,
                    COALESCE(up.handle, 'u_' || substr(md5(f.following_id), 1, 18)) AS handle,
                    COALESCE(up.display_name, latest.author_name, 'Użytkownik ' || substr(f.following_id, 1, 6)) AS display_name,
                    up.avatar_url,
                    (latest.created_at IS NOT NULL
                        AND latest.created_at > COALESCE(f.seen_at, f.created_at)) AS unseen,
                    latest.created_at AS latest_post_at
                 FROM follows f
                 LEFT JOIN user_profiles up ON up.user_id = f.following_id
                 LEFT JOIN LATERAL (
                    SELECT s.created_at, s.author_name
                    FROM spots s
                    WHERE s.author_id = f.following_id
                      AND NOT s.is_anonymous",
            );
            push_profile_visible_spot_filter(&mut qb, &viewer_id, Utc::now(), false, operator);
            qb.push(
                " ORDER BY s.created_at DESC LIMIT 1
                 ) latest ON TRUE
                 WHERE f.follower_id = ",
            );
            qb.push_bind(&viewer_id);
            qb.push(
                " AND f.follower_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
                  AND f.following_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
                  AND NOT EXISTS (
                      SELECT 1 FROM blocks b
                      WHERE (b.blocker_id = f.follower_id AND b.blocked_id = f.following_id)
                         OR (b.blocker_id = f.following_id AND b.blocked_id = f.follower_id)
                  )
                 ORDER BY latest_post_at DESC NULLS LAST, display_name, id
                 LIMIT ",
            );
            qb.push_bind(limit);
            qb.build_query_as::<FollowedPerson>()
                .fetch_all(&db)
                .await
                .map_err(ApiError::internal)
        },
    )
    .await?;
    sign_followed_people(&state, &mut people);
    Ok(Json(people))
}

// Opening a followed profile counts as seeing its posts. Best effort: a failed
// mark must not fail the profile itself.
pub(crate) async fn mark_followed_profile_seen(
    state: &AppState,
    viewer_id: &str,
    profile_id: &str,
) {
    let marked =
        sqlx::query("UPDATE follows SET seen_at = $3 WHERE follower_id = $1 AND following_id = $2")
            .bind(viewer_id)
            .bind(profile_id)
            .bind(Utc::now())
            .execute(&state.db)
            .await;
    match marked {
        Ok(result) if result.rows_affected() > 0 => {
            clear_response_cache_prefix(state, &followed_cache_prefix(viewer_id)).await;
        }
        Ok(_) => {}
        Err(error) => tracing::warn!(%error, "Could not mark a followed profile as seen"),
    }
}
