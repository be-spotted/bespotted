use crate::*;

mod direct;
mod kind;
mod solo;
mod statement;
pub(crate) use direct::*;
pub(crate) use kind::*;
pub(crate) use solo::*;
pub(crate) use statement::*;

#[derive(Clone, Debug, FromRow, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AccountModerationActionItem {
    pub(crate) id: String,
    pub(crate) action_type: String,
    pub(crate) target_user_id: String,
    pub(crate) report_id: Option<String>,
    pub(crate) content_type: Option<String>,
    pub(crate) content_id: Option<String>,
    pub(crate) actor_user_id: String,
    pub(crate) reason: String,
    pub(crate) note: String,
    pub(crate) related_action_id: Option<String>,
    pub(crate) restriction_kind: String,
    pub(crate) rule: Option<String>,
    pub(crate) legal_basis: Option<String>,
    pub(crate) automated_detection: bool,
    pub(crate) created_at: DateTime<Utc>,
}

const ACCOUNT_ACTION_COLUMNS: &str = "id, action_type, target_user_id, report_id, content_type,
                content_id, actor_user_id, reason, note, related_action_id, restriction_kind,
                rule, legal_basis, automated_detection, created_at";

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AccountRestrictionStateItem {
    pub(crate) user_id: String,
    pub(crate) status: String,
    pub(crate) pending_action_id: Option<String>,
    pub(crate) active_action_id: Option<String>,
    pub(crate) actions: Vec<AccountModerationActionItem>,
}

#[derive(Debug, FromRow)]
struct UserReportRow {
    id: String,
    target_user_id: String,
    status: String,
    reviewer_user_id: Option<String>,
}

#[derive(Debug, FromRow)]
pub(crate) struct AccountStateRow {
    pub(crate) pending_restriction_action_id: Option<String>,
    pub(crate) active_restriction_action_id: Option<String>,
}

pub(crate) async fn propose_restriction(
    db: &PgPool,
    report_id: &str,
    actor_user_id: &str,
    reason: &str,
    note: &str,
    ground: &HideGround,
) -> Result<AccountModerationActionItem, ApiError> {
    let mut tx = db.begin().await.map_err(ApiError::internal)?;
    let report = lock_user_report(&mut tx, report_id).await?;
    if report.status != "reviewing" || report.reviewer_user_id.as_deref() != Some(actor_user_id) {
        return Err(ApiError::Conflict(
            "Tylko recenzent, który przejął zgłoszenie w stanie reviewing, może złożyć propozycję."
                .into(),
        ));
    }
    ensure_actor_is_not_target(actor_user_id, &report.target_user_id)?;
    lock_account_moderation_state(&mut tx, &report.target_user_id).await?;
    ensure_known_account_for_moderation(&mut tx, &report.target_user_id).await?;
    let state = lock_state(&mut tx, &report.target_user_id).await?;
    if state.pending_restriction_action_id.is_some() || state.active_restriction_action_id.is_some()
    {
        return Err(ApiError::Conflict(
            "Konto ma już oczekującą lub aktywną akcję ograniczenia.".into(),
        ));
    }

    let action_id = Uuid::new_v4().to_string();
    insert_account_action(
        &mut tx,
        &action_id,
        "propose_restriction",
        RestrictionKind::Ban.as_str(),
        &report.target_user_id,
        AccountActionOrigin::Report(&report.id),
        actor_user_id,
        reason,
        note,
        None,
        Some(ground),
    )
    .await?;
    sqlx::query(
        "UPDATE user_account_states
         SET pending_restriction_action_id = $2, updated_at = NOW()
         WHERE user_id = $1
           AND pending_restriction_action_id IS NULL
           AND active_restriction_action_id IS NULL",
    )
    .bind(&report.target_user_id)
    .bind(&action_id)
    .execute(&mut *tx)
    .await
    .map_err(ApiError::internal)?;
    let action = fetch_account_action(&mut tx, &action_id).await?;
    tx.commit().await.map_err(ApiError::internal)?;
    Ok(action)
}

pub(crate) async fn resolve_restriction_proposal(
    db: &PgPool,
    proposal_id: &str,
    actor_user_id: &str,
    note: &str,
    approve: bool,
) -> Result<AccountModerationActionItem, ApiError> {
    let seed = fetch_account_action_from_pool(db, proposal_id).await?;
    if seed.action_type != "propose_restriction" {
        return Err(ApiError::Conflict(
            "Wskazana akcja nie jest propozycją.".into(),
        ));
    }
    let report_id = seed.report_id.clone().ok_or_else(|| {
        ApiError::Conflict("Propozycja nie wskazuje zgłoszenia użytkownika.".into())
    })?;
    let mut tx = db.begin().await.map_err(ApiError::internal)?;
    let report = lock_user_report(&mut tx, &report_id).await?;
    lock_account_moderation_state(&mut tx, &seed.target_user_id).await?;
    let proposal = fetch_account_action(&mut tx, proposal_id).await?;
    let state = lock_state(&mut tx, &proposal.target_user_id).await?;
    if report.status != "reviewing"
        || report.reviewer_user_id.as_deref() != Some(proposal.actor_user_id.as_str())
        || state.pending_restriction_action_id.as_deref() != Some(proposal_id)
        || state.active_restriction_action_id.is_some()
    {
        return Err(ApiError::Conflict(
            "Propozycja nie jest już oczekującą akcją dla tego zgłoszenia.".into(),
        ));
    }
    ensure_actor_is_not_target(actor_user_id, &proposal.target_user_id)?;
    if approve && actor_user_id == proposal.actor_user_id {
        return Err(ApiError::Conflict(
            "Aktywacja wymaga drugiego recenzenta z innym Clerk sub.".into(),
        ));
    }

    let action_type = if approve {
        "activate_restriction"
    } else {
        "cancel_restriction"
    };
    let action_id = Uuid::new_v4().to_string();
    let ground = proposal.ground();
    insert_account_action(
        &mut tx,
        &action_id,
        action_type,
        &proposal.restriction_kind,
        &proposal.target_user_id,
        proposal.origin(),
        actor_user_id,
        &proposal.reason,
        note,
        Some(&proposal.id),
        ground.as_ref().filter(|_| approve),
    )
    .await?;
    if approve {
        sqlx::query(
            "UPDATE user_account_states
             SET pending_restriction_action_id = NULL,
                 active_restriction_action_id = $2,
                 updated_at = NOW()
             WHERE user_id = $1 AND pending_restriction_action_id = $3",
        )
        .bind(&proposal.target_user_id)
        .bind(&action_id)
        .bind(&proposal.id)
        .execute(&mut *tx)
        .await
        .map_err(ApiError::internal)?;
        let report_update = sqlx::query(
            "UPDATE reports
             SET status = 'actioned', reviewer_user_id = $2, reviewed_at = NOW(),
                 reviewer_note = $3, updated_at = NOW()
             WHERE id = $1 AND status = 'reviewing'",
        )
        .bind(&report_id)
        .bind(actor_user_id)
        .bind(note)
        .execute(&mut *tx)
        .await
        .map_err(ApiError::internal)?;
        if report_update.rows_affected() != 1 {
            return Err(ApiError::Conflict("Zgłoszenie zmieniło stan.".into()));
        }
        notify_report_outcome(&mut tx, &report_id).await;
        notify_account_holder(&mut tx, &action_id).await;
        close_open_user_reports(&mut tx, &proposal.target_user_id, actor_user_id, note).await?;
    } else {
        sqlx::query(
            "UPDATE user_account_states
             SET pending_restriction_action_id = NULL, updated_at = NOW()
             WHERE user_id = $1 AND pending_restriction_action_id = $2",
        )
        .bind(&proposal.target_user_id)
        .bind(&proposal.id)
        .execute(&mut *tx)
        .await
        .map_err(ApiError::internal)?;
    }
    let action = fetch_account_action(&mut tx, &action_id).await?;
    tx.commit().await.map_err(ApiError::internal)?;
    Ok(action)
}

/// A restricted account cannot be restricted again, so other open reports on it
/// could otherwise only be dismissed, telling those reporters nothing was done.
pub(crate) async fn close_open_user_reports(
    tx: &mut sqlx::Transaction<'_, Postgres>,
    target_user_id: &str,
    actor_user_id: &str,
    note: &str,
) -> Result<(), ApiError> {
    let closed: Vec<String> = sqlx::query_scalar(
        "UPDATE reports
         SET status = 'actioned', reviewer_user_id = $2, reviewed_at = NOW(),
             reviewer_note = $3, updated_at = NOW()
         WHERE target_type = 'user' AND target_id = $1
           AND status IN ('pending', 'reviewing')
         RETURNING id",
    )
    .bind(target_user_id)
    .bind(actor_user_id)
    .bind(note)
    .fetch_all(&mut **tx)
    .await
    .map_err(ApiError::internal)?;
    for report_id in &closed {
        notify_report_outcome(tx, report_id).await;
    }
    Ok(())
}

pub(crate) async fn restore_restriction(
    db: &PgPool,
    target_user_id: &str,
    actor_user_id: &str,
    reason: &str,
    note: &str,
    require_independent_reviewer: bool,
) -> Result<AccountModerationActionItem, ApiError> {
    ensure_actor_is_not_target(actor_user_id, target_user_id)?;
    let mut tx = db.begin().await.map_err(ApiError::internal)?;
    lock_account_moderation_state(&mut tx, target_user_id).await?;
    let state = lock_state(&mut tx, target_user_id).await?;
    let active_id = state.active_restriction_action_id.ok_or_else(|| {
        ApiError::Conflict("Konto nie ma aktywnego ograniczenia do cofnięcia.".into())
    })?;
    if state.pending_restriction_action_id.is_some() {
        return Err(ApiError::Conflict(
            "Niespójny stan ograniczenia konta.".into(),
        ));
    }
    let activation = fetch_account_action(&mut tx, &active_id).await?;
    if activation.action_type != "activate_restriction"
        || activation.target_user_id != target_user_id
    {
        return Err(ApiError::Conflict("Niespójna aktywna akcja konta.".into()));
    }
    let proposal_id = activation.related_action_id.as_deref().ok_or_else(|| {
        ApiError::Conflict("Aktywacja nie wskazuje pierwotnej propozycji.".into())
    })?;
    let proposal = fetch_account_action(&mut tx, proposal_id).await?;
    if proposal.action_type != "propose_restriction"
        || proposal.target_user_id != target_user_id
        || proposal.report_id != activation.report_id
        || proposal.content_id != activation.content_id
    {
        return Err(ApiError::Conflict(
            "Niespójna pierwotna propozycja ograniczenia.".into(),
        ));
    }
    if require_independent_reviewer
        && (actor_user_id == activation.actor_user_id || actor_user_id == proposal.actor_user_id)
    {
        return Err(ApiError::Conflict(
            "Rollback wymaga niezależnego recenzenta, który nie proponował ani nie aktywował ograniczenia."
                .into(),
        ));
    }
    if !require_independent_reviewer {
        sqlx::query("SELECT set_config('bespotted.solo_restriction_restore', 'on', TRUE)")
            .execute(&mut *tx)
            .await
            .map_err(ApiError::internal)?;
    }
    let action_id = Uuid::new_v4().to_string();
    insert_account_action(
        &mut tx,
        &action_id,
        "restore_account",
        &activation.restriction_kind,
        target_user_id,
        activation.origin(),
        actor_user_id,
        reason,
        note,
        Some(&activation.id),
        None,
    )
    .await?;
    sqlx::query(
        "UPDATE user_account_states
         SET active_restriction_action_id = NULL, updated_at = NOW()
         WHERE user_id = $1 AND active_restriction_action_id = $2",
    )
    .bind(target_user_id)
    .bind(&activation.id)
    .execute(&mut *tx)
    .await
    .map_err(ApiError::internal)?;
    notify_account_holder(&mut tx, &action_id).await;
    let action = fetch_account_action(&mut tx, &action_id).await?;
    tx.commit().await.map_err(ApiError::internal)?;
    Ok(action)
}

pub(crate) async fn get_restriction_state(
    db: &PgPool,
    user_id: &str,
) -> Result<AccountRestrictionStateItem, ApiError> {
    let row = sqlx::query_as::<_, AccountStateRow>(
        "SELECT pending_restriction_action_id, active_restriction_action_id
         FROM user_account_states WHERE user_id = $1",
    )
    .bind(user_id)
    .fetch_optional(db)
    .await
    .map_err(ApiError::internal)?
    .ok_or_else(|| ApiError::NotFound("Nie znaleziono użytkownika.".into()))?;
    let actions = sqlx::query_as::<_, AccountModerationActionItem>(&format!(
        "SELECT {ACCOUNT_ACTION_COLUMNS}
         FROM account_moderation_actions
         WHERE target_user_id = $1 ORDER BY created_at ASC, id ASC"
    ))
    .bind(user_id)
    .fetch_all(db)
    .await
    .map_err(ApiError::internal)?;
    let status = if row.active_restriction_action_id.is_some() {
        "restricted"
    } else if row.pending_restriction_action_id.is_some() {
        "awaiting_second_review"
    } else {
        "unrestricted"
    };
    Ok(AccountRestrictionStateItem {
        user_id: user_id.to_owned(),
        status: status.into(),
        pending_action_id: row.pending_restriction_action_id,
        active_action_id: row.active_restriction_action_id,
        actions,
    })
}

async fn lock_user_report(
    tx: &mut sqlx::Transaction<'_, Postgres>,
    report_id: &str,
) -> Result<UserReportRow, ApiError> {
    let report = sqlx::query_as::<_, UserReportRow>(
        "SELECT id, target_id AS target_user_id, status, reviewer_user_id
         FROM reports WHERE id = $1 AND target_type = 'user' FOR UPDATE",
    )
    .bind(report_id)
    .fetch_optional(&mut **tx)
    .await
    .map_err(ApiError::internal)?;
    report.ok_or_else(|| ApiError::NotFound("Nie znaleziono zgłoszenia użytkownika.".into()))
}

pub(crate) async fn lock_state(
    tx: &mut sqlx::Transaction<'_, Postgres>,
    user_id: &str,
) -> Result<AccountStateRow, ApiError> {
    sqlx::query_as(
        "SELECT pending_restriction_action_id, active_restriction_action_id
         FROM user_account_states WHERE user_id = $1 FOR UPDATE",
    )
    .bind(user_id)
    .fetch_one(&mut **tx)
    .await
    .map_err(ApiError::internal)
}

#[allow(clippy::too_many_arguments)]
pub(crate) async fn insert_account_action(
    tx: &mut sqlx::Transaction<'_, Postgres>,
    id: &str,
    action_type: &str,
    restriction_kind: &str,
    target_user_id: &str,
    origin: AccountActionOrigin<'_>,
    actor_user_id: &str,
    reason: &str,
    note: &str,
    related_action_id: Option<&str>,
    ground: Option<&HideGround>,
) -> Result<(), ApiError> {
    let (report_id, content) = match origin {
        AccountActionOrigin::Report(report_id) => (Some(report_id), None),
        AccountActionOrigin::Content {
            target_type,
            target_id,
        } => (None, Some((target_type, target_id))),
    };
    sqlx::query(
        "INSERT INTO account_moderation_actions
            (id, action_type, target_user_id, report_id, content_type, content_id,
             actor_user_id, reason, note, related_action_id, restriction_kind,
             rule, legal_basis, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW())",
    )
    .bind(id)
    .bind(action_type)
    .bind(target_user_id)
    .bind(report_id)
    .bind(content.map(|(target_type, _)| target_type))
    .bind(content.map(|(_, target_id)| target_id))
    .bind(actor_user_id)
    .bind(reason)
    .bind(note)
    .bind(related_action_id)
    .bind(restriction_kind)
    .bind(ground.map(|ground| ground.rule.as_str()))
    .bind(ground.and_then(|ground| ground.legal_basis.as_deref()))
    .execute(&mut **tx)
    .await
    .map_err(ApiError::internal)?;
    Ok(())
}

pub(crate) async fn fetch_account_action(
    tx: &mut sqlx::Transaction<'_, Postgres>,
    action_id: &str,
) -> Result<AccountModerationActionItem, ApiError> {
    sqlx::query_as(&format!(
        "SELECT {ACCOUNT_ACTION_COLUMNS}
         FROM account_moderation_actions WHERE id = $1"
    ))
    .bind(action_id)
    .fetch_one(&mut **tx)
    .await
    .map_err(ApiError::internal)
}

async fn fetch_account_action_from_pool(
    db: &PgPool,
    action_id: &str,
) -> Result<AccountModerationActionItem, ApiError> {
    sqlx::query_as(&format!(
        "SELECT {ACCOUNT_ACTION_COLUMNS}
         FROM account_moderation_actions WHERE id = $1"
    ))
    .bind(action_id)
    .fetch_optional(db)
    .await
    .map_err(ApiError::internal)?
    .ok_or_else(|| ApiError::NotFound("Nie znaleziono akcji moderacyjnej konta.".into()))
}

pub(crate) fn ensure_actor_is_not_target(
    actor_user_id: &str,
    target_user_id: &str,
) -> Result<(), ApiError> {
    if actor_user_id == target_user_id {
        Err(ApiError::Conflict(
            "Moderator nie może działać na własnym koncie.".into(),
        ))
    } else {
        Ok(())
    }
}
