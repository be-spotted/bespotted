use crate::*;

pub(crate) fn friends_privacy_router() -> Router<AppState> {
    Router::new().route(
        "/api/users/me/privacy",
        get(get_privacy_settings).put(update_privacy_settings),
    )
}

/// What a viewer sees of a profile's friends, following and followers lists.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum PeopleListAccess {
    All,
    /// Only people who are friends of the viewer too.
    Mutual,
    None,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PrivacySettings {
    pub(crate) public_friends_list: bool,
}

pub(crate) async fn people_list_access(
    db: &PgPool,
    viewer_id: &str,
    profile_id: &str,
) -> Result<PeopleListAccess, ApiError> {
    let access: String = sqlx::query_scalar("SELECT bespotted_people_list_access($1, $2)")
        .bind(viewer_id)
        .bind(profile_id)
        .fetch_one(db)
        .await
        .map_err(ApiError::internal)?;
    Ok(match access.as_str() {
        "all" => PeopleListAccess::All,
        "mutual" => PeopleListAccess::Mutual,
        _ => PeopleListAccess::None,
    })
}

/// Keeps only the listed people `viewer_id` may see in `profile_id`'s lists.
pub(crate) fn push_people_list_access_filter(
    qb: &mut QueryBuilder<'_, Postgres>,
    viewer_id: &str,
    profile_id: &str,
    listed_column: &str,
) {
    // Scalar subqueries, so the access is computed once per query, not per row.
    qb.push(" AND ((SELECT bespotted_people_list_access(");
    qb.push_bind(viewer_id.to_owned());
    qb.push(", ");
    qb.push_bind(profile_id.to_owned());
    qb.push(")) = 'all' OR ((SELECT bespotted_people_list_access(");
    qb.push_bind(viewer_id.to_owned());
    qb.push(", ");
    qb.push_bind(profile_id.to_owned());
    qb.push(")) = 'mutual' AND (");
    qb.push(listed_column);
    qb.push(" = ");
    qb.push_bind(viewer_id.to_owned());
    qb.push(" OR bespotted_are_friends(");
    qb.push_bind(viewer_id.to_owned());
    qb.push(", ");
    qb.push(listed_column);
    qb.push("))))");
}

pub(crate) async fn public_friends_list(db: &PgPool, user_id: &str) -> Result<bool, ApiError> {
    let public: Option<bool> =
        sqlx::query_scalar("SELECT public_friends_list FROM user_profiles WHERE user_id = $1")
            .bind(user_id)
            .fetch_optional(db)
            .await
            .map_err(ApiError::internal)?;
    Ok(public.unwrap_or(true))
}

pub(crate) async fn get_privacy_settings(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
) -> Result<Json<PrivacySettings>, ApiError> {
    Ok(Json(PrivacySettings {
        public_friends_list: public_friends_list(&state.db, &user.0).await?,
    }))
}

pub(crate) async fn update_privacy_settings(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Json(settings): Json<PrivacySettings>,
) -> Result<Json<PrivacySettings>, ApiError> {
    require_account_unrestricted(&state.db, &user.0).await?;
    let updated =
        sqlx::query("UPDATE user_profiles SET public_friends_list = $2 WHERE user_id = $1")
            .bind(&user.0)
            .bind(settings.public_friends_list)
            .execute(&state.db)
            .await
            .map_err(map_account_write_error)?
            .rows_affected();
    if updated == 0 {
        return Err(ApiError::NotFound("Najpierw uzupełnij profil.".into()));
    }
    Ok(Json(settings))
}
