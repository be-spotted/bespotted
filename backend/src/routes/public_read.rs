use crate::*;

const PUBLIC_VIEWER_ID: &str = "__bespotted_public_guest__";

pub(crate) fn public_viewer() -> Extension<UserId> {
    Extension(UserId(PUBLIC_VIEWER_ID.to_owned()))
}

pub(crate) async fn list_public_hubs(
    State(state): State<AppState>,
    Query(query): Query<HubQuery>,
) -> Result<Json<Vec<HubSummary>>, ApiError> {
    list_hubs(State(state), public_viewer(), Query(query)).await
}

pub(crate) async fn list_public_spots(
    State(state): State<AppState>,
    Query(query): Query<SpotQuery>,
) -> Result<Json<Vec<Spot>>, ApiError> {
    list_spots(State(state), public_viewer(), Query(query)).await
}

pub(crate) async fn get_public_spot(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Spot>, ApiError> {
    get_spot(State(state), public_viewer(), Path(id)).await
}

pub(crate) async fn list_public_replies(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Query(query): Query<ReplyQuery>,
) -> Result<Json<Vec<Reply>>, ApiError> {
    list_replies(State(state), public_viewer(), Path(id), Query(query)).await
}

pub(crate) async fn list_public_top_replies(
    State(state): State<AppState>,
    Query(query): Query<TopReplyQuery>,
) -> Result<Json<Vec<Reply>>, ApiError> {
    list_top_replies(State(state), public_viewer(), Query(query)).await
}

pub(crate) async fn get_public_user_profile(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<UserProfile>, ApiError> {
    get_profile_view(&state, PUBLIC_VIEWER_ID, &id)
        .await
        .map(Json)
}

// A guest sees someone's profile as a signed-in stranger does: the same
// handlers and filters, with a viewer that follows nobody and is in no list.
pub(crate) async fn list_public_user_spots(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Query(query): Query<SpotQuery>,
) -> Result<Json<Vec<Spot>>, ApiError> {
    list_user_spots(State(state), public_viewer(), Path(id), Query(query)).await
}

pub(crate) async fn list_public_user_friends(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Query(query): Query<UserListQuery>,
) -> Result<Json<Vec<UserSummary>>, ApiError> {
    list_user_friends(State(state), public_viewer(), Path(id), Query(query)).await
}

pub(crate) async fn list_public_user_following(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Query(query): Query<UserListQuery>,
) -> Result<Json<Vec<UserSummary>>, ApiError> {
    list_user_following(State(state), public_viewer(), Path(id), Query(query)).await
}
