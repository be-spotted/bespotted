use crate::*;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct DirectHideInput {
    pub(crate) target_type: String,
    pub(crate) target_id: String,
    pub(crate) note: Option<String>,
    pub(crate) notify_author: Option<bool>,
    pub(crate) rule: Option<String>,
    pub(crate) legal_basis: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct DirectBanInput {
    pub(crate) target_type: String,
    pub(crate) target_id: String,
    pub(crate) reason: String,
    pub(crate) note: String,
    #[serde(default)]
    pub(crate) kind: Option<String>,
    #[serde(default)]
    pub(crate) rule: Option<String>,
    #[serde(default)]
    pub(crate) legal_basis: Option<String>,
}

/// Hides a spot or reply without a report, from the operator's normal view.
pub(crate) async fn hide_moderation_target(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Json(input): Json<DirectHideInput>,
) -> Result<Response, ApiError> {
    require_admin(&state, &user)?;
    let target_type = normalize_action_target_type(&input.target_type)?;
    let target_id = normalize_action_target_id(&input.target_id)?;
    let note = normalize_operator_note(input.note, true)?.expect("required note");
    let ground = normalize_hide_ground(input.rule, input.legal_basis)?;
    let action = hide_target_directly(
        &state.db,
        &target_type,
        &target_id,
        &user.0,
        &note,
        input.notify_author.unwrap_or(true),
        &ground,
    )
    .await?;
    clear_all_response_caches(&state).await;
    Ok(no_store_action_json(action))
}

/// Bans or shadowbans the author of a spot or reply without a report. Same
/// guards as the report ban: solo operator mode only, never an admin or the
/// operator.
pub(crate) async fn ban_content_author(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Json(input): Json<DirectBanInput>,
) -> Result<Response, ApiError> {
    require_solo_ban(&state, &user)?;
    let target_type = normalize_action_target_type(&input.target_type)?;
    let target_id = normalize_action_target_id(&input.target_id)?;
    let reason = normalize_restriction_reason(&input.reason)?;
    let kind = parse_restriction_kind(input.kind.as_deref(), &reason)?;
    let ground = parse_restriction_ground(kind, input.rule, input.legal_basis)?;
    let note = normalize_operator_note(Some(input.note), true)?.expect("required note");
    let result = solo_ban_content_author(
        &state.db,
        &target_type,
        &target_id,
        &user.0,
        &state.admin_user_ids,
        RestrictionDecision {
            kind,
            reason: &reason,
            note: &note,
            ground: &ground,
        },
    )
    .await?;
    clear_all_response_caches(&state).await;
    Ok(no_store_action_json(result))
}
