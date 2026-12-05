use crate::*;

pub(crate) enum UserRelationKind {
    Followers,
    Following,
    /// Both follow each other.
    Friends,
    /// Follow the profile, which does not follow them back.
    FollowBack,
}

pub(crate) async fn list_user_relation(
    state: &AppState,
    viewer_id: &str,
    profile_id: &str,
    kind: UserRelationKind,
    query: UserListQuery,
) -> Result<Vec<UserSummary>, ApiError> {
    let limit = query.limit.unwrap_or(50).clamp(1, 100);
    let now = Utc::now();
    let (id_column, where_column) = match kind {
        UserRelationKind::Followers | UserRelationKind::FollowBack => {
            ("f.follower_id", "f.following_id")
        }
        UserRelationKind::Following | UserRelationKind::Friends => {
            ("f.following_id", "f.follower_id")
        }
    };
    let follow_back_filter = match kind {
        UserRelationKind::Friends => " AND EXISTS",
        UserRelationKind::FollowBack => " AND NOT EXISTS",
        UserRelationKind::Followers | UserRelationKind::Following => "",
    };

    let mut qb = QueryBuilder::<Postgres>::new("WITH relation_users AS (SELECT ");
    qb.push(id_column);
    qb.push(" AS id, f.created_at FROM follows f WHERE ");
    qb.push(where_column);
    qb.push(" = ");
    qb.push_bind(profile_id);
    qb.push(
        " AND f.follower_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
          AND f.following_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)",
    );
    if !follow_back_filter.is_empty() {
        qb.push(follow_back_filter);
        qb.push(
            " (SELECT 1 FROM follows back
               WHERE back.follower_id = f.following_id AND back.following_id = f.follower_id)",
        );
    }
    push_people_list_access_filter(&mut qb, viewer_id, profile_id, id_column);
    if let Some(cursor_after) = query.cursor_after {
        qb.push(" AND ");
        qb.push(id_column);
        qb.push(" > ");
        qb.push_bind(cursor_after);
    }
    qb.push(
        "), page_users AS (
            SELECT ru.id FROM relation_users ru
            WHERE ru.id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
              AND ru.id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = ",
    );
    qb.push_bind(viewer_id);
    qb.push(") AND ru.id NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = ");
    qb.push_bind(viewer_id);
    qb.push(") ORDER BY ru.id ASC LIMIT ");
    qb.push_bind(limit);
    qb.push(
        ")
        SELECT
            ru.id,
            COALESCE(up.handle, 'u_' || substr(md5(ru.id), 1, 18)) AS handle,
            COALESCE(up.display_name, latest_spot.author_name, 'Użytkownik ' || substr(ru.id, 1, 6)) AS display_name,
            COALESCE(up.status, '') AS status,
            COALESCE(up.bio, ",
    );
    qb.push_bind(DEFAULT_USER_BIO);
    qb.push(
        ") AS bio,
            up.avatar_url,
            spots.spots_count,
            CASE WHEN people_access.level = 'all' THEN followers.followers_count ELSE 0 END
                AS followers_count,
            CASE WHEN people_access.level = 'all' THEN following.following_count ELSE 0 END
                AS following_count,
            (viewer_follow.following_id IS NOT NULL) AS is_following,
            (follows_viewer.follower_id IS NOT NULL) AS follows_you,
            (viewer_block.blocked_id IS NOT NULL) AS is_blocked,
            (ru.id = ",
    );
    qb.push_bind(viewer_id);
    qb.push(
        ") AS mine
        FROM page_users ru
        LEFT JOIN user_profiles up ON up.user_id = ru.id
        CROSS JOIN LATERAL (SELECT bespotted_people_list_access(",
    );
    qb.push_bind(viewer_id);
    qb.push(
        ", ru.id) AS level) people_access
        LEFT JOIN LATERAL (
            SELECT COUNT(*) AS spots_count
            FROM spots
            WHERE spots.author_id = ru.id
              AND moderation_hidden_at IS NULL
              AND author_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)",
    );
    push_shadow_filter(&mut qb, "author_id", viewer_id);
    qb.push(" AND expires_at > ");
    qb.push_bind(now);
    qb.push(" AND (visibility = 'public' OR author_id = ");
    qb.push_bind(viewer_id);
    qb.push(" OR (visibility = 'followers' AND EXISTS (SELECT 1 FROM follows visible_follow WHERE visible_follow.follower_id = ");
    qb.push_bind(viewer_id);
    qb.push(
        " AND visible_follow.following_id = spots.author_id
          AND visible_follow.follower_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
          AND visible_follow.following_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts))))
              AND (NOT is_anonymous OR author_id = ",
    );
    qb.push_bind(viewer_id);
    qb.push(
        ")
        ) spots ON TRUE
        LEFT JOIN LATERAL (
            SELECT COUNT(*) AS followers_count
            FROM follows
            WHERE following_id = ru.id
              AND follower_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
              AND following_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
        ) followers ON TRUE
        LEFT JOIN LATERAL (
            SELECT COUNT(*) AS following_count
            FROM follows
            WHERE follower_id = ru.id
              AND follower_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
              AND following_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
        ) following ON TRUE
        LEFT JOIN LATERAL (
            SELECT MAX(author_name) AS author_name
            FROM spots
            WHERE spots.author_id = ru.id
              AND moderation_hidden_at IS NULL
              AND author_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)",
    );
    push_shadow_filter(&mut qb, "author_id", viewer_id);
    qb.push(" AND expires_at > ");
    qb.push_bind(now);
    qb.push(" AND (visibility = 'public' OR author_id = ");
    qb.push_bind(viewer_id);
    qb.push(" OR (visibility = 'followers' AND EXISTS (SELECT 1 FROM follows fallback_follow WHERE fallback_follow.follower_id = ");
    qb.push_bind(viewer_id);
    qb.push(
        " AND fallback_follow.following_id = spots.author_id
          AND fallback_follow.follower_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
          AND fallback_follow.following_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts))))
              AND (NOT is_anonymous OR author_id = ",
    );
    qb.push_bind(viewer_id);
    qb.push(
        ")
        ) latest_spot ON TRUE
        LEFT JOIN follows viewer_follow
          ON viewer_follow.follower_id = ",
    );
    qb.push_bind(viewer_id);
    qb.push(" AND viewer_follow.following_id = ru.id AND viewer_follow.follower_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts) AND viewer_follow.following_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)");
    qb.push(" LEFT JOIN follows follows_viewer ON follows_viewer.following_id = ");
    qb.push_bind(viewer_id);
    qb.push(" AND follows_viewer.follower_id = ru.id AND follows_viewer.follower_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts) AND follows_viewer.following_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)");
    qb.push(" LEFT JOIN blocks viewer_block ON viewer_block.blocker_id = ");
    qb.push_bind(viewer_id);
    qb.push(" AND viewer_block.blocked_id = ru.id ORDER BY ru.id ASC");

    let mut rows = qb
        .build_query_as::<UserSummary>()
        .fetch_all(&state.db)
        .await
        .map_err(ApiError::internal)?;
    for summary in &mut rows {
        sign_summary_media(state, summary);
    }

    Ok(rows)
}

// Only arms with an index on the user column, so an unknown id never scans a table.
// The likes, reply_likes and notification-actor arms were dropped: their users made
// an authenticated request, which always writes a user_account_states row.
pub(crate) async fn ensure_user_exists(db: &PgPool, user_id: &str) -> Result<(), ApiError> {
    let exists: bool = sqlx::query_scalar(
        "SELECT
            EXISTS(SELECT 1 FROM user_account_states WHERE user_id = $1)
            OR EXISTS(SELECT 1 FROM user_profiles WHERE user_id = $1)
            OR EXISTS(SELECT 1 FROM spots WHERE author_id = $1)
            OR EXISTS(SELECT 1 FROM replies WHERE author_id = $1)
            OR EXISTS(SELECT 1 FROM legal_acceptances WHERE user_id = $1)
            OR EXISTS(SELECT 1 FROM spot_saves WHERE user_id = $1)
            OR EXISTS(SELECT 1 FROM follows WHERE follower_id = $1)
            OR EXISTS(SELECT 1 FROM follows WHERE following_id = $1)
            OR EXISTS(SELECT 1 FROM blocks WHERE blocker_id = $1)
            OR EXISTS(SELECT 1 FROM blocks WHERE blocked_id = $1)
            OR EXISTS(SELECT 1 FROM reports WHERE reporter_user_id = $1)
            OR EXISTS(SELECT 1 FROM notifications WHERE user_id = $1)",
    )
    .bind(user_id)
    .fetch_one(db)
    .await
    .map_err(ApiError::internal)?;

    if exists {
        Ok(())
    } else {
        Err(ApiError::NotFound("Nie znaleziono użytkownika.".into()))
    }
}

pub(crate) async fn follow_user(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(id): Path<String>,
) -> Result<StatusCode, ApiError> {
    require_account_unrestricted(&state.db, &user.0).await?;
    require_current_legal_acceptance(&state.db, &user.0).await?;
    if id == user.0 {
        return Err(ApiError::BadRequest(
            "Nie możesz obserwować samego siebie.".into(),
        ));
    }
    enforce_action_rate_limit(
        &state.db,
        &user.0,
        FOLLOW_ACTION,
        RELATION_CHANGE_LIMIT,
        ChronoDuration::hours(1),
    )
    .await?;
    ensure_profile_visible_to_user(&state.db, &id, &user.0).await?;
    ensure_users_not_blocked(&state.db, &user.0, &id).await?;
    let inserted = sqlx::query(
        "INSERT INTO follows (follower_id, following_id, created_at)
         VALUES ($1, $2, $3) ON CONFLICT DO NOTHING",
    )
    .bind(&user.0)
    .bind(&id)
    .bind(Utc::now())
    .execute(&state.db)
    .await
    .map_err(map_account_write_error)?
    .rows_affected();
    if inserted > 0 {
        clear_user_response_cache(&state, &user.0).await;
        clear_user_response_cache(&state, &id).await;
    }
    Ok(StatusCode::OK)
}

pub(crate) async fn unfollow_user(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(id): Path<String>,
) -> Result<StatusCode, ApiError> {
    require_account_unrestricted(&state.db, &user.0).await?;
    enforce_action_rate_limit(
        &state.db,
        &user.0,
        UNFOLLOW_ACTION,
        RELATION_REMOVAL_LIMIT,
        ChronoDuration::hours(1),
    )
    .await?;
    let removed = sqlx::query("DELETE FROM follows WHERE follower_id = $1 AND following_id = $2")
        .bind(&user.0)
        .bind(&id)
        .execute(&state.db)
        .await
        .map_err(map_account_write_error)?
        .rows_affected();
    if removed > 0 {
        clear_user_response_cache(&state, &user.0).await;
        clear_user_response_cache(&state, &id).await;
    }
    Ok(StatusCode::OK)
}

pub(crate) async fn block_user(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(id): Path<String>,
) -> Result<StatusCode, ApiError> {
    require_account_unrestricted(&state.db, &user.0).await?;
    if id == user.0 {
        return Err(ApiError::BadRequest(
            "Nie możesz zablokować samego siebie.".into(),
        ));
    }
    enforce_action_rate_limit(
        &state.db,
        &user.0,
        BLOCK_ACTION,
        RELATION_CHANGE_LIMIT,
        ChronoDuration::hours(1),
    )
    .await?;
    // Being blocked hides the profile, but the blocked user may still block back.
    ensure_user_exists(&state.db, &id).await?;
    let restricted: bool = sqlx::query_scalar("SELECT bespotted_account_is_restricted($1)")
        .bind(&id)
        .fetch_one(&state.db)
        .await
        .map_err(ApiError::internal)?;
    if restricted {
        return Err(ApiError::NotFound("Nie znaleziono użytkownika.".into()));
    }

    let mut transaction = state.db.begin().await.map_err(ApiError::internal)?;
    let unfollowed = sqlx::query(
        "DELETE FROM follows
         WHERE (follower_id = $1 AND following_id = $2) OR (follower_id = $3 AND following_id = $4)",
    )
    .bind(&user.0)
    .bind(&id)
    .bind(&id)
    .bind(&user.0)
    .execute(&mut *transaction)
    .await
    .map_err(map_account_write_error)?
    .rows_affected();

    let blocked = sqlx::query(
        "INSERT INTO blocks (blocker_id, blocked_id, created_at)
         VALUES ($1, $2, $3) ON CONFLICT DO NOTHING",
    )
    .bind(&user.0)
    .bind(&id)
    .bind(Utc::now())
    .execute(&mut *transaction)
    .await
    .map_err(map_account_write_error)?
    .rows_affected();
    transaction
        .commit()
        .await
        .map_err(map_account_write_error)?;
    if unfollowed + blocked > 0 {
        clear_user_response_cache(&state, &user.0).await;
        clear_user_response_cache(&state, &id).await;
    }
    Ok(StatusCode::OK)
}

pub(crate) async fn unblock_user(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(id): Path<String>,
) -> Result<StatusCode, ApiError> {
    require_account_unrestricted(&state.db, &user.0).await?;
    enforce_action_rate_limit(
        &state.db,
        &user.0,
        UNBLOCK_ACTION,
        RELATION_REMOVAL_LIMIT,
        ChronoDuration::hours(1),
    )
    .await?;
    let removed = sqlx::query("DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2")
        .bind(&user.0)
        .bind(&id)
        .execute(&state.db)
        .await
        .map_err(map_account_write_error)?
        .rows_affected();
    if removed > 0 {
        clear_user_response_cache(&state, &user.0).await;
        clear_user_response_cache(&state, &id).await;
    }
    Ok(StatusCode::OK)
}
