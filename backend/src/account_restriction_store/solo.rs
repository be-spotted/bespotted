use crate::*;

#[derive(Debug, FromRow)]
struct BanReportRow {
    id: String,
    status: String,
    reviewer_user_id: Option<String>,
    target_type: String,
    target_user_id: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SoloBanResult {
    pub(crate) proposal: AccountModerationActionItem,
    pub(crate) activation: AccountModerationActionItem,
}

#[derive(Debug, FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct RestrictedAccountItem {
    action_id: String,
    user_id: String,
    report_id: Option<String>,
    target_type: Option<String>,
    kind: String,
    reason: String,
    note: String,
    rule: Option<String>,
    legal_basis: Option<String>,
    restricted_at: DateTime<Utc>,
}

pub(crate) async fn solo_ban_account(
    db: &PgPool,
    report_id: &str,
    actor_user_id: &str,
    admin_user_ids: &HashSet<String>,
    decision: RestrictionDecision<'_>,
) -> Result<SoloBanResult, ApiError> {
    let note = decision.note;
    let mut tx = db.begin().await.map_err(ApiError::internal)?;
    let report = sqlx::query_as::<_, BanReportRow>(
        "SELECT report.id, report.status, report.reviewer_user_id, report.target_type,
                CASE report.target_type
                    WHEN 'user' THEN report.target_id
                    WHEN 'spot' THEN spot.author_id
                    WHEN 'reply' THEN reply.author_id
                END AS target_user_id
         FROM reports report
         LEFT JOIN spots spot
           ON report.target_type = 'spot' AND spot.id = report.target_id
         LEFT JOIN replies reply
           ON report.target_type = 'reply' AND reply.id = report.target_id
         WHERE report.id = $1
         FOR UPDATE OF report",
    )
    .bind(report_id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(ApiError::internal)?
    .ok_or_else(|| ApiError::NotFound("Nie znaleziono zgłoszenia.".into()))?;
    if report.status != "reviewing" || report.reviewer_user_id.as_deref() != Some(actor_user_id) {
        return Err(ApiError::Conflict(
            "Tylko recenzent, który przejął zgłoszenie w stanie reviewing, może zbanować konto."
                .into(),
        ));
    }
    let target_user_id = report.target_user_id.ok_or_else(|| {
        ApiError::Conflict(
            "Autor zgłoszonej treści nie istnieje, więc nie ma kogo zbanować.".into(),
        )
    })?;
    ensure_target_is_not_admin(admin_user_ids, &target_user_id)?;
    let (proposal_id, activation_id) = activate_solo_ban(
        &mut tx,
        &target_user_id,
        AccountActionOrigin::Report(&report.id),
        actor_user_id,
        decision,
    )
    .await?;
    if report.target_type == "user" {
        let updated = sqlx::query(
            "UPDATE reports
             SET status = 'actioned', reviewed_at = NOW(), reviewer_note = $2, updated_at = NOW()
             WHERE id = $1 AND status = 'reviewing'",
        )
        .bind(&report.id)
        .bind(note)
        .execute(&mut *tx)
        .await
        .map_err(ApiError::internal)?;
        if updated.rows_affected() != 1 {
            return Err(ApiError::Conflict("Zgłoszenie zmieniło stan.".into()));
        }
        notify_report_outcome(&mut tx, &report.id).await;
    }
    close_open_user_reports(&mut tx, &target_user_id, actor_user_id, note).await?;
    let proposal = fetch_account_action(&mut tx, &proposal_id).await?;
    let activation = fetch_account_action(&mut tx, &activation_id).await?;
    tx.commit().await.map_err(ApiError::internal)?;
    Ok(SoloBanResult {
        proposal,
        activation,
    })
}

/// One operator bans in one step: the proposal and its activation are written
/// together, which the database allows only under the solo ban setting.
pub(crate) async fn activate_solo_ban(
    tx: &mut sqlx::Transaction<'_, Postgres>,
    target_user_id: &str,
    origin: AccountActionOrigin<'_>,
    actor_user_id: &str,
    decision: RestrictionDecision<'_>,
) -> Result<(String, String), ApiError> {
    ensure_actor_is_not_target(actor_user_id, target_user_id)?;
    lock_account_moderation_state(tx, target_user_id).await?;
    ensure_known_account_for_moderation(tx, target_user_id).await?;
    let state = lock_state(tx, target_user_id).await?;
    if state.pending_restriction_action_id.is_some() || state.active_restriction_action_id.is_some()
    {
        return Err(ApiError::Conflict(
            "Konto ma już oczekującą lub aktywną akcję ograniczenia.".into(),
        ));
    }
    sqlx::query("SELECT set_config('bespotted.solo_restriction_ban', 'on', TRUE)")
        .execute(&mut **tx)
        .await
        .map_err(ApiError::internal)?;

    let proposal_id = Uuid::new_v4().to_string();
    insert_account_action(
        tx,
        &proposal_id,
        "propose_restriction",
        decision.kind.as_str(),
        target_user_id,
        origin,
        actor_user_id,
        decision.reason,
        decision.note,
        None,
        Some(decision.ground),
    )
    .await?;
    let activation_id = Uuid::new_v4().to_string();
    insert_account_action(
        tx,
        &activation_id,
        "activate_restriction",
        decision.kind.as_str(),
        target_user_id,
        origin,
        actor_user_id,
        decision.reason,
        decision.note,
        Some(&proposal_id),
        Some(decision.ground),
    )
    .await?;
    sqlx::query(
        "UPDATE user_account_states
         SET active_restriction_action_id = $2, updated_at = NOW()
         WHERE user_id = $1
           AND pending_restriction_action_id IS NULL
           AND active_restriction_action_id IS NULL",
    )
    .bind(target_user_id)
    .bind(&activation_id)
    .execute(&mut **tx)
    .await
    .map_err(ApiError::internal)?;
    notify_account_holder(tx, &activation_id).await;
    Ok((proposal_id, activation_id))
}

pub(crate) async fn list_restricted_accounts(
    db: &PgPool,
    limit: i64,
) -> Result<Vec<RestrictedAccountItem>, ApiError> {
    sqlx::query_as(
        "SELECT activation.id AS action_id, state.user_id, activation.report_id,
                COALESCE(report.target_type, activation.content_type) AS target_type,
                activation.restriction_kind AS kind, activation.reason, activation.note,
                activation.rule, activation.legal_basis,
                activation.created_at AS restricted_at
         FROM user_account_states state
         JOIN account_moderation_actions activation
           ON activation.id = state.active_restriction_action_id
         LEFT JOIN reports report ON report.id = activation.report_id
         ORDER BY activation.created_at DESC, activation.id DESC
         LIMIT $1",
    )
    .bind(limit)
    .fetch_all(db)
    .await
    .map_err(ApiError::internal)
}
