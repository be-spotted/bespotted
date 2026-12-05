use crate::moderation_action_store::*;
use crate::*;

/// The operator hides a spot or reply straight from the post view, with no
/// report or case behind it. Open reports on the same target close the same
/// way they do when a report is actioned.
pub(crate) async fn hide_target_directly(
    db: &PgPool,
    target_type: &str,
    target_id: &str,
    actor_user_id: &str,
    note: &str,
    notify_author: bool,
    ground: &HideGround,
) -> Result<ModerationActionItem, ApiError> {
    let mut transaction = db.begin().await.map_err(ApiError::internal)?;
    lock_unhidden_target(&mut transaction, target_type, target_id).await?;
    let action_id = Uuid::new_v4().to_string();
    insert_action(
        &mut transaction,
        NewModerationAction {
            id: &action_id,
            action_type: "hide_target",
            target_type,
            target_id,
            report_id: None,
            case_id: None,
            actor_user_id,
            note,
            related_action_id: None,
            author_notice_suppressed: !notify_author,
            ground: Some(ground),
            automated_detection: false,
        },
    )
    .await?;
    apply_hide(&mut transaction, target_type, target_id, &action_id).await?;
    notify_action_author(&mut transaction, &action_id).await;
    close_reports_covered_by_hide(
        &mut transaction,
        target_type,
        target_id,
        &action_id,
        actor_user_id,
        note,
    )
    .await?;
    let action = fetch_action(&mut transaction, &action_id).await?;
    transaction.commit().await.map_err(ApiError::internal)?;
    Ok(action)
}
