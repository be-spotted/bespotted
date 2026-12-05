use crate::*;

pub(crate) const ACCOUNT_RESTRICTED_KIND: &str = "account_restricted";
pub(crate) const ACCOUNT_RESTORED_KIND: &str = "account_restored";
pub(crate) const ACCOUNT_NOTICE_KINDS: [&str; 2] = [ACCOUNT_RESTRICTED_KIND, ACCOUNT_RESTORED_KIND];

/// DSA Art. 17 statement of reasons for the account's own active ban. Bans
/// recorded before the rule was stored have no rule and no facts: their
/// reason was written as an internal note, so it is not shown.
#[derive(Debug, FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AccountRestrictionStatement {
    pub(crate) reference: String,
    pub(crate) kind: String,
    pub(crate) restricted_at: DateTime<Utc>,
    pub(crate) rule: Option<String>,
    pub(crate) legal_basis: Option<String>,
    pub(crate) facts: Option<String>,
    pub(crate) automated_detection: bool,
}

impl AccountModerationActionItem {
    pub(crate) fn ground(&self) -> Option<HideGround> {
        self.rule.clone().map(|rule| HideGround {
            rule,
            legal_basis: self.legal_basis.clone(),
        })
    }
}

/// A shadowban is never returned: the account is not told about it.
pub(crate) async fn own_restriction_statement(
    db: &PgPool,
    user_id: &str,
) -> Result<Option<AccountRestrictionStatement>, ApiError> {
    sqlx::query_as(
        "SELECT activation.id AS reference, activation.restriction_kind AS kind,
                activation.created_at AS restricted_at, activation.rule,
                activation.legal_basis,
                CASE WHEN activation.rule IS NOT NULL THEN activation.reason END AS facts,
                activation.automated_detection
         FROM user_account_states state
         JOIN account_moderation_actions activation
           ON activation.id = state.active_restriction_action_id
         WHERE state.user_id = $1 AND activation.restriction_kind = 'ban'",
    )
    .bind(user_id)
    .fetch_optional(db)
    .await
    .map_err(ApiError::internal)
}

/// Tells the account holder that a ban started or was lifted, behind a
/// savepoint like the content notices, so a lost notice never undoes the
/// decision. A shadowban and its lifting send nothing.
pub(crate) async fn notify_account_holder(
    transaction: &mut sqlx::Transaction<'_, Postgres>,
    action_id: &str,
) {
    let result = insert_savepointed(
        transaction,
        &format!(
            "INSERT INTO notifications
                (id, user_id, actor_id, spot_id, kind, created_at, target_type, target_id)
             SELECT md5('account-action:' || action.id), owner.user_id, $2, NULL,
                    CASE action.action_type
                        WHEN 'activate_restriction' THEN '{ACCOUNT_RESTRICTED_KIND}'
                        ELSE '{ACCOUNT_RESTORED_KIND}'
                    END,
                    NOW(), 'account_action', action.id
             FROM account_moderation_actions action
             CROSS JOIN LATERAL (SELECT action.target_user_id AS user_id) owner
             WHERE action.id = $1 AND action.restriction_kind = 'ban'
               AND action.action_type IN ('activate_restriction', 'restore_account')
               AND {NOT_DELETED}
             ON CONFLICT (id) DO NOTHING"
        ),
        action_id,
    )
    .await;
    if let Err(error) = result {
        tracing::warn!(?error, action_id, "Could not create an account notice");
    }
}
