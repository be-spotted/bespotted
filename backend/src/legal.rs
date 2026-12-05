use crate::*;

pub(crate) const CURRENT_LEGAL_VERSION: &str = "terms-2026-11-06-beta-3";
pub(crate) const CURRENT_PRIVACY_VERSION: &str = "privacy-2026-11-06-beta-5";
pub(crate) const CURRENT_MINIMUM_AGE: i64 = 16;
pub(crate) const LEGAL_UPDATED_AT: &str = "2026-11-06T00:00:00Z";
pub(crate) const CONTACT_EMAIL: &str = "kontakt@be-spotted.org";
const MAX_LEGAL_LOCALE_LENGTH: usize = 35;

pub(crate) fn validate_requested_legal_terms(
    legal_version: Option<&str>,
    privacy_version: Option<&str>,
    minimum_age: Option<i64>,
) -> Result<(), ApiError> {
    if legal_version.map(str::trim) != Some(CURRENT_LEGAL_VERSION)
        || privacy_version.map(str::trim) != Some(CURRENT_PRIVACY_VERSION)
        || minimum_age != Some(CURRENT_MINIMUM_AGE)
    {
        return Err(ApiError::BadRequest(
            "Zaakceptuj aktualną wersję dokumentów i wymaganie 16+.".into(),
        ));
    }
    Ok(())
}

pub(crate) fn normalize_legal_locale(value: Option<String>) -> Result<Option<String>, ApiError> {
    let Some(value) = value.map(|value| value.trim().to_owned()) else {
        return Ok(None);
    };
    if value.is_empty() {
        return Ok(None);
    }
    if value.len() > MAX_LEGAL_LOCALE_LENGTH
        || !value
            .chars()
            .all(|character| character.is_ascii_alphanumeric() || matches!(character, '-' | '_'))
    {
        return Err(ApiError::BadRequest(
            "Nieprawidłowy kod języka dokumentów.".into(),
        ));
    }
    Ok(Some(value))
}

pub(crate) async fn require_current_legal_acceptance(
    db: &PgPool,
    user_id: &str,
) -> Result<(), ApiError> {
    let accepted: bool = sqlx::query_scalar(
        "SELECT EXISTS(
            SELECT 1 FROM legal_acceptances
            WHERE user_id = $1
              AND legal_version = $2
              AND privacy_version = $3
              AND age_confirmed = TRUE
              AND minimum_age >= $4
        )",
    )
    .bind(user_id)
    .bind(CURRENT_LEGAL_VERSION)
    .bind(CURRENT_PRIVACY_VERSION)
    .bind(CURRENT_MINIMUM_AGE as i32)
    .fetch_one(db)
    .await
    .map_err(ApiError::internal)?;

    if accepted {
        Ok(())
    } else {
        Err(ApiError::Forbidden(
            "Przed tą akcją zaakceptuj aktualny regulamin, prywatność i wymaganie 16+.".into(),
        ))
    }
}
