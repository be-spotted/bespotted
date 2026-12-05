use crate::*;

pub(crate) async fn lock_unhidden_target(
    transaction: &mut sqlx::Transaction<'_, Postgres>,
    target_type: &str,
    target_id: &str,
) -> Result<(), ApiError> {
    let hidden_by = select_hidden_action(transaction, target_type, target_id).await?;
    match hidden_by {
        None => Err(ApiError::Conflict(
            "Cel zgłoszenia nie istnieje, więc nie wykonano akcji.".into(),
        )),
        Some(Some(_)) => Err(ApiError::Conflict(
            "Cel jest już ukryty; nie można zapisać drugiej pozornej akcji.".into(),
        )),
        Some(None) => Ok(()),
    }
}

pub(crate) async fn lock_hidden_target(
    transaction: &mut sqlx::Transaction<'_, Postgres>,
    target_type: &str,
    target_id: &str,
) -> Result<String, ApiError> {
    let hidden_by = select_hidden_action(transaction, target_type, target_id).await?;
    match hidden_by {
        None => Err(ApiError::NotFound("Nie znaleziono celu moderacji.".into())),
        Some(None) => Err(ApiError::Conflict("Cel nie jest ukryty.".into())),
        Some(Some(action_id)) => Ok(action_id),
    }
}

async fn select_hidden_action(
    transaction: &mut sqlx::Transaction<'_, Postgres>,
    target_type: &str,
    target_id: &str,
) -> Result<Option<Option<String>>, ApiError> {
    let query = match target_type {
        "spot" => "SELECT moderation_hidden_by_action_id FROM spots WHERE id = $1 FOR UPDATE",
        "reply" => "SELECT moderation_hidden_by_action_id FROM replies WHERE id = $1 FOR UPDATE",
        _ => {
            return Err(ApiError::Conflict(
                "Nieobsługiwany typ celu moderacji.".into(),
            ));
        }
    };
    sqlx::query_scalar(query)
        .bind(target_id)
        .fetch_optional(&mut **transaction)
        .await
        .map_err(ApiError::internal)
}

pub(crate) struct NewModerationAction<'a> {
    pub(crate) id: &'a str,
    pub(crate) action_type: &'a str,
    pub(crate) target_type: &'a str,
    pub(crate) target_id: &'a str,
    pub(crate) report_id: Option<&'a str>,
    pub(crate) case_id: Option<&'a str>,
    pub(crate) actor_user_id: &'a str,
    pub(crate) note: &'a str,
    pub(crate) related_action_id: Option<&'a str>,
    pub(crate) author_notice_suppressed: bool,
    /// Only a hide has a ground.
    pub(crate) ground: Option<&'a HideGround>,
    pub(crate) automated_detection: bool,
}

pub(crate) async fn insert_action(
    transaction: &mut sqlx::Transaction<'_, Postgres>,
    action: NewModerationAction<'_>,
) -> Result<(), ApiError> {
    sqlx::query(
        "INSERT INTO moderation_actions
            (id, action_type, target_type, target_id, report_id, case_id,
             actor_user_id, note, related_action_id, author_notice_suppressed,
             rule, legal_basis, automated_detection, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW())",
    )
    .bind(action.id)
    .bind(action.action_type)
    .bind(action.target_type)
    .bind(action.target_id)
    .bind(action.report_id)
    .bind(action.case_id)
    .bind(action.actor_user_id)
    .bind(action.note)
    .bind(action.related_action_id)
    .bind(action.author_notice_suppressed)
    .bind(action.ground.map(|ground| ground.rule.as_str()))
    .bind(
        action
            .ground
            .and_then(|ground| ground.legal_basis.as_deref()),
    )
    .bind(action.automated_detection)
    .execute(&mut **transaction)
    .await
    .map_err(ApiError::internal)?;
    Ok(())
}

pub(crate) async fn apply_hide(
    transaction: &mut sqlx::Transaction<'_, Postgres>,
    target_type: &str,
    target_id: &str,
    action_id: &str,
) -> Result<(), ApiError> {
    if target_type == "spot" {
        sqlx::query(
            "UPDATE spots
             SET moderation_hidden_at = NOW(), moderation_hidden_by_action_id = $2
             WHERE id = $1 AND moderation_hidden_at IS NULL",
        )
        .bind(target_id)
        .bind(action_id)
        .execute(&mut **transaction)
        .await
        .map_err(ApiError::internal)?;
        sqlx::query(
            "UPDATE replies
             SET moderation_hidden_at = NOW(), moderation_hidden_by_action_id = $2
             WHERE spot_id = $1 AND moderation_hidden_at IS NULL",
        )
        .bind(target_id)
        .bind(action_id)
        .execute(&mut **transaction)
        .await
        .map_err(ApiError::internal)?;
    } else {
        update_reply_subtree(transaction, target_id, action_id, true).await?;
    }
    Ok(())
}

/// Once a hide lands, open reports on anything it covered can no longer be
/// acted on, and closing them later would tell those reporters nothing was done.
pub(crate) async fn close_reports_covered_by_hide(
    transaction: &mut sqlx::Transaction<'_, Postgres>,
    target_type: &str,
    target_id: &str,
    hide_action_id: &str,
    actor_user_id: &str,
    note: &str,
) -> Result<(), ApiError> {
    let closed: Vec<String> = sqlx::query_scalar(
        "UPDATE reports
         SET status = 'actioned', reviewer_user_id = $3, reviewed_at = NOW(),
             reviewer_note = $4, updated_at = NOW()
         WHERE status IN ('pending', 'reviewing')
           AND ((target_type = $1 AND target_id = $2)
                OR (target_type = 'reply' AND target_id IN (
                    SELECT id FROM replies WHERE moderation_hidden_by_action_id = $5)))
         RETURNING id",
    )
    .bind(target_type)
    .bind(target_id)
    .bind(actor_user_id)
    .bind(note)
    .bind(hide_action_id)
    .fetch_all(&mut **transaction)
    .await
    .map_err(ApiError::internal)?;
    for report_id in &closed {
        notify_report_outcome(transaction, report_id).await;
    }
    Ok(())
}

pub(crate) async fn apply_restore(
    transaction: &mut sqlx::Transaction<'_, Postgres>,
    target_type: &str,
    target_id: &str,
    hide_action_id: &str,
) -> Result<(), ApiError> {
    if target_type == "spot" {
        sqlx::query(
            "UPDATE replies
             SET moderation_hidden_at = NULL, moderation_hidden_by_action_id = NULL
             WHERE spot_id = $1 AND moderation_hidden_by_action_id = $2",
        )
        .bind(target_id)
        .bind(hide_action_id)
        .execute(&mut **transaction)
        .await
        .map_err(ApiError::internal)?;
        sqlx::query(
            "UPDATE spots
             SET moderation_hidden_at = NULL, moderation_hidden_by_action_id = NULL
             WHERE id = $1 AND moderation_hidden_by_action_id = $2",
        )
        .bind(target_id)
        .bind(hide_action_id)
        .execute(&mut **transaction)
        .await
        .map_err(ApiError::internal)?;
    } else {
        update_reply_subtree(transaction, target_id, hide_action_id, false).await?;
    }
    Ok(())
}

async fn update_reply_subtree(
    transaction: &mut sqlx::Transaction<'_, Postgres>,
    target_id: &str,
    action_id: &str,
    hide: bool,
) -> Result<(), ApiError> {
    let statement = if hide {
        "WITH RECURSIVE subtree(id) AS (
            SELECT id FROM replies WHERE id = $1
            UNION
            SELECT child.id FROM replies child
            JOIN subtree parent ON child.parent_reply_id = parent.id
         )
         UPDATE replies
         SET moderation_hidden_at = NOW(), moderation_hidden_by_action_id = $2
         WHERE id IN (SELECT id FROM subtree) AND moderation_hidden_at IS NULL"
    } else {
        "WITH RECURSIVE subtree(id) AS (
            SELECT id FROM replies WHERE id = $1
            UNION
            SELECT child.id FROM replies child
            JOIN subtree parent ON child.parent_reply_id = parent.id
         )
         UPDATE replies
         SET moderation_hidden_at = NULL, moderation_hidden_by_action_id = NULL
         WHERE id IN (SELECT id FROM subtree) AND moderation_hidden_by_action_id = $2"
    };
    sqlx::query(statement)
        .bind(target_id)
        .bind(action_id)
        .execute(&mut **transaction)
        .await
        .map_err(ApiError::internal)?;
    Ok(())
}

pub(crate) async fn fetch_action(
    transaction: &mut sqlx::Transaction<'_, Postgres>,
    action_id: &str,
) -> Result<ModerationActionItem, ApiError> {
    sqlx::query_as(
        "SELECT id, action_type, target_type, target_id, report_id,
                actor_user_id, note, related_action_id, author_notice_suppressed, created_at
         FROM moderation_actions WHERE id = $1",
    )
    .bind(action_id)
    .fetch_one(&mut **transaction)
    .await
    .map_err(ApiError::internal)
}
