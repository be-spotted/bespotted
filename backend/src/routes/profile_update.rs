use crate::*;

pub(crate) async fn update_current_user_profile(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Json(payload): Json<UpdateProfile>,
) -> Result<Json<UserProfile>, ApiError> {
    require_account_unrestricted(&state.db, &user.0).await?;
    require_current_legal_acceptance(&state.db, &user.0).await?;
    let cached = get_cached_profile(&state.db, &user.0).await?.unwrap_or((
        format!("Użytkownik {}", user.0.chars().take(6).collect::<String>()),
        Some(DEFAULT_USER_BIO.to_string()),
        None,
    ));
    let cached_identity: Option<(String, Option<String>)> =
        sqlx::query_as("SELECT status, handle FROM user_profiles WHERE user_id = $1")
            .bind(&user.0)
            .fetch_optional(&state.db)
            .await
            .map_err(ApiError::internal)?;

    let current_display_name = cached.0.trim().to_owned();
    let current_bio = cached.1.unwrap_or_default().trim().to_owned();
    let (current_status, current_handle) = cached_identity
        .map(|(status, handle)| (status.trim().to_owned(), handle))
        .unwrap_or_default();
    let requested_display_name = payload.display_name.map(|value| value.trim().to_owned());
    let requested_bio = payload.bio.map(|value| value.trim().to_owned());
    let requested_status = payload.status.map(|value| value.trim().to_owned());
    let requested_handle = payload
        .handle
        .as_deref()
        .map(validate_profile_handle)
        .transpose()?;
    let display_name_changed = requested_display_name
        .as_ref()
        .is_some_and(|value| value != &current_display_name);
    let bio_changed = requested_bio
        .as_ref()
        .is_some_and(|value| value != &current_bio);
    let status_changed = requested_status
        .as_ref()
        .is_some_and(|value| value != &current_status);
    let handle_changed = requested_handle
        .as_ref()
        .is_some_and(|value| Some(value.as_str()) != current_handle.as_deref());
    let display_name = requested_display_name.unwrap_or(current_display_name);
    let bio = requested_bio.unwrap_or(current_bio);
    let status = requested_status.unwrap_or(current_status);

    if display_name.is_empty() {
        return Err(ApiError::BadRequest(
            "Nazwa profilu nie może być pusta.".into(),
        ));
    }
    if display_name_changed {
        ensure_not_anonymous_name(&display_name)?;
    }
    if display_name.chars().count() > 64 {
        return Err(ApiError::BadRequest(
            "Nazwa profilu jest za długa (maksymalnie 64 znaki).".into(),
        ));
    }
    if bio.chars().count() > 240 {
        return Err(ApiError::BadRequest(
            "Bio jest za długie (maksymalnie 240 znaków).".into(),
        ));
    }
    if status.chars().count() > 80 {
        return Err(ApiError::BadRequest(
            "Status jest za długi (maksymalnie 80 znaków).".into(),
        ));
    }

    let profile_changed = display_name_changed || status_changed || bio_changed || handle_changed;
    if handle_changed {
        // A taken handle must not use up the profile rate limits.
        let taken: bool = sqlx::query_scalar(
            "SELECT EXISTS (
                SELECT 1 FROM user_profiles WHERE lower(handle) = lower($1) AND user_id <> $2
             )",
        )
        .bind(requested_handle.as_deref())
        .bind(&user.0)
        .fetch_one(&state.db)
        .await
        .map_err(ApiError::internal)?;
        if taken {
            return Err(ApiError::Conflict("Ten tag jest już zajęty.".into()));
        }
    }
    if profile_changed {
        enforce_action_rate_limit(
            &state.db,
            &user.0,
            PROFILE_UPDATE_ACTION,
            PROFILE_UPDATE_LIMIT,
            ChronoDuration::hours(1),
        )
        .await?;
    }

    if display_name_changed {
        check_user_text_content(
            &state,
            ModerationAuditContext {
                actor_user_id: &user.0,
                subject_type: "profile",
                subject_id: Some(&user.0),
            },
            &display_name,
            Some(ModeratedField::Profile),
        )
        .await?;
    }
    if handle_changed {
        let handle = requested_handle
            .as_deref()
            .expect("a changed handle originates from the request");
        check_user_text_content(
            &state,
            ModerationAuditContext {
                actor_user_id: &user.0,
                subject_type: "profile",
                subject_id: Some(&user.0),
            },
            handle,
            Some(ModeratedField::Profile),
        )
        .await?;
    }
    if status_changed {
        check_user_text_content(
            &state,
            ModerationAuditContext {
                actor_user_id: &user.0,
                subject_type: "profile",
                subject_id: Some(&user.0),
            },
            &status,
            Some(ModeratedField::Profile),
        )
        .await?;
    }
    if bio_changed {
        check_user_text_content(
            &state,
            ModerationAuditContext {
                actor_user_id: &user.0,
                subject_type: "profile",
                subject_id: Some(&user.0),
            },
            &bio,
            Some(ModeratedField::Profile),
        )
        .await?;
    }

    if handle_changed {
        enforce_action_rate_limit(
            &state.db,
            &user.0,
            PROFILE_HANDLE_CHANGE_ACTION,
            PROFILE_HANDLE_CHANGE_LIMIT,
            ChronoDuration::days(7),
        )
        .await?;
    }

    upsert_user_profile_with_bio(
        &state.db,
        &user.0,
        &display_name,
        &bio,
        None,
        Some(&status),
        requested_handle.as_deref(),
    )
    .await?;
    if profile_changed {
        clear_response_cache(&state).await;
        forget_spot_cards_by_author(&state, &user.0).await;
    }

    get_profile_view(&state, &user.0, &user.0).await.map(Json)
}
