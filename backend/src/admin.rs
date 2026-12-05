use crate::*;
use axum::http::HeaderValue;
use std::collections::HashSet;

pub(crate) fn parse_admin_user_ids(raw: &str) -> Result<HashSet<String>> {
    if raw.trim().is_empty() {
        return Ok(HashSet::new());
    }
    let mut ids = HashSet::new();
    for raw_id in raw.split(',') {
        let id = raw_id.trim();
        if id.is_empty()
            || id.len() > 128
            || !id
                .chars()
                .all(|value| value.is_ascii_alphanumeric() || matches!(value, '_' | '-' | '.'))
        {
            anyhow::bail!("Invalid ADMIN_USER_IDS entry");
        }
        if !ids.insert(id.to_owned()) {
            anyhow::bail!("ADMIN_USER_IDS contains a duplicate entry");
        }
    }
    Ok(ids)
}

pub(crate) fn require_admin(state: &AppState, user: &UserId) -> Result<(), ApiError> {
    if state.admin_user_ids.contains(&user.0) {
        Ok(())
    } else {
        Err(ApiError::Forbidden("Brak uprawnień administratora.".into()))
    }
}

pub(crate) async fn get_admin_status(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
) -> Response {
    let is_admin = state.admin_user_ids.contains(&user.0);
    let mut response = Json(serde_json::json!({
        "isAdmin": is_admin,
        "canBanAccounts": is_admin
            && state.account_restrictions_enabled
            && state.account_restrictions_solo_operator,
    }))
    .into_response();
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response
}
