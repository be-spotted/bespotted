use crate::*;

pub(crate) async fn get_legal_version() -> Json<Value> {
    Json(serde_json::json!({
        "legalVersion": CURRENT_LEGAL_VERSION,
        "privacyVersion": CURRENT_PRIVACY_VERSION,
        "minimumAge": CURRENT_MINIMUM_AGE,
        "updatedAt": LEGAL_UPDATED_AT
    }))
}

pub(crate) async fn accept_legal(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Json(input): Json<LegalAcceptanceInput>,
) -> Result<Json<Value>, ApiError> {
    require_account_unrestricted(&state.db, &user.0).await?;
    validate_requested_legal_terms(
        input.legal_version.as_deref(),
        input.privacy_version.as_deref(),
        input.minimum_age,
    )?;
    if !input.age_confirmed {
        return Err(ApiError::BadRequest(
            "Bespotted jest dostępne dla osób 16+.".into(),
        ));
    }
    let locale = normalize_legal_locale(input.locale)?;
    let now = Utc::now();
    let analytics_consent: Option<bool> = sqlx::query_scalar(
        "INSERT INTO legal_acceptances
            (user_id, accepted_at, legal_version, privacy_version, age_confirmed, minimum_age, locale, analytics_consent, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (user_id) DO UPDATE SET
            accepted_at = EXCLUDED.accepted_at,
            legal_version = EXCLUDED.legal_version,
            privacy_version = EXCLUDED.privacy_version,
            age_confirmed = EXCLUDED.age_confirmed,
            minimum_age = EXCLUDED.minimum_age,
            locale = EXCLUDED.locale,
            analytics_consent = COALESCE(EXCLUDED.analytics_consent, legal_acceptances.analytics_consent),
            updated_at = EXCLUDED.updated_at
         RETURNING analytics_consent",
    )
    .bind(&user.0)
    .bind(now)
    .bind(CURRENT_LEGAL_VERSION)
    .bind(CURRENT_PRIVACY_VERSION)
    .bind(input.age_confirmed)
    .bind(CURRENT_MINIMUM_AGE as i32)
    .bind(locale)
    .bind(input.analytics_consent)
    .bind(now)
    .fetch_one(&state.db)
    .await
    .map_err(map_account_write_error)?;

    Ok(Json(serde_json::json!({
        "acceptedAt": now,
        "legalVersion": CURRENT_LEGAL_VERSION,
        "privacyVersion": CURRENT_PRIVACY_VERSION,
        "minimumAge": CURRENT_MINIMUM_AGE,
        "ageConfirmed": true,
        "analyticsConsent": analytics_consent
    })))
}

type LegalAcceptanceRow = (DateTime<Utc>, String, String, bool, i32, Option<bool>);

pub(crate) async fn get_legal_acceptance(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
) -> Result<Json<Value>, ApiError> {
    let row: Option<LegalAcceptanceRow> = sqlx::query_as(
        "SELECT accepted_at, legal_version, privacy_version, age_confirmed, minimum_age, analytics_consent
         FROM legal_acceptances
         WHERE user_id = $1",
    )
    .bind(&user.0)
    .fetch_optional(&state.db)
    .await
    .map_err(ApiError::internal)?;

    let Some((
        accepted_at,
        legal_version,
        privacy_version,
        age_confirmed,
        minimum_age,
        analytics_consent,
    )) = row
    else {
        return Ok(Json(serde_json::json!({
            "accepted": false,
            "acceptedAt": null,
            "analyticsConsent": null
        })));
    };
    let accepted = legal_version == CURRENT_LEGAL_VERSION
        && privacy_version == CURRENT_PRIVACY_VERSION
        && age_confirmed
        && i64::from(minimum_age) >= CURRENT_MINIMUM_AGE;

    Ok(Json(serde_json::json!({
        "accepted": accepted,
        "acceptedAt": accepted_at,
        "legalVersion": legal_version,
        "privacyVersion": privacy_version,
        "minimumAge": minimum_age,
        "ageConfirmed": age_confirmed,
        "analyticsConsent": analytics_consent
    })))
}

pub(crate) async fn set_analytics_consent(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Json(input): Json<AnalyticsConsentInput>,
) -> Result<Json<Value>, ApiError> {
    let mut transaction = state.db.begin().await.map_err(ApiError::internal)?;
    // A ban must never stop someone withdrawing analytics consent.
    if !input.granted {
        allow_restricted_account_cleanup(&mut transaction).await?;
    }
    let saved: Option<bool> = sqlx::query_scalar(
        "UPDATE legal_acceptances
         SET analytics_consent = $2, updated_at = $3
         WHERE user_id = $1
         RETURNING analytics_consent",
    )
    .bind(&user.0)
    .bind(input.granted)
    .bind(Utc::now())
    .fetch_optional(&mut *transaction)
    .await
    .map_err(map_account_write_error)?;
    transaction.commit().await.map_err(ApiError::internal)?;

    Ok(Json(serde_json::json!({
        "saved": saved.is_some(),
        "analyticsConsent": saved
    })))
}

pub(crate) async fn export_current_user_data(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
) -> Result<Json<Value>, ApiError> {
    let _export_permit = state
        .account_export_semaphore
        .clone()
        .try_acquire_owned()
        .map_err(|_| {
            ApiError::TooManyRequests(
                "Eksport danych jest już przygotowywany. Spróbuj ponownie za chwilę.".into(),
            )
        })?;
    let profile: Value = sqlx::query_scalar(
        "SELECT COALESCE(
            (SELECT row_to_json(p) FROM (
                SELECT user_id, handle, display_name, status, bio, avatar_url, cover_url, updated_at
                FROM user_profiles
                WHERE user_id = $1
            ) p),
            '{}'::json
        )",
    )
    .bind(&user.0)
    .fetch_one(&state.db)
    .await
    .map_err(ApiError::internal)?;
    let spots: Value = sqlx::query_scalar(
        "SELECT COALESCE(json_agg(row_to_json(s)), '[]'::json)
         FROM (
            SELECT id, latitude, longitude, caption, topics, is_meetup, meetup_at, meetup_starts_at,
                   image_url, media_kind, media_url, media_mime, extra_pictures,
                   author_id, author_name, author_avatar, created_at,
                   expires_at, visibility, is_anonymous
            FROM spots
            WHERE author_id = $1
            ORDER BY created_at DESC
         ) s",
    )
    .bind(&user.0)
    .fetch_one(&state.db)
    .await
    .map_err(ApiError::internal)?;
    let scheduled_spots: Value = sqlx::query_scalar(
        "SELECT COALESCE(json_agg(row_to_json(s)), '[]'::json)
         FROM (
            SELECT id, latitude, longitude, caption, topics, is_meetup, meetup_at, meetup_starts_at,
                   image_url, media_kind, media_url, media_mime, extra_pictures, is_anonymous,
                   visibility, ttl_hours, publish_at, created_at
            FROM scheduled_spots
            WHERE author_id = $1
            ORDER BY publish_at
         ) s",
    )
    .bind(&user.0)
    .fetch_one(&state.db)
    .await
    .map_err(ApiError::internal)?;
    let replies: Value = sqlx::query_scalar(
        "SELECT COALESCE(json_agg(row_to_json(r)), '[]'::json)
         FROM (
            SELECT id, spot_id, parent_reply_id, author_id, author_name, body, created_at
            FROM replies
            WHERE author_id = $1
            ORDER BY created_at DESC
         ) r",
    )
    .bind(&user.0)
    .fetch_one(&state.db)
    .await
    .map_err(ApiError::internal)?;
    let relationships: Value = sqlx::query_scalar(
        "SELECT json_build_object(
            'following', COALESCE((SELECT json_agg(following_id ORDER BY created_at DESC) FROM follows WHERE follower_id = $1), '[]'::json),
            'followers', COALESCE((SELECT json_agg(follower_id ORDER BY created_at DESC) FROM follows WHERE following_id = $1), '[]'::json),
            'blocked', COALESCE((SELECT json_agg(blocked_id ORDER BY created_at DESC) FROM blocks WHERE blocker_id = $1), '[]'::json)
        )",
    )
    .bind(&user.0)
    .fetch_one(&state.db)
    .await
    .map_err(ApiError::internal)?;
    let activity: Value = sqlx::query_scalar(
        "SELECT json_build_object(
            'likedSpotIds', COALESCE((SELECT json_agg(spot_id ORDER BY created_at DESC) FROM likes WHERE user_id = $1), '[]'::json),
            'savedSpotIds', COALESCE((SELECT json_agg(spot_id ORDER BY created_at DESC) FROM spot_saves WHERE user_id = $1), '[]'::json),
            'likedReplyIds', COALESCE((SELECT json_agg(reply_id ORDER BY created_at DESC) FROM reply_likes WHERE user_id = $1), '[]'::json),
            'notifications', COALESCE((SELECT json_agg(row_to_json(n) ORDER BY created_at DESC) FROM (
                SELECT id, actor_id, spot_id, kind, target_type, target_id, created_at, read_at
                FROM notifications WHERE user_id = $1
                  AND NOT (kind = 'followed_spot'
                    AND spot_id IN (SELECT id FROM spots WHERE is_anonymous))
            ) n), '[]'::json)
        )",
    )
    .bind(&user.0)
    .fetch_one(&state.db)
    .await
    .map_err(ApiError::internal)?;
    let operator_data = export_user_operator_data(&state.db, &user.0).await?;
    let messages = export_user_messages(&state.db, &user.0).await?;
    let legal_acceptance: Value = sqlx::query_scalar(
        "SELECT COALESCE(
            (SELECT row_to_json(l) FROM (
                SELECT accepted_at, legal_version, privacy_version, age_confirmed,
                       minimum_age, locale, analytics_consent, updated_at
                FROM legal_acceptances
                WHERE user_id = $1
            ) l),
            '{}'::json
        )",
    )
    .bind(&user.0)
    .fetch_one(&state.db)
    .await
    .map_err(ApiError::internal)?;

    Ok(Json(serde_json::json!({
        "exportedAt": Utc::now(),
        "userId": user.0,
        "profile": profile,
        "spots": spots,
        "scheduledSpots": scheduled_spots,
        "replies": replies,
        "relationships": relationships,
        "activity": activity,
        "reports": operator_data.reports,
        "automaticModerationCases": operator_data.moderation_cases,
        "feedback": operator_data.feedback,
        "messages": messages,
        "legalAcceptance": legal_acceptance
    })))
}

pub(crate) async fn delete_current_user_data(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
) -> Result<Json<Value>, ApiError> {
    let result = start_account_deletion(&state, &user.0).await?;
    Ok(Json(serde_json::json!({
        "deleted": !result.identity_deletion_pending,
        "dataDeleted": result.data_deleted,
        "identityDeletionPending": result.identity_deletion_pending,
        "identityDeletionRequiredOnDevice": result.identity_deletion_required_on_device,
        "deletedAt": Utc::now()
    })))
}
