use crate::moderation_action_store::*;
use crate::*;

#[derive(Debug, FromRow)]
struct CaseTargetRow {
    subject_type: String,
    target_id: Option<String>,
    status: String,
}

/// The case stays the record of why: the hide action points at it, and the
/// case closes as confirmed with the same note.
pub(crate) async fn hide_case_target(
    db: &PgPool,
    case_id: &str,
    actor_user_id: &str,
    note: &str,
    notify_author: bool,
    ground: &HideGround,
) -> Result<ModerationCaseItem, ApiError> {
    let mut transaction = db.begin().await.map_err(ApiError::internal)?;
    let case = sqlx::query_as::<_, CaseTargetRow>(
        "SELECT subject_type, target_id, status
         FROM moderation_cases WHERE id = $1 FOR UPDATE",
    )
    .bind(case_id)
    .fetch_optional(&mut *transaction)
    .await
    .map_err(ApiError::internal)?
    .ok_or_else(|| ApiError::NotFound("Nie znaleziono sprawy.".into()))?;
    if case.status != "reviewing" {
        return Err(ApiError::Conflict(
            "Najpierw podejmij sprawę, potem ukryj treść.".into(),
        ));
    }
    let Some(target_id) = case
        .target_id
        .filter(|_| matches!(case.subject_type.as_str(), "spot" | "reply"))
    else {
        return Err(ApiError::Conflict(
            "Ta sprawa nie wskazuje opublikowanego wpisu ani komentarza.".into(),
        ));
    };

    lock_unhidden_target(&mut transaction, &case.subject_type, &target_id).await?;
    let action_id = Uuid::new_v4().to_string();
    insert_action(
        &mut transaction,
        NewModerationAction {
            id: &action_id,
            action_type: "hide_target",
            target_type: &case.subject_type,
            target_id: &target_id,
            report_id: None,
            case_id: Some(case_id),
            actor_user_id,
            note,
            related_action_id: None,
            author_notice_suppressed: !notify_author,
            ground: Some(ground),
            // The case is an automatic alert: a model, not a person, found it.
            automated_detection: true,
        },
    )
    .await?;
    apply_hide(&mut transaction, &case.subject_type, &target_id, &action_id).await?;
    notify_action_author(&mut transaction, &action_id).await;
    close_reports_covered_by_hide(
        &mut transaction,
        &case.subject_type,
        &target_id,
        &action_id,
        actor_user_id,
        note,
    )
    .await?;
    sqlx::query(
        "UPDATE moderation_cases
         SET status = 'confirmed', reviewer_user_id = $2, reviewer_note = $3,
             reviewed_at = NOW(), updated_at = NOW()
         WHERE id = $1",
    )
    .bind(case_id)
    .bind(actor_user_id)
    .bind(note)
    .execute(&mut *transaction)
    .await
    .map_err(ApiError::internal)?;
    let updated = fetch_moderation_case(&mut *transaction, case_id).await?;
    transaction.commit().await.map_err(ApiError::internal)?;
    Ok(updated)
}
