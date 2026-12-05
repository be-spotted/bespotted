use crate::*;
use axum::http::Uri;

pub(crate) fn validate_profile_display_name(value: &str) -> Result<String, ApiError> {
    let value = value.trim();
    if value.is_empty() || value.chars().count() > 64 {
        return Err(ApiError::BadRequest(
            "Nazwa profilu musi mieć 1-64 znaki.".into(),
        ));
    }
    ensure_human_text(value, "Nazwa profilu")?;
    ensure_not_anonymous_name(value)?;
    Ok(value.to_owned())
}

/// Anonymous posts show this name, so no profile may wear it.
pub(crate) fn ensure_not_anonymous_name(value: &str) -> Result<(), ApiError> {
    if normalized_human_text(&strip_evasion(value)) == SPOT_ANONYMOUS_AUTHOR_NAME.to_lowercase() {
        return Err(ApiError::BadRequest("Ta nazwa jest zarezerwowana.".into()));
    }
    Ok(())
}

pub(crate) fn validate_profile_handle(value: &str) -> Result<String, ApiError> {
    let normalized = value.trim().trim_start_matches('@').to_ascii_lowercase();
    let valid_format = (3..=20).contains(&normalized.len())
        && normalized.bytes().enumerate().all(|(index, byte)| {
            byte.is_ascii_lowercase() || (index > 0 && (byte.is_ascii_digit() || byte == b'_'))
        });
    if !valid_format {
        return Err(ApiError::BadRequest(
            "Tag musi mieć 3-20 znaków, zaczynać się literą i zawierać tylko litery a-z, cyfry lub _."
                .into(),
        ));
    }
    if normalized.starts_with("u_")
        || matches!(
            normalized.as_str(),
            "admin"
                | "administrator"
                | "anonimowy"
                | "anonymous"
                | "api"
                | "bespotted"
                | "help"
                | "legal"
                | "moderator"
                | "privacy"
                | "support"
        )
    {
        return Err(ApiError::BadRequest("Ten tag jest zarezerwowany.".into()));
    }
    Ok(normalized)
}

pub(crate) fn map_profile_write_error(error: sqlx::Error) -> ApiError {
    if matches!(
        &error,
        sqlx::Error::Database(database_error)
            if database_error.constraint() == Some("idx_user_profiles_handle_unique")
    ) {
        ApiError::Conflict("Ten tag jest już zajęty.".into())
    } else {
        map_account_write_error(error)
    }
}

pub(crate) async fn get_profile_identity_details(
    db: &PgPool,
    user_id: &str,
) -> Result<(String, Option<String>, String), ApiError> {
    sqlx::query_as(
        "SELECT
            COALESCE(
                (SELECT handle FROM user_profiles WHERE user_id = $1),
                'u_' || substr(md5($1), 1, 18)
            ),
            (SELECT cover_url FROM user_profiles WHERE user_id = $1),
            COALESCE((SELECT status FROM user_profiles WHERE user_id = $1), '')",
    )
    .bind(user_id)
    .fetch_one(db)
    .await
    .map_err(ApiError::internal)
}

const CLERK_AVATAR_HOSTS: [&str; 2] = ["img.clerk.com", "images.clerk.dev"];

pub(crate) fn validate_external_avatar_url(
    value: Option<&str>,
) -> Result<Option<String>, ApiError> {
    let Some(value) = value.map(str::trim).filter(|value| !value.is_empty()) else {
        return Ok(None);
    };
    if value.len() > 2048 || value.chars().any(char::is_control) {
        return Err(ApiError::BadRequest("Nieprawidłowy URL avatara.".into()));
    }
    let uri: Uri = value
        .parse()
        .map_err(|_| ApiError::BadRequest("Nieprawidłowy URL avatara.".into()))?;
    let authority = uri
        .authority()
        .map(|part| part.as_str())
        .unwrap_or_default();
    if uri.scheme_str() != Some("https") || authority.is_empty() || authority.contains('@') {
        return Err(ApiError::BadRequest(
            "Avatar zewnętrzny musi używać bezpiecznego URL HTTPS.".into(),
        ));
    }
    let trusted_host = uri.port().is_none()
        && uri.host().is_some_and(|host| {
            CLERK_AVATAR_HOSTS
                .iter()
                .any(|allowed| host.eq_ignore_ascii_case(allowed))
        });
    if !trusted_host {
        return Err(ApiError::BadRequest(
            "Avatar zewnętrzny musi pochodzić z konta Clerk.".into(),
        ));
    }
    Ok(Some(value.to_owned()))
}

pub(crate) async fn ensure_profile_visible_to_user(
    db: &PgPool,
    profile_id: &str,
    viewer_id: &str,
) -> Result<(), ApiError> {
    if profile_id == viewer_id {
        return Ok(());
    }
    ensure_user_exists(db, profile_id).await?;
    let hidden: bool = sqlx::query_scalar(
        "SELECT EXISTS(
            SELECT 1 FROM blocks WHERE blocker_id = $1 AND blocked_id = $2
        ) OR bespotted_account_is_restricted($1)",
    )
    .bind(profile_id)
    .bind(viewer_id)
    .fetch_one(db)
    .await
    .map_err(ApiError::internal)?;
    if hidden {
        Err(ApiError::NotFound("Nie znaleziono użytkownika.".into()))
    } else {
        Ok(())
    }
}
