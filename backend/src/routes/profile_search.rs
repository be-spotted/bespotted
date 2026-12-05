use crate::*;

const DEFAULT_PROFILE_SEARCH_LIMIT: i64 = 6;
const MAX_PROFILE_SEARCH_LIMIT: i64 = 10;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ProfileSearchQuery {
    pub(crate) q: String,
    pub(crate) limit: Option<i64>,
}

#[derive(Debug, FromRow, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ProfileSearchResult {
    pub(crate) id: String,
    pub(crate) handle: String,
    pub(crate) display_name: String,
    pub(crate) avatar_url: Option<String>,
    pub(crate) mine: bool,
    #[sqlx(skip)]
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) avatar_small_url: Option<String>,
}

pub(crate) async fn search_user_profiles(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Query(query): Query<ProfileSearchQuery>,
) -> Result<Json<Vec<ProfileSearchResult>>, ApiError> {
    let operator = sees_shadowed_content(&state, &user.0);
    search_profiles(state, Some(user.0), query, operator).await
}

// Profiles are public to guests (the /api/public/users routes), so a guest may
// find them too. A guest is a signed-in stranger with no follows and no
// blocks: the same matching and order, never a banned, shadowbanned or
// deleting account. The public router rate limits it per address.
pub(crate) async fn search_public_user_profiles(
    State(state): State<AppState>,
    Query(query): Query<ProfileSearchQuery>,
) -> Result<Json<Vec<ProfileSearchResult>>, ApiError> {
    search_profiles(state, None, query, false).await
}

async fn search_profiles(
    state: AppState,
    viewer: Option<String>,
    query: ProfileSearchQuery,
    operator: bool,
) -> Result<Json<Vec<ProfileSearchResult>>, ApiError> {
    let phrase = query.q.trim().trim_start_matches('@').to_lowercase();
    if phrase.is_empty() || phrase.chars().count() > 64 || phrase.chars().any(char::is_control) {
        return Err(ApiError::BadRequest(
            "Wyszukiwana nazwa lub tag musi mieć 1-64 znaki.".into(),
        ));
    }
    let limit = query
        .limit
        .unwrap_or(DEFAULT_PROFILE_SEARCH_LIMIT)
        .clamp(1, MAX_PROFILE_SEARCH_LIMIT);
    let cache_key = match &viewer {
        Some(viewer) => format!("profile_search:v2:{viewer}:{phrase}:{limit}"),
        None => format!("profile_search:public:v1:{phrase}:{limit}"),
    };
    let db = state.db.clone();
    let mut results = cached_json_payload(
        &state,
        cache_key,
        LIST_RESPONSE_CACHE_TTL,
        move || async move {
            // $1 is NULL for a guest: IS DISTINCT FROM keeps every shadowed
            // account out, and no follow or block row matches it.
            sqlx::query_as::<_, ProfileSearchResult>(
                "WITH phrase AS (SELECT bespotted_fold($2) AS folded)
                 SELECT
                    up.user_id AS id,
                    COALESCE(up.handle, 'u_' || substr(md5(up.user_id), 1, 18)) AS handle,
                    up.display_name,
                    up.avatar_url,
                    (up.user_id IS NOT DISTINCT FROM $1::text) AS mine
                 FROM user_profiles up
                 CROSS JOIN phrase p
                 WHERE up.user_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
                   AND up.user_id NOT IN (
                       SELECT user_id FROM bespotted_shadowed_accounts
                       WHERE user_id IS DISTINCT FROM $1::text AND NOT $4
                   )
                   AND NOT EXISTS (
                       SELECT 1 FROM blocks b
                       WHERE (b.blocker_id = $1::text AND b.blocked_id = up.user_id)
                          OR (b.blocker_id = up.user_id AND b.blocked_id = $1::text)
                   )
                   AND (
                       strpos(lower(COALESCE(up.handle, '')), p.folded) > 0
                       OR strpos(bespotted_fold(up.display_name), p.folded) > 0
                   )
                 ORDER BY
                    EXISTS (
                        SELECT 1 FROM follows f
                        WHERE f.follower_id = $1::text AND f.following_id = up.user_id
                    ) DESC,
                    CASE
                        WHEN lower(COALESCE(up.handle, '')) = p.folded THEN 0
                        WHEN strpos(lower(COALESCE(up.handle, '')), p.folded) = 1 THEN 1
                        WHEN strpos(bespotted_fold(up.display_name), p.folded) = 1 THEN 2
                        ELSE 3
                    END,
                    lower(up.display_name),
                    up.user_id
                 LIMIT $3",
            )
            .bind(viewer)
            .bind(&phrase)
            .bind(limit)
            .bind(operator)
            .fetch_all(&db)
            .await
            .map_err(ApiError::internal)
        },
    )
    .await?;
    sign_profile_search_collection(&state, &mut results);
    Ok(Json(results))
}
