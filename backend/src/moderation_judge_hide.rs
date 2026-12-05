use crate::moderation_action_store::*;
use crate::*;

/// The actor of a hide nobody clicked: the judge found the text after it was
/// published, while the PC was off.
const JUDGE_ACTOR: &str = "system";

/// The Terms rule the author's notice names for a judge verdict that holds.
const fn judge_rule(category: JudgeCategory) -> &'static str {
    match category {
        JudgeCategory::ChildSafety => "child_safety",
        JudgeCategory::SexualServices => "paid_sex",
        JudgeCategory::Drugs | JudgeCategory::IllegalGoods => "illegal_goods",
        JudgeCategory::Scam => "sexual_fraud_impersonation",
        JudgeCategory::Cheating => "academic_cheating",
        JudgeCategory::Gambling => "gambling",
        JudgeCategory::Privacy => "exposing_people",
        JudgeCategory::Misinformation => "health_misinformation",
        _ => "threats_harassment",
    }
}

/// Hides published posts the judge would have held at publication. The case
/// stays open: a person approves it, which restores the posts, or confirms it.
pub(crate) async fn hide_judged_targets(
    transaction: &mut sqlx::Transaction<'_, Postgres>,
    case_id: &str,
    target_type: &str,
    target_ids: &[String],
    category: JudgeCategory,
) -> Result<(), ApiError> {
    let ground = HideGround {
        rule: judge_rule(category).to_owned(),
        legal_basis: None,
    };
    let note = format!(
        "Automatyczne ukrycie po ocenie sędziego moderacji: {}",
        category.label()
    );
    // The case before its posts, the order an operator's decision locks them.
    sqlx::query("SELECT 1 FROM moderation_cases WHERE id = $1 FOR UPDATE")
        .bind(case_id)
        .execute(&mut **transaction)
        .await
        .map_err(ApiError::internal)?;
    for target_id in target_ids {
        match lock_unhidden_target(transaction, target_type, target_id).await {
            Ok(()) => {}
            // Deleted or hidden by a person since the backlog read it.
            Err(ApiError::Conflict(_)) => continue,
            Err(error) => return Err(error),
        }
        let action_id = Uuid::new_v4().to_string();
        insert_action(
            transaction,
            NewModerationAction {
                id: &action_id,
                action_type: "hide_target",
                target_type,
                target_id,
                report_id: None,
                case_id: Some(case_id),
                actor_user_id: JUDGE_ACTOR,
                note: &note,
                related_action_id: None,
                author_notice_suppressed: false,
                ground: Some(&ground),
                automated_detection: true,
            },
        )
        .await?;
        apply_hide(transaction, target_type, target_id, &action_id).await?;
        notify_action_author(transaction, &action_id).await;
        close_reports_covered_by_hide(
            transaction,
            target_type,
            target_id,
            &action_id,
            JUDGE_ACTOR,
            &note,
        )
        .await?;
    }
    Ok(())
}

/// Shows again what the judge hid for an approved case. True when the judge
/// hid a published post for it, also one a person restored since: that author
/// must not hear "approved, try again" about a post that was never refused.
pub(crate) async fn restore_judged_targets(
    transaction: &mut sqlx::Transaction<'_, Postgres>,
    case_id: &str,
    actor_user_id: &str,
    note: &str,
) -> Result<bool, ApiError> {
    let hides: Vec<(String, String, String)> = sqlx::query_as(
        "SELECT id, target_type, target_id FROM moderation_actions
         WHERE case_id = $1 AND action_type = 'hide_target' AND actor_user_id = $2
         ORDER BY created_at ASC, id ASC",
    )
    .bind(case_id)
    .bind(JUDGE_ACTOR)
    .fetch_all(&mut **transaction)
    .await
    .map_err(ApiError::internal)?;
    let judged = !hides.is_empty();
    for (hide_id, target_type, target_id) in hides {
        match lock_hidden_target(transaction, &target_type, &target_id).await {
            Ok(hidden_by) if hidden_by == hide_id => {}
            // Restored already, hidden again by a person, or deleted.
            Ok(_) | Err(ApiError::Conflict(_) | ApiError::NotFound(_)) => continue,
            Err(error) => return Err(error),
        }
        let restore_id = Uuid::new_v4().to_string();
        insert_action(
            transaction,
            NewModerationAction {
                id: &restore_id,
                action_type: "restore_target",
                target_type: &target_type,
                target_id: &target_id,
                report_id: None,
                case_id: None,
                actor_user_id,
                note,
                related_action_id: Some(&hide_id),
                author_notice_suppressed: false,
                ground: None,
                automated_detection: false,
            },
        )
        .await?;
        apply_restore(transaction, &target_type, &target_id, &hide_id).await?;
        notify_action_author(transaction, &restore_id).await;
    }
    Ok(judged)
}
