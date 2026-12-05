use super::sign_in_avatar::{SignInAvatarOutcome, import_sign_in_avatar};
use crate::*;

const FIRST_RUN_AVATAR_WAIT: StdDuration = StdDuration::from_secs(4);

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct HandleSuggestionQuery {
    pub(crate) name: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct HandleSuggestion {
    /// `None` once the account has a profile: its handle is already chosen.
    pub(crate) handle: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct CreateProfile {
    pub(crate) display_name: Option<String>,
    pub(crate) handle: Option<String>,
    /// `false` keeps the default picture instead of the sign-in one.
    pub(crate) use_sign_in_avatar: Option<bool>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct CreatedProfile {
    pub(crate) handle: String,
    pub(crate) created: bool,
    /// The copied sign-in picture, when it was ready before the reply.
    pub(crate) avatar_url: Option<String>,
}

fn requested_display_name(value: Option<&str>) -> Result<Option<String>, ApiError> {
    value
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(validate_profile_display_name)
        .transpose()
}

async fn current_handle(db: &PgPool, user_id: &str) -> Result<Option<String>, ApiError> {
    sqlx::query_scalar("SELECT handle FROM user_profiles WHERE user_id = $1")
        .bind(user_id)
        .fetch_optional(db)
        .await
        .map(Option::flatten)
        .map_err(ApiError::internal)
}

// The copy keeps running after the wait, so a slow check never holds the
// rules dialog and never fails the profile.
async fn first_run_avatar(state: &AppState, user_id: &str) -> Option<String> {
    let copy_state = state.clone();
    let owner = user_id.to_owned();
    let copy = tokio::spawn(async move { import_sign_in_avatar(&copy_state, &owner).await });
    match tokio::time::timeout(FIRST_RUN_AVATAR_WAIT, copy).await {
        Ok(Ok(SignInAvatarOutcome::Imported(avatar_url))) => {
            Some(state.media_url_signer.sign_url(&avatar_url))
        }
        _ => None,
    }
}

/// The handle a new profile with this name would get, for the first-run field.
pub(crate) async fn suggest_profile_handle(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Query(query): Query<HandleSuggestionQuery>,
) -> Result<Json<HandleSuggestion>, ApiError> {
    let name = query.name.unwrap_or_default();
    if name.chars().count() > 64 || name.chars().any(char::is_control) {
        return Err(ApiError::BadRequest(
            "Nazwa profilu musi mieć 1-64 znaki.".into(),
        ));
    }
    let handle: Option<String> = sqlx::query_scalar(
        "SELECT CASE
            WHEN EXISTS (SELECT 1 FROM user_profiles WHERE user_id = $1) THEN NULL
            ELSE bespotted_generated_handle($2, $1)
         END",
    )
    .bind(&user.0)
    .bind(name.trim())
    .fetch_one(&state.db)
    .await
    .map_err(ApiError::internal)?;
    Ok(Json(HandleSuggestion { handle }))
}

/// Creates the profile of a signed-in account that has none yet, so search can
/// find it before its first post. Without a handle the database derives one
/// from the name. An existing profile is left as it is.
pub(crate) async fn create_current_user_profile(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Json(input): Json<CreateProfile>,
) -> Result<Json<CreatedProfile>, ApiError> {
    require_account_unrestricted(&state.db, &user.0).await?;
    require_current_legal_acceptance(&state.db, &user.0).await?;
    if let Some(handle) = current_handle(&state.db, &user.0).await? {
        return Ok(Json(CreatedProfile {
            handle,
            created: false,
            avatar_url: None,
        }));
    }
    let display_name = requested_display_name(input.display_name.as_deref())?;
    let handle = input
        .handle
        .as_deref()
        .map(validate_profile_handle)
        .transpose()?;
    if let Some(handle) = &handle {
        let taken: bool = sqlx::query_scalar(
            "SELECT EXISTS (SELECT 1 FROM user_profiles WHERE lower(handle) = $1)",
        )
        .bind(handle)
        .fetch_one(&state.db)
        .await
        .map_err(ApiError::internal)?;
        if taken {
            return Err(ApiError::Conflict("Ten tag jest już zajęty.".into()));
        }
    }
    enforce_action_rate_limit(
        &state.db,
        &user.0,
        PROFILE_UPDATE_ACTION,
        PROFILE_UPDATE_LIMIT,
        ChronoDuration::hours(1),
    )
    .await?;
    for text in [display_name.as_deref(), handle.as_deref()]
        .into_iter()
        .flatten()
    {
        check_user_text_content(
            &state,
            ModerationAuditContext {
                actor_user_id: &user.0,
                subject_type: "profile",
                subject_id: Some(&user.0),
            },
            text,
            Some(ModeratedField::Profile),
        )
        .await?;
    }
    let display_name = display_name
        .unwrap_or_else(|| format!("Użytkownik {}", user.0.chars().take(6).collect::<String>()));
    let declined = input.use_sign_in_avatar == Some(false);
    let inserted: Option<String> = sqlx::query_scalar(
        "INSERT INTO user_profiles (user_id, display_name, bio, handle, sign_in_avatar, updated_at)
         VALUES ($1, $2, $3, $4, $5, NOW())
         ON CONFLICT (user_id) DO NOTHING
         RETURNING handle",
    )
    .bind(&user.0)
    .bind(&display_name)
    .bind(DEFAULT_USER_BIO)
    .bind(handle.as_deref())
    .bind(declined.then_some("declined"))
    .fetch_optional(&state.db)
    .await
    .map_err(map_profile_write_error)?;
    let created = inserted.is_some();
    let handle = match inserted {
        Some(handle) => handle,
        None => current_handle(&state.db, &user.0)
            .await?
            .ok_or_else(|| ApiError::internal("profile vanished after a concurrent insert"))?,
    };
    if created {
        clear_response_cache(&state).await;
    }
    let avatar_url = if created && !declined {
        first_run_avatar(&state, &user.0).await
    } else {
        None
    };
    Ok(Json(CreatedProfile {
        handle,
        created,
        avatar_url,
    }))
}
