use crate::*;

pub(crate) fn profile_media_context(user_id: &str) -> ModerationAuditContext<'_> {
    ModerationAuditContext {
        actor_user_id: user_id,
        subject_type: "profile",
        subject_id: Some(user_id),
    }
}

pub(crate) async fn get_user_profile(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(id): Path<String>,
) -> Result<Json<UserProfile>, ApiError> {
    let profile = get_profile_view(&state, &user.0, &id).await?;
    if profile.is_following {
        mark_followed_profile_seen(&state, &user.0, &id).await;
    }
    Ok(Json(profile))
}

pub(crate) async fn get_current_user_profile(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
) -> Result<Json<UserProfile>, ApiError> {
    get_profile_view(&state, &user.0, &user.0).await.map(Json)
}

pub(crate) async fn list_user_spots(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(id): Path<String>,
    Query(query): Query<SpotQuery>,
) -> Result<Json<Vec<Spot>>, ApiError> {
    ensure_profile_visible_to_user(&state.db, &id, &user.0).await?;
    let cache_key = format!("user_spots:v2:{}:{id}:{query:?}", user.0);
    let limit = query
        .limit
        .unwrap_or(DEFAULT_SPOT_LIMIT)
        .clamp(1, MAX_SPOT_LIMIT);
    let cursor_before = parse_spot_cursor_before(query.cursor_before.as_deref())?;
    let now = Utc::now();
    let operator = sees_shadowed_content(&state, &user.0);

    let mut qb = QueryBuilder::<Postgres>::new(
        "SELECT
            s.id,
            s.latitude,
            s.longitude,
            s.caption,
            s.topics,
            s.is_meetup,
            s.meetup_at,
            s.meetup_starts_at,
            s.image_url,
            s.media_kind,
            s.media_url,
            s.media_mime,
            s.image_width,
            s.image_height,
            s.extra_pictures,
            s.is_anonymous,
            CASE WHEN s.is_anonymous THEN '' ELSE s.author_id END AS author_id,
            CASE WHEN s.is_anonymous THEN 'anonimowy' ELSE COALESCE(up.handle, 'u_' || substr(md5(s.author_id), 1, 18)) END AS author_handle,
            CASE WHEN s.is_anonymous THEN 'Anonimowy wpis' ELSE COALESCE(up.display_name, s.author_name) END AS author_name,
            CASE WHEN s.is_anonymous THEN NULL ELSE COALESCE(up.avatar_url, s.author_avatar) END AS author_avatar,
            s.created_at,
            s.expires_at,
            s.visibility,
            (s.author_id = ",
    );
    qb.push_bind(&user.0);
    qb.push(
        ") AS mine,
            (SELECT COUNT(*) FROM likes l WHERE l.spot_id = s.id
               AND l.user_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)) AS likes_count,
            (SELECT COUNT(*) FROM spot_saves sv WHERE sv.spot_id = s.id
               AND sv.user_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)) AS saves_count,
            (SELECT COUNT(*) FROM replies r WHERE r.spot_id = s.id
               AND r.moderation_hidden_at IS NULL
               AND r.author_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
               AND r.author_id NOT IN (
                   SELECT user_id FROM bespotted_shadowed_accounts WHERE user_id <> ",
    );
    qb.push_bind(&user.0);
    qb.push(" AND NOT ");
    qb.push_bind(operator);
    qb.push(")) AS replies_count, (");
    qb.push_bind(operator);
    qb.push(
        " AND s.author_id IN (SELECT user_id FROM bespotted_shadowed_accounts)) AS author_shadowed,
            (ul.spot_id IS NOT NULL) AS liked,
            (us.spot_id IS NOT NULL) AS saved,
            bespotted_mentions_json(s.id, ",
    );
    qb.push_bind(&user.0);
    qb.push(
        ") AS mentions
         FROM spots s
         LEFT JOIN user_profiles up ON up.user_id = s.author_id
         LEFT JOIN likes ul ON ul.spot_id = s.id
           AND ul.user_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts) AND ul.user_id = ",
    );
    qb.push_bind(&user.0);
    qb.push(" LEFT JOIN spot_saves us ON us.spot_id = s.id AND us.user_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts) AND us.user_id = ");
    qb.push_bind(&user.0);
    qb.push(" WHERE s.author_id = ");
    qb.push_bind(&id);
    qb.push(" AND s.author_id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = ");
    qb.push_bind(&user.0);
    qb.push(") AND s.author_id NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = ");
    qb.push_bind(&user.0);
    qb.push(")");
    let own_profile = id == user.0;
    push_profile_visible_spot_filter(&mut qb, &user.0, now, own_profile, operator);
    // Anonymous posts never appear on the author's public profile: the list
    // itself would name the author.
    if !own_profile {
        qb.push(" AND NOT s.is_anonymous");
    }
    if let Some(cursor_before) = cursor_before {
        qb.push(" AND (s.created_at < ");
        qb.push_bind(cursor_before);
        if let Some(cursor_id) = query.cursor_id.as_deref().filter(|value| !value.is_empty()) {
            qb.push(" OR (s.created_at = ");
            qb.push_bind(cursor_before);
            qb.push(" AND s.id > ");
            qb.push_bind(cursor_id.to_owned());
            qb.push(")");
        }
        qb.push(")");
    }
    qb.push(" ORDER BY s.created_at DESC, s.id ASC LIMIT ");
    qb.push_bind(limit);

    let db = state.db.clone();
    let mut rows = cached_json_payload(
        &state,
        cache_key,
        LIST_RESPONSE_CACHE_TTL,
        move || async move {
            qb.build_query_as::<Spot>()
                .fetch_all(&db)
                .await
                .map_err(ApiError::internal)
        },
    )
    .await?;
    if own_profile {
        sign_owned_profile_spot_collection(&state, &mut rows);
    } else {
        sign_spot_collection(&state, &mut rows);
    }

    Ok(Json(rows))
}

pub(crate) async fn list_user_followers(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(id): Path<String>,
    Query(query): Query<UserListQuery>,
) -> Result<Json<Vec<UserSummary>>, ApiError> {
    ensure_profile_visible_to_user(&state.db, &id, &user.0).await?;
    list_user_relation(&state, &user.0, &id, UserRelationKind::Followers, query)
        .await
        .map(Json)
}

pub(crate) async fn list_user_following(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(id): Path<String>,
    Query(query): Query<UserListQuery>,
) -> Result<Json<Vec<UserSummary>>, ApiError> {
    ensure_profile_visible_to_user(&state.db, &id, &user.0).await?;
    list_user_relation(&state, &user.0, &id, UserRelationKind::Following, query)
        .await
        .map(Json)
}

pub(crate) async fn list_user_friends(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(id): Path<String>,
    Query(query): Query<UserListQuery>,
) -> Result<Json<Vec<UserSummary>>, ApiError> {
    ensure_profile_visible_to_user(&state.db, &id, &user.0).await?;
    list_user_relation(&state, &user.0, &id, UserRelationKind::Friends, query)
        .await
        .map(Json)
}

/// Only the account itself sees who waits for a follow back.
pub(crate) async fn list_follow_back(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Query(query): Query<UserListQuery>,
) -> Result<Json<Vec<UserSummary>>, ApiError> {
    list_user_relation(
        &state,
        &user.0,
        &user.0,
        UserRelationKind::FollowBack,
        query,
    )
    .await
    .map(Json)
}

pub(crate) async fn update_current_user_avatar(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    mut multipart: Multipart,
) -> Result<Json<UserProfile>, ApiError> {
    require_account_unrestricted(&state.db, &user.0).await?;
    require_current_legal_acceptance(&state.db, &user.0).await?;
    enforce_action_rate_limit(
        &state.db,
        &user.0,
        AVATAR_UPLOAD_ACTION,
        10,
        ChronoDuration::hours(1),
    )
    .await?;
    let (content_type, bytes) = read_image_field(&mut multipart, &["avatar", "image"])
        .await?
        .ok_or_else(|| ApiError::BadRequest("Brakuje zdjęcia profilowego.".into()))?;
    let avatar_upload =
        process_image_upload(&state.media_processing_semaphore, content_type, bytes).await?;
    let cached = get_cached_profile(&state.db, &user.0).await?.unwrap_or((
        format!("Użytkownik {}", user.0.chars().take(6).collect::<String>()),
        Some(DEFAULT_USER_BIO.to_string()),
        None,
    ));
    let bio = cached.1.unwrap_or_else(|| DEFAULT_USER_BIO.to_string());
    let previous_avatar_url = cached.2;
    MediaGuard::new(&state, profile_media_context(&user.0))
        .check_image(&avatar_upload)
        .await?;
    let avatar_url = store_image_upload(avatar_upload, Some("avatars")).await?;

    let update_result: Result<(), ApiError> = async {
        let mut transaction = state.db.begin().await.map_err(ApiError::internal)?;
        sqlx::query(
            "INSERT INTO user_profiles (user_id, display_name, bio, avatar_url, updated_at)
             VALUES ($1, $2, $3, $4, NOW())
             ON CONFLICT (user_id) DO UPDATE SET
                 avatar_url = excluded.avatar_url,
                 updated_at = NOW()",
        )
        .bind(&user.0)
        .bind(&cached.0)
        .bind(&bio)
        .bind(&avatar_url)
        .execute(&mut *transaction)
        .await
        .map_err(map_account_write_error)?;
        sqlx::query("UPDATE spots SET author_avatar = $1 WHERE author_id = $2")
            .bind(&avatar_url)
            .bind(&user.0)
            .execute(&mut *transaction)
            .await
            .map_err(map_account_write_error)?;
        transaction.commit().await.map_err(ApiError::internal)?;
        Ok(())
    }
    .await;
    if let Err(error) = update_result {
        remove_uploaded_file(Some(&avatar_url)).await;
        return Err(error);
    }
    if previous_avatar_url.as_deref() != Some(avatar_url.as_str()) {
        remove_uploaded_file(previous_avatar_url.as_deref()).await;
    }
    clear_response_cache(&state).await;
    forget_spot_cards_by_author(&state, &user.0).await;

    get_profile_view(&state, &user.0, &user.0).await.map(Json)
}

pub(crate) async fn update_current_user_cover(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    mut multipart: Multipart,
) -> Result<Json<UserProfile>, ApiError> {
    require_account_unrestricted(&state.db, &user.0).await?;
    require_current_legal_acceptance(&state.db, &user.0).await?;
    enforce_action_rate_limit(
        &state.db,
        &user.0,
        AVATAR_UPLOAD_ACTION,
        10,
        ChronoDuration::hours(1),
    )
    .await?;

    let (content_type, bytes) = read_image_field(&mut multipart, &["cover", "image"])
        .await?
        .ok_or_else(|| ApiError::BadRequest("Brakuje tła profilu.".into()))?;
    let cover_upload =
        process_image_upload(&state.media_processing_semaphore, content_type, bytes).await?;
    let (display_name, bio, avatar_url) =
        get_cached_profile(&state.db, &user.0).await?.unwrap_or((
            format!("Użytkownik {}", user.0.chars().take(6).collect::<String>()),
            Some(DEFAULT_USER_BIO.to_string()),
            None,
        ));
    let previous_cover_url: Option<String> =
        sqlx::query_scalar("SELECT cover_url FROM user_profiles WHERE user_id = $1")
            .bind(&user.0)
            .fetch_optional(&state.db)
            .await
            .map_err(ApiError::internal)?
            .flatten();
    MediaGuard::new(&state, profile_media_context(&user.0))
        .check_image(&cover_upload)
        .await?;
    let cover_url = store_image_upload(cover_upload, Some("covers")).await?;

    let update_result = sqlx::query(
        "INSERT INTO user_profiles
            (user_id, display_name, bio, avatar_url, cover_url, updated_at)
         VALUES ($1, $2, $3, $4, $5, NOW())
         ON CONFLICT (user_id) DO UPDATE SET
             cover_url = excluded.cover_url,
             updated_at = NOW()",
    )
    .bind(&user.0)
    .bind(display_name)
    .bind(bio.unwrap_or_else(|| DEFAULT_USER_BIO.to_string()))
    .bind(avatar_url)
    .bind(&cover_url)
    .execute(&state.db)
    .await
    .map_err(map_account_write_error);

    if let Err(error) = update_result {
        remove_uploaded_file(Some(&cover_url)).await;
        return Err(error);
    }
    if previous_cover_url.as_deref() != Some(cover_url.as_str()) {
        remove_uploaded_file(previous_cover_url.as_deref()).await;
    }
    clear_response_cache(&state).await;
    forget_spot_cards_by_author(&state, &user.0).await;

    get_profile_view(&state, &user.0, &user.0).await.map(Json)
}

pub(crate) async fn get_profile_view(
    state: &AppState,
    viewer_id: &str,
    profile_id: &str,
) -> Result<UserProfile, ApiError> {
    ensure_profile_visible_to_user(&state.db, profile_id, viewer_id).await?;
    let profile = get_cached_profile(&state.db, profile_id).await?;
    let display_name = profile
        .as_ref()
        .map(|(display_name, _, _)| display_name.clone())
        .unwrap_or_else(|| {
            format!(
                "Użytkownik {}",
                profile_id.chars().take(6).collect::<String>()
            )
        });
    let bio = profile
        .as_ref()
        .and_then(|(_, bio, _)| bio.clone())
        .unwrap_or_else(|| DEFAULT_USER_BIO.to_string());
    let avatar_url = profile.and_then(|(_, _, avatar_url)| avatar_url);
    let (handle, cover_url, status) = get_profile_identity_details(&state.db, profile_id).await?;

    let spots_count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*)
         FROM spots s
         WHERE s.author_id = $1
           AND s.moderation_hidden_at IS NULL
           AND s.author_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
           AND s.author_id NOT IN (
                SELECT user_id FROM bespotted_shadowed_accounts WHERE user_id <> $3 AND NOT $5
           )
           AND (s.expires_at > $2 OR s.author_id = $3)
           AND (NOT s.is_anonymous OR s.author_id = $3)
           AND (
                s.visibility = 'public'
                OR s.author_id = $3
                OR (
                    s.visibility = 'followers'
                    AND EXISTS (
                        SELECT 1 FROM follows vf
                        WHERE vf.follower_id = $4 AND vf.following_id = s.author_id
                          AND vf.follower_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
                          AND vf.following_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
                    )
                )
           )",
    )
    .bind(profile_id)
    .bind(Utc::now())
    .bind(viewer_id)
    .bind(viewer_id)
    .bind(sees_shadowed_content(state, viewer_id))
    .fetch_one(&state.db)
    .await
    .map_err(ApiError::internal)?;
    let followers_count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM follows WHERE following_id = $1
             AND follower_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
             AND following_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)",
    )
    .bind(profile_id)
    .fetch_one(&state.db)
    .await
    .map_err(ApiError::internal)?;
    let following_count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM follows WHERE follower_id = $1
             AND follower_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
             AND following_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)",
    )
    .bind(profile_id)
    .fetch_one(&state.db)
    .await
    .map_err(ApiError::internal)?;

    let is_following: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM follows
         WHERE follower_id = $1 AND following_id = $2
           AND follower_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
           AND following_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts))",
    )
    .bind(viewer_id)
    .bind(profile_id)
    .fetch_one(&state.db)
    .await
    .map_err(ApiError::internal)?;

    let follows_you: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM follows
         WHERE follower_id = $1 AND following_id = $2
           AND follower_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
           AND following_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts))",
    )
    .bind(profile_id)
    .bind(viewer_id)
    .fetch_one(&state.db)
    .await
    .map_err(ApiError::internal)?;

    let is_blocked: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM blocks WHERE blocker_id = $1 AND blocked_id = $2)",
    )
    .bind(viewer_id)
    .bind(profile_id)
    .fetch_one(&state.db)
    .await
    .map_err(ApiError::internal)?;

    let friends_list_visible = people_list_access(&state.db, viewer_id, profile_id).await?;
    let friends_list_public = public_friends_list(&state.db, profile_id).await?;
    // A count would tell the size of a list the viewer may not see.
    let (followers_count, following_count) = if friends_list_visible == PeopleListAccess::All {
        (followers_count, following_count)
    } else {
        (0, 0)
    };
    let mut profile = UserProfile {
        id: profile_id.to_owned(),
        handle,
        display_name,
        status,
        bio,
        avatar_url,
        cover_url,
        mine: profile_id == viewer_id,
        spots_count,
        followers_count,
        following_count,
        is_following,
        follows_you,
        is_blocked,
        friends_list_visible,
        friends_list_public,
        images: Default::default(),
    };
    sign_profile_media(state, &mut profile);
    Ok(profile)
}
