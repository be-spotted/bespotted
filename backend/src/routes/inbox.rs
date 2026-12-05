//! One poll for both badges: the notification list and the message counts.
//! Every signed-in session asked for them separately, on two timers.
use super::direct_conversations::unread_conversation_counts;
use crate::*;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Inbox {
    pub(crate) notifications: Vec<NotificationItem>,
    // Missing while the operator keeps private messages off.
    pub(crate) messages: Option<InboxMessages>,
}

#[derive(Debug, Serialize)]
pub(crate) struct InboxMessages {
    pub(crate) unread: i64,
    pub(crate) requests: i64,
}

pub(crate) fn inbox_router() -> Router<AppState> {
    Router::new().route("/api/inbox", get(get_inbox))
}

pub(crate) async fn get_inbox(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Query(query): Query<NotificationQuery>,
) -> Result<Json<Inbox>, ApiError> {
    let messages = if state.runtime_features.direct_messages_enabled {
        let (unread, requests) = unread_conversation_counts(&state.db, &user.0).await?;
        Some(InboxMessages { unread, requests })
    } else {
        None
    };
    let Json(notifications) =
        list_notifications(State(state), Extension(user), Query(query)).await?;
    Ok(Json(Inbox {
        notifications,
        messages,
    }))
}
