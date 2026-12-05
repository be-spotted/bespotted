use super::record_lab_audit;
use crate::*;

#[derive(Clone, Debug, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub(crate) struct LabSettings {
    pub(crate) notes_enabled: bool,
    pub(crate) watch_cases_enabled: bool,
    pub(crate) updated_by: Option<String>,
    pub(crate) updated_at: DateTime<Utc>,
}

#[derive(Clone, Debug, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub(crate) struct NotesVersion {
    pub(crate) id: i64,
    pub(crate) lines: sqlx::types::Json<Vec<String>>,
    pub(crate) status: String,
    pub(crate) previous_id: Option<i64>,
    pub(crate) eval_run_id: Option<String>,
    pub(crate) created_by: String,
    pub(crate) created_at: DateTime<Utc>,
    pub(crate) activated_by: Option<String>,
    pub(crate) activated_at: Option<DateTime<Utc>>,
}

const NOTES_COLUMNS: &str = "id, lines, status, previous_id, eval_run_id, created_by, created_at, activated_by, activated_at";

pub(crate) async fn lab_settings(db: &PgPool) -> Result<LabSettings, ApiError> {
    sqlx::query_as(
        "SELECT notes_enabled, watch_cases_enabled, updated_by, updated_at
         FROM moderation_lab_settings WHERE id",
    )
    .fetch_one(db)
    .await
    .map_err(ApiError::internal)
}

pub(crate) async fn update_settings(
    state: &AppState,
    actor: &str,
    notes_enabled: Option<bool>,
    watch_cases_enabled: Option<bool>,
) -> Result<LabSettings, ApiError> {
    let mut transaction = state.db.begin().await.map_err(ApiError::internal)?;
    let settings: LabSettings = sqlx::query_as(
        "UPDATE moderation_lab_settings
         SET notes_enabled = COALESCE($1, notes_enabled),
             watch_cases_enabled = COALESCE($2, watch_cases_enabled),
             updated_by = $3, updated_at = NOW()
         WHERE id
         RETURNING notes_enabled, watch_cases_enabled, updated_by, updated_at",
    )
    .bind(notes_enabled)
    .bind(watch_cases_enabled)
    .bind(actor)
    .fetch_one(&mut *transaction)
    .await
    .map_err(ApiError::internal)?;
    let details = serde_json::json!({
        "notesEnabled": notes_enabled,
        "watchCasesEnabled": watch_cases_enabled,
    });
    record_lab_audit(&mut *transaction, actor, "settings_update", None, details).await?;
    transaction.commit().await.map_err(ApiError::internal)?;
    refresh_active_notes(state).await?;
    Ok(settings)
}

pub(crate) async fn notes_with_status(
    db: &PgPool,
    status: &str,
) -> Result<Option<NotesVersion>, ApiError> {
    sqlx::query_as(&format!(
        "SELECT {NOTES_COLUMNS} FROM moderation_judge_notes WHERE status = $1"
    ))
    .bind(status)
    .fetch_optional(db)
    .await
    .map_err(ApiError::internal)
}

pub(crate) async fn list_notes_versions(db: &PgPool) -> Result<Vec<NotesVersion>, ApiError> {
    sqlx::query_as(&format!(
        "SELECT {NOTES_COLUMNS} FROM moderation_judge_notes
         WHERE status <> 'discarded'
         ORDER BY id DESC LIMIT 20"
    ))
    .fetch_all(db)
    .await
    .map_err(ApiError::internal)
}

/// The block the judge gets now: the active notes, unless switched off.
pub(crate) async fn active_notes_block(db: &PgPool) -> Result<Option<String>, ApiError> {
    if !lab_settings(db).await?.notes_enabled {
        return Ok(None);
    }
    Ok(notes_with_status(db, "active")
        .await?
        .and_then(|notes| render_notes(&notes.lines)))
}

pub(crate) async fn refresh_active_notes(state: &AppState) -> Result<(), ApiError> {
    let Some(judge) = state.moderation_judge.as_ref() else {
        return Ok(());
    };
    let block = active_notes_block(&state.db).await?;
    judge.set_notes(block.map(Arc::from));
    Ok(())
}

/// Cleans every line, or names the first one refused.
pub(crate) fn clean_note_lines(lines: &[String]) -> Result<Vec<String>, ApiError> {
    if lines.len() > MAX_JUDGE_NOTES {
        return Err(ApiError::BadRequest(format!(
            "Najwyżej {MAX_JUDGE_NOTES} notatek."
        )));
    }
    let mut cleaned: Vec<String> = Vec::new();
    for (index, line) in lines.iter().enumerate() {
        let line = sanitize_note(line)
            .map_err(|reason| ApiError::BadRequest(format!("Notatka {}: {reason}", index + 1)))?;
        if !cleaned.contains(&line) {
            cleaned.push(line);
        }
    }
    Ok(cleaned)
}

/// Saves the notes as the one draft, replacing an earlier draft. A draft never
/// reaches the judge until it is activated after an eval run.
pub(crate) async fn save_draft(
    db: &PgPool,
    actor: &str,
    lines: &[String],
) -> Result<NotesVersion, ApiError> {
    let lines = clean_note_lines(lines)?;
    let mut transaction = db.begin().await.map_err(ApiError::internal)?;
    sqlx::query("UPDATE moderation_judge_notes SET status = 'discarded' WHERE status = 'draft'")
        .execute(&mut *transaction)
        .await
        .map_err(ApiError::internal)?;
    let draft: NotesVersion = sqlx::query_as(&format!(
        "INSERT INTO moderation_judge_notes (lines, status, created_by)
         VALUES ($1, 'draft', $2)
         RETURNING {NOTES_COLUMNS}"
    ))
    .bind(sqlx::types::Json(&lines))
    .bind(actor)
    .fetch_one(&mut *transaction)
    .await
    .map_err(ApiError::internal)?;
    let id = draft.id.to_string();
    let details = serde_json::json!({"lines": lines});
    record_lab_audit(
        &mut *transaction,
        actor,
        "notes_draft_save",
        Some(&id),
        details,
    )
    .await?;
    transaction.commit().await.map_err(ApiError::internal)?;
    Ok(draft)
}

pub(crate) async fn discard_draft(db: &PgPool, actor: &str) -> Result<(), ApiError> {
    let mut transaction = db.begin().await.map_err(ApiError::internal)?;
    let discarded: Option<i64> = sqlx::query_scalar(
        "UPDATE moderation_judge_notes SET status = 'discarded'
         WHERE status = 'draft' RETURNING id",
    )
    .fetch_optional(&mut *transaction)
    .await
    .map_err(ApiError::internal)?;
    let id = discarded.ok_or_else(|| ApiError::NotFound("Nie ma szkicu notatek.".into()))?;
    record_lab_audit(
        &mut *transaction,
        actor,
        "notes_draft_discard",
        Some(&id.to_string()),
        Value::Null,
    )
    .await?;
    transaction.commit().await.map_err(ApiError::internal)
}

pub(crate) enum Activation {
    Activated(NotesVersion),
    /// Cases that pass with the active notes and fail with the draft, or cases
    /// the judge did not answer: the operator has to confirm them.
    NeedsConfirmation {
        regressions: Vec<Value>,
        unjudged: usize,
    },
}

/// Makes the draft the active notes, only after a finished eval of this draft.
pub(crate) async fn activate_draft(
    state: &AppState,
    actor: &str,
    run_id: &str,
    confirm_regressions: bool,
) -> Result<Activation, ApiError> {
    let draft = notes_with_status(&state.db, "draft")
        .await?
        .ok_or_else(|| ApiError::NotFound("Nie ma szkicu notatek.".into()))?;
    let check = super::eval_store::draft_check(&state.db, run_id, draft.id).await?;
    if (!check.regressions.is_empty() || check.unjudged > 0) && !confirm_regressions {
        return Ok(Activation::NeedsConfirmation {
            regressions: check.regressions,
            unjudged: check.unjudged,
        });
    }
    let mut transaction = state.db.begin().await.map_err(ApiError::internal)?;
    let previous: Option<i64> = sqlx::query_scalar(
        "UPDATE moderation_judge_notes SET status = 'retired'
         WHERE status = 'active' RETURNING id",
    )
    .fetch_optional(&mut *transaction)
    .await
    .map_err(ApiError::internal)?;
    let active: NotesVersion = sqlx::query_as(&format!(
        "UPDATE moderation_judge_notes
         SET status = 'active', previous_id = $2, eval_run_id = $3,
             activated_by = $4, activated_at = NOW()
         WHERE id = $1 AND status = 'draft'
         RETURNING {NOTES_COLUMNS}"
    ))
    .bind(draft.id)
    .bind(previous)
    .bind(run_id)
    .bind(actor)
    .fetch_one(&mut *transaction)
    .await
    .map_err(ApiError::internal)?;
    let details = serde_json::json!({
        "previousId": previous,
        "evalRunId": run_id,
        "confirmedRegressions": check.regressions.len(),
        "confirmedUnjudged": check.unjudged,
        "lines": active.lines.0,
    });
    let id = active.id.to_string();
    record_lab_audit(
        &mut *transaction,
        actor,
        "notes_activate",
        Some(&id),
        details,
    )
    .await?;
    transaction.commit().await.map_err(ApiError::internal)?;
    refresh_active_notes(state).await?;
    Ok(Activation::Activated(active))
}

/// One step back: the active notes retire and the version before them, or no
/// notes at all, becomes active again. Takes effect at once.
pub(crate) async fn restore_previous_notes(
    state: &AppState,
    actor: &str,
) -> Result<Option<NotesVersion>, ApiError> {
    let mut transaction = state.db.begin().await.map_err(ApiError::internal)?;
    let retired: Option<(i64, Option<i64>)> = sqlx::query_as(
        "UPDATE moderation_judge_notes SET status = 'retired'
         WHERE status = 'active' RETURNING id, previous_id",
    )
    .fetch_optional(&mut *transaction)
    .await
    .map_err(ApiError::internal)?;
    let (retired_id, previous_id) =
        retired.ok_or_else(|| ApiError::NotFound("Nie ma aktywnych notatek.".into()))?;
    let restored: Option<NotesVersion> = match previous_id {
        Some(previous_id) => Some(
            sqlx::query_as(&format!(
                "UPDATE moderation_judge_notes
                 SET status = 'active', activated_by = $2, activated_at = NOW()
                 WHERE id = $1
                 RETURNING {NOTES_COLUMNS}"
            ))
            .bind(previous_id)
            .bind(actor)
            .fetch_one(&mut *transaction)
            .await
            .map_err(ApiError::internal)?,
        ),
        None => None,
    };
    let details = serde_json::json!({"retiredId": retired_id, "restoredId": previous_id});
    let id = retired_id.to_string();
    record_lab_audit(
        &mut *transaction,
        actor,
        "notes_restore",
        Some(&id),
        details,
    )
    .await?;
    transaction.commit().await.map_err(ApiError::internal)?;
    refresh_active_notes(state).await?;
    Ok(restored)
}
