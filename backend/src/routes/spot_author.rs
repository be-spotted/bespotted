use crate::*;

pub(crate) struct SpotAuthorIdentity {
    pub(crate) avatar_url: Option<String>,
    pub(crate) display_name: String,
    pub(crate) profile_missing: bool,
}

pub(crate) async fn resolve_spot_author_identity(
    db: &PgPool,
    user_id: &str,
    submitted_name: Option<&str>,
    submitted_avatar: Option<&str>,
) -> Result<SpotAuthorIdentity, ApiError> {
    if let Some((display_name, _, avatar_url)) = get_cached_profile(db, user_id).await? {
        return Ok(SpotAuthorIdentity {
            avatar_url,
            display_name,
            profile_missing: false,
        });
    }

    Ok(SpotAuthorIdentity {
        avatar_url: validate_external_avatar_url(submitted_avatar)
            .ok()
            .flatten(),
        display_name: validate_profile_display_name(submitted_name.unwrap_or("Użytkownik"))?,
        profile_missing: true,
    })
}
