use crate::*;

pub(crate) const MODERATION_HIDDEN_KIND: &str = "moderation_hidden";
pub(crate) const MODERATION_RESTORED_KIND: &str = "moderation_restored";
pub(crate) const MODERATION_APPROVED_KIND: &str = "moderation_approved";
pub(crate) const MODERATION_KINDS: [&str; 4] = [
    MODERATION_HIDDEN_KIND,
    MODERATION_RESTORED_KIND,
    MODERATION_APPROVED_KIND,
    REPORT_OUTCOME_KIND,
];
const MODERATION_ACTOR: &str = "system";

/// Account notices go only to clients that ask for them: a released app
/// would show an unknown kind as a post from someone it follows.
pub(crate) fn moderation_notice_kinds(include_account: bool) -> Vec<String> {
    let account: &[&str] = if include_account {
        &ACCOUNT_NOTICE_KINDS
    } else {
        &[]
    };
    MODERATION_KINDS
        .iter()
        .chain(account)
        .map(|kind| kind.to_string())
        .collect()
}
const PREVIEW_CHARS: i32 = 120;
/// The most moderation notices a list returns and a mark-read touches, so
/// the two always cover the same rows. It equals the largest list `limit`.
pub(crate) const MODERATION_NOTICE_WINDOW: i64 = 80;
const NOTICE_LOCK_TIMEOUT: &str = "500ms";
pub(crate) const NOT_DELETED: &str =
    "NOT EXISTS (SELECT 1 FROM account_deletion_requests gone WHERE gone.user_id = owner.user_id)";

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ModerationNoticeInfo {
    pub(crate) target_type: Option<String>,
    pub(crate) spot_id: Option<String>,
    pub(crate) preview: Option<String>,
    pub(crate) reference: Option<String>,
    pub(crate) valid_until: Option<DateTime<Utc>>,
    pub(crate) can_retry: Option<bool>,
    pub(crate) same_post: Option<bool>,
    /// For a hide: the Terms rule, the legal basis of illegal content, and
    /// whether an automatic alert found the content.
    pub(crate) rule: Option<String>,
    pub(crate) legal_basis: Option<String>,
    pub(crate) automated_detection: Option<bool>,
    /// For a report outcome: `actioned` or `dismissed`.
    pub(crate) outcome: Option<String>,
    /// For an account ban: the statement of facts the operator wrote.
    pub(crate) facts: Option<String>,
}

/// Runs inside the moderation transaction behind a savepoint, so a failure
/// rolls back only the notice, never the hide or restore. One action id gives
/// one notice: the id is derived from it. Only the author of the direct target
/// is told; replies hidden as part of a hidden post or reply subtree are not.
/// A target deleted in the meantime has no author left to tell. A hide the
/// operator marked "do not notify" sends nothing, and neither does its restore,
/// since a restore notice would announce a hide the author never heard about.
pub(crate) async fn notify_action_author(
    transaction: &mut sqlx::Transaction<'_, Postgres>,
    action_id: &str,
) {
    let result = insert_savepointed(
        transaction,
        &format!(
            "INSERT INTO notifications
                (id, user_id, actor_id, spot_id, kind, created_at, target_type, target_id)
             SELECT md5('moderation:' || action.id), owner.user_id, $2, NULL,
                    CASE action.action_type
                        WHEN 'hide_target' THEN '{MODERATION_HIDDEN_KIND}'
                        ELSE '{MODERATION_RESTORED_KIND}'
                    END,
                    NOW(), action.target_type, action.target_id
             FROM moderation_actions action
             CROSS JOIN LATERAL (
                SELECT spot.author_id AS user_id FROM spots spot
                WHERE action.target_type = 'spot' AND spot.id = action.target_id
                UNION ALL
                SELECT reply.author_id FROM replies reply
                WHERE action.target_type = 'reply' AND reply.id = action.target_id
             ) owner
             WHERE action.id = $1 AND {NOT_DELETED}
               AND NOT action.author_notice_suppressed
               AND NOT COALESCE((
                   SELECT hide.author_notice_suppressed FROM moderation_actions hide
                   WHERE hide.id = action.related_action_id
               ), FALSE)
             ON CONFLICT (id) DO NOTHING"
        ),
        action_id,
    )
    .await;
    if let Err(error) = result {
        tracing::warn!(?error, action_id, "Could not create a moderation notice");
    }
}

/// An approved case is a bounded override for the account that attempted the
/// text. A restricted account cannot post, so telling it to try again would
/// mislead; it gets no notice.
pub(crate) async fn notify_case_approved(
    transaction: &mut sqlx::Transaction<'_, Postgres>,
    case_id: &str,
) {
    let result = insert_savepointed(
        transaction,
        &format!(
            "INSERT INTO notifications
                (id, user_id, actor_id, spot_id, kind, created_at, target_type, target_id)
             SELECT md5('moderation:' || moderation_case.id), owner.user_id, $2, NULL,
                    '{MODERATION_APPROVED_KIND}', NOW(), 'case', moderation_case.id
             FROM moderation_cases moderation_case
             CROSS JOIN LATERAL (SELECT moderation_case.actor_user_id AS user_id) owner
             WHERE moderation_case.id = $1 AND moderation_case.status = 'approved'
               AND moderation_case.actor_user_id NOT LIKE 'deleted-account:%'
               AND {NOT_DELETED}
               AND NOT bespotted_account_is_restricted(owner.user_id)
             ON CONFLICT (id) DO NOTHING"
        ),
        case_id,
    )
    .await;
    if let Err(error) = result {
        tracing::warn!(?error, case_id, "Could not create a moderation notice");
    }
}

/// The savepoint keeps a failed notice from aborting the moderation
/// transaction. A short lock timeout inside it means a row lock held by someone
/// else (for example a push subscription being rewritten) costs only the
/// notice, never a stalled moderation action.
pub(crate) async fn insert_savepointed(
    transaction: &mut sqlx::Transaction<'_, Postgres>,
    statement: &str,
    source_id: &str,
) -> Result<(), sqlx::Error> {
    let mut savepoint = sqlx::Acquire::begin(&mut **transaction).await?;
    let previous: String = sqlx::query_scalar("SELECT current_setting('lock_timeout')")
        .fetch_one(&mut *savepoint)
        .await?;
    sqlx::query("SELECT set_config('lock_timeout', $1, true)")
        .bind(NOTICE_LOCK_TIMEOUT)
        .execute(&mut *savepoint)
        .await?;
    sqlx::query(statement)
        .bind(source_id)
        .bind(MODERATION_ACTOR)
        .execute(&mut *savepoint)
        .await?;
    sqlx::query("SELECT set_config('lock_timeout', $1, true)")
        .bind(previous)
        .execute(&mut *savepoint)
        .await?;
    savepoint.commit().await
}

#[derive(Debug, FromRow)]
struct ModerationRow {
    id: String,
    kind: String,
    created_at: DateTime<Utc>,
    read_at: Option<DateTime<Utc>>,
    target_type: Option<String>,
    reference: Option<String>,
    visible_spot_id: Option<String>,
    preview: Option<String>,
    valid_until: Option<DateTime<Utc>>,
    can_retry: Option<bool>,
    same_post: Option<bool>,
    rule: Option<String>,
    legal_basis: Option<String>,
    automated_detection: Option<bool>,
    outcome: Option<String>,
    facts: Option<String>,
}

pub(crate) async fn list_moderation_notifications(
    db: &PgPool,
    user_id: &str,
    limit: i64,
    unread_only: bool,
    include_account: bool,
) -> Result<Vec<NotificationItem>, ApiError> {
    let rows = sqlx::query_as::<_, ModerationRow>(
        "SELECT n.id, n.kind, n.created_at, n.read_at,
                CASE WHEN n.target_type = 'case' THEN moderation_case.subject_type
                     WHEN n.target_type = 'report' THEN outcome_report.target_type
                     WHEN n.target_type = 'account_action' THEN 'account'
                     ELSE n.target_type END AS target_type,
                CASE WHEN n.target_type IN ('spot', 'reply', 'report') THEN n.target_id
                     WHEN account_ban.id IS NOT NULL THEN account_ban.id
                END AS reference,
                CASE WHEN n.kind = $5
                      AND post.id IS NOT NULL
                      AND post.moderation_hidden_at IS NULL
                      AND post.expires_at > NOW()
                      AND (target_reply.id IS NULL OR target_reply.moderation_hidden_at IS NULL)
                     THEN post.id
                END AS visible_spot_id,
                left(regexp_replace(
                    COALESCE(target_spot.caption, target_reply.body, moderation_case.content,
                             reported_spot.caption, reported_reply.body),
                    '\\s+', ' ', 'g'
                ), $6) AS preview,
                moderation_case.reviewed_at + make_interval(days => $7::int) AS valid_until,
                CASE
                    WHEN moderation_case.id IS NULL THEN NULL
                    WHEN moderation_case.subject_type IN ('spot', 'reply')
                         AND moderation_case.subject_id IS NOT NULL
                        THEN EXISTS (
                            SELECT 1 FROM spots retry_spot
                            WHERE retry_spot.id = moderation_case.subject_id
                              AND retry_spot.moderation_hidden_at IS NULL
                              AND retry_spot.expires_at > NOW()
                        )
                    ELSE TRUE
                END AS can_retry,
                CASE WHEN moderation_case.id IS NULL THEN NULL
                     ELSE moderation_case.subject_type IN ('spot', 'reply')
                          AND moderation_case.subject_id IS NOT NULL
                END AS same_post,
                COALESCE(hide.rule, account_ban.rule) AS rule,
                COALESCE(hide.legal_basis, account_ban.legal_basis) AS legal_basis,
                COALESCE(hide.automated_detection, account_ban.automated_detection)
                    AS automated_detection,
                outcome_report.status AS outcome,
                CASE WHEN account_ban.rule IS NOT NULL THEN account_ban.reason END AS facts
         FROM notifications n
         LEFT JOIN spots target_spot
           ON n.target_type = 'spot' AND target_spot.id = n.target_id
         LEFT JOIN replies target_reply
           ON n.target_type = 'reply' AND target_reply.id = n.target_id
         LEFT JOIN spots post
           ON post.id = COALESCE(target_spot.id, target_reply.spot_id)
         LEFT JOIN moderation_cases moderation_case
           ON n.target_type = 'case' AND moderation_case.id = n.target_id
         LEFT JOIN reports outcome_report
           ON n.target_type = 'report' AND outcome_report.id = n.target_id
         LEFT JOIN spots reported_spot
           ON outcome_report.target_type = 'spot' AND reported_spot.id = outcome_report.target_id
         LEFT JOIN replies reported_reply
           ON outcome_report.target_type = 'reply'
          AND reported_reply.id = outcome_report.target_id
         LEFT JOIN account_moderation_actions account_ban
           ON n.target_type = 'account_action' AND account_ban.id = n.target_id
          AND account_ban.action_type = 'activate_restriction'
         LEFT JOIN LATERAL (
            SELECT action.rule, action.legal_basis, action.automated_detection
            FROM moderation_actions action
            WHERE n.kind = $8 AND action.action_type = 'hide_target'
              AND action.target_type = n.target_type AND action.target_id = n.target_id
              AND md5('moderation:' || action.id) = n.id
            LIMIT 1
         ) hide ON TRUE
         WHERE n.user_id = $1 AND n.kind = ANY($2) AND n.spot_id IS NULL
           AND n.dismissed_at IS NULL AND (NOT $3 OR n.read_at IS NULL)
         ORDER BY n.created_at DESC LIMIT $4",
    )
    .bind(user_id)
    .bind(moderation_notice_kinds(include_account))
    .bind(unread_only)
    .bind(limit)
    .bind(MODERATION_RESTORED_KIND)
    .bind(PREVIEW_CHARS)
    .bind(APPROVED_OVERRIDE_DAYS as i32)
    .bind(MODERATION_HIDDEN_KIND)
    .fetch_all(db)
    .await
    .map_err(ApiError::internal)?;
    Ok(rows
        .into_iter()
        .map(|row| NotificationItem {
            id: row.id,
            kind: row.kind,
            actor_id: MODERATION_ACTOR.into(),
            actor_name: "Bespotted".into(),
            actor_avatar: None,
            actor_avatar_small_url: None,
            spot_id: None,
            created_at: row.created_at,
            read_at: row.read_at,
            spot: None,
            reply_preview: None,
            moderation: Some(ModerationNoticeInfo {
                target_type: row.target_type,
                spot_id: row.visible_spot_id,
                preview: row.preview.filter(|text| !text.trim().is_empty()),
                reference: row.reference,
                valid_until: row.valid_until,
                can_retry: row.can_retry,
                same_post: row.same_post,
                rule: row.rule,
                legal_basis: row.legal_basis,
                automated_detection: row.automated_detection,
                outcome: row.outcome,
                facts: row.facts,
            }),
        })
        .collect())
}
