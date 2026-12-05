use crate::*;
use std::collections::HashSet;

/// What an account action starts from: a report, or the spot or reply the
/// operator banned its author for straight from the post view.
#[derive(Clone, Copy, Debug)]
pub(crate) enum AccountActionOrigin<'a> {
    Report(&'a str),
    Content {
        target_type: &'a str,
        target_id: &'a str,
    },
}

impl AccountModerationActionItem {
    pub(crate) fn origin(&self) -> AccountActionOrigin<'_> {
        match self.report_id.as_deref() {
            Some(report_id) => AccountActionOrigin::Report(report_id),
            None => AccountActionOrigin::Content {
                target_type: self.content_type.as_deref().unwrap_or_default(),
                target_id: self.content_id.as_deref().unwrap_or_default(),
            },
        }
    }
}

/// The author id stays on the server, so a ban from an anonymous post does not
/// tell the client who wrote it.
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ContentAuthorBanResult {
    pub(crate) activation_id: String,
    pub(crate) content_type: String,
    pub(crate) content_id: String,
    pub(crate) kind: String,
    pub(crate) reason: String,
    pub(crate) restricted_at: DateTime<Utc>,
}

pub(crate) async fn solo_ban_content_author(
    db: &PgPool,
    content_type: &str,
    content_id: &str,
    actor_user_id: &str,
    admin_user_ids: &HashSet<String>,
    decision: RestrictionDecision<'_>,
) -> Result<ContentAuthorBanResult, ApiError> {
    let mut tx = db.begin().await.map_err(ApiError::internal)?;
    let author_query = if content_type == "spot" {
        "SELECT author_id FROM spots WHERE id = $1"
    } else {
        "SELECT author_id FROM replies WHERE id = $1"
    };
    let target_user_id: String = sqlx::query_scalar(author_query)
        .bind(content_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(ApiError::internal)?
        .ok_or_else(|| ApiError::NotFound("Nie znaleziono wpisu ani komentarza.".into()))?;
    ensure_target_is_not_admin(admin_user_ids, &target_user_id)?;
    let (_, activation_id) = activate_solo_ban(
        &mut tx,
        &target_user_id,
        AccountActionOrigin::Content {
            target_type: content_type,
            target_id: content_id,
        },
        actor_user_id,
        decision,
    )
    .await?;
    close_open_user_reports(&mut tx, &target_user_id, actor_user_id, decision.note).await?;
    let activation = fetch_account_action(&mut tx, &activation_id).await?;
    tx.commit().await.map_err(ApiError::internal)?;
    Ok(ContentAuthorBanResult {
        activation_id: activation.id,
        content_type: content_type.to_owned(),
        content_id: content_id.to_owned(),
        kind: activation.restriction_kind,
        reason: activation.reason,
        restricted_at: activation.created_at,
    })
}
