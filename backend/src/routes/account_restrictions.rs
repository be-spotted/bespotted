use crate::*;
use axum::http::HeaderValue;

const MAX_RESTRICTION_REASON_CHARS: usize = 240;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ProposeAccountRestrictionInput {
    pub(crate) reason: String,
    pub(crate) note: String,
    #[serde(default)]
    pub(crate) kind: Option<String>,
    #[serde(default)]
    pub(crate) rule: Option<String>,
    #[serde(default)]
    pub(crate) legal_basis: Option<String>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct ResolveAccountRestrictionInput {
    pub(crate) note: String,
}

#[derive(Debug, Deserialize)]
pub(crate) struct RestoreAccountRestrictionInput {
    pub(crate) reason: String,
    pub(crate) note: String,
}

pub(crate) fn account_restriction_router() -> Router<AppState> {
    Router::new()
        .route(
            "/api/users/me/restriction",
            get(get_own_account_restriction),
        )
        .route(
            "/api/admin/reports/{id}/account-restriction/propose",
            post(propose_account_restriction),
        )
        .route(
            "/api/admin/reports/{id}/account-restriction/ban",
            post(ban_report_author),
        )
        .route(
            "/api/admin/accounts/restricted",
            get(list_restricted_account_items),
        )
        .route(
            "/api/admin/account-restrictions/{id}/approve",
            post(approve_account_restriction),
        )
        .route(
            "/api/admin/account-restrictions/{id}/cancel",
            post(cancel_account_restriction),
        )
        .route(
            "/api/admin/accounts/{id}/restriction",
            get(get_account_restriction).post(restore_account_restriction),
        )
}

pub(crate) async fn propose_account_restriction(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(report_id): Path<String>,
    Json(input): Json<ProposeAccountRestrictionInput>,
) -> Result<Response, ApiError> {
    require_admin(&state, &user)?;
    require_dual_review_restrictions_enabled(&state)?;
    let report_id = normalize_account_action_id(&report_id)?;
    let reason = normalize_restriction_reason(&input.reason)?;
    if parse_restriction_kind(input.kind.as_deref(), &reason)? != RestrictionKind::Ban {
        return Err(solo_only_error());
    }
    let ground = parse_restriction_ground(RestrictionKind::Ban, input.rule, input.legal_basis)?;
    let note = normalize_operator_note(Some(input.note), true)?.expect("required note");
    let action =
        propose_restriction(&state.db, &report_id, &user.0, &reason, &note, &ground).await?;
    Ok(no_store_restriction_json(action))
}

pub(crate) async fn approve_account_restriction(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(proposal_id): Path<String>,
    Json(input): Json<ResolveAccountRestrictionInput>,
) -> Result<Response, ApiError> {
    require_admin(&state, &user)?;
    require_dual_review_restrictions_enabled(&state)?;
    let proposal_id = normalize_account_action_id(&proposal_id)?;
    let note = normalize_operator_note(Some(input.note), true)?.expect("required note");
    let action =
        resolve_restriction_proposal(&state.db, &proposal_id, &user.0, &note, true).await?;
    clear_all_response_caches(&state).await;
    Ok(no_store_restriction_json(action))
}

pub(crate) async fn cancel_account_restriction(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(proposal_id): Path<String>,
    Json(input): Json<ResolveAccountRestrictionInput>,
) -> Result<Response, ApiError> {
    require_admin(&state, &user)?;
    let proposal_id = normalize_account_action_id(&proposal_id)?;
    let note = normalize_operator_note(Some(input.note), true)?.expect("required note");
    let action =
        resolve_restriction_proposal(&state.db, &proposal_id, &user.0, &note, false).await?;
    Ok(no_store_restriction_json(action))
}

pub(crate) async fn restore_account_restriction(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(target_user_id): Path<String>,
    Json(input): Json<RestoreAccountRestrictionInput>,
) -> Result<Response, ApiError> {
    require_admin(&state, &user)?;
    let target_user_id = normalize_account_action_id(&target_user_id)?;
    let reason = normalize_restriction_reason(&input.reason)?;
    let note = normalize_operator_note(Some(input.note), true)?.expect("required note");
    let action = restore_restriction(
        &state.db,
        &target_user_id,
        &user.0,
        &reason,
        &note,
        state.account_restrictions_enabled && !state.account_restrictions_solo_operator,
    )
    .await?;
    clear_all_response_caches(&state).await;
    Ok(no_store_restriction_json(action))
}

pub(crate) fn require_new_account_restrictions_enabled(state: &AppState) -> Result<(), ApiError> {
    if state.account_restrictions_enabled {
        Ok(())
    } else {
        Err(ApiError::Forbidden(
            "Nakładanie nowych ograniczeń kont jest wyłączone w trybie jednoosobowej bety.".into(),
        ))
    }
}

pub(crate) fn require_dual_review_restrictions_enabled(state: &AppState) -> Result<(), ApiError> {
    require_new_account_restrictions_enabled(state)?;
    if state.account_restrictions_solo_operator {
        Err(ApiError::Forbidden(
            "W trybie jednego operatora konto banuje się jedną akcją, bez propozycji i drugiej recenzji."
                .into(),
        ))
    } else {
        Ok(())
    }
}

pub(crate) async fn ban_report_author(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(report_id): Path<String>,
    Json(input): Json<ProposeAccountRestrictionInput>,
) -> Result<Response, ApiError> {
    require_solo_ban(&state, &user)?;
    let report_id = normalize_account_action_id(&report_id)?;
    let reason = normalize_restriction_reason(&input.reason)?;
    let kind = parse_restriction_kind(input.kind.as_deref(), &reason)?;
    let ground = parse_restriction_ground(kind, input.rule, input.legal_basis)?;
    let note = normalize_operator_note(Some(input.note), true)?.expect("required note");
    let decision = RestrictionDecision {
        kind,
        reason: &reason,
        note: &note,
        ground: &ground,
    };
    let result = solo_ban_account(
        &state.db,
        &report_id,
        &user.0,
        &state.admin_user_ids,
        decision,
    )
    .await?;
    clear_all_response_caches(&state).await;
    Ok(no_store_restriction_json(result))
}

/// Guards both the ban and the shadowban, from a report or from the post view.
pub(crate) fn require_solo_ban(state: &AppState, user: &UserId) -> Result<(), ApiError> {
    require_admin(state, user)?;
    require_new_account_restrictions_enabled(state)?;
    if state.account_restrictions_solo_operator {
        Ok(())
    } else {
        Err(solo_only_error())
    }
}

fn solo_only_error() -> ApiError {
    ApiError::Forbidden(
        "Natychmiastowy ban i shadowban są dostępne tylko w trybie jednego operatora.".into(),
    )
}

pub(crate) async fn list_restricted_account_items(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
) -> Result<Response, ApiError> {
    require_admin(&state, &user)?;
    let items = list_restricted_accounts(&state.db, 100).await?;
    Ok(no_store_restriction_json(items))
}

pub(crate) async fn get_account_restriction(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(target_user_id): Path<String>,
) -> Result<Response, ApiError> {
    require_admin(&state, &user)?;
    let target_user_id = normalize_account_action_id(&target_user_id)?;
    let item = get_restriction_state(&state.db, &target_user_id).await?;
    Ok(no_store_restriction_json(item))
}

/// The account's own ban and its statement of reasons, or `null`. Nobody else
/// can read it here; the operator sees it through the admin routes.
pub(crate) async fn get_own_account_restriction(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
) -> Result<Response, ApiError> {
    let restriction = own_restriction_statement(&state.db, &user.0).await?;
    Ok(no_store_restriction_json(
        serde_json::json!({ "restriction": restriction }),
    ))
}

pub(crate) fn normalize_restriction_reason(raw: &str) -> Result<String, ApiError> {
    let value = raw.trim();
    if value.is_empty()
        || value.chars().count() > MAX_RESTRICTION_REASON_CHARS
        || value.chars().any(char::is_control)
    {
        return Err(ApiError::BadRequest(
            "Powód musi mieć 1-240 znaków i jedną linię.".into(),
        ));
    }
    Ok(value.to_owned())
}

fn normalize_account_action_id(raw: &str) -> Result<String, ApiError> {
    let value = raw.trim();
    if value.is_empty() || value.chars().count() > 128 || value.chars().any(char::is_control) {
        return Err(ApiError::BadRequest("Nieprawidłowy identyfikator.".into()));
    }
    Ok(value.to_owned())
}

fn no_store_restriction_json(value: impl Serialize) -> Response {
    let mut response = Json(value).into_response();
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response.headers_mut().insert(
        header::X_CONTENT_TYPE_OPTIONS,
        HeaderValue::from_static("nosniff"),
    );
    response
}
