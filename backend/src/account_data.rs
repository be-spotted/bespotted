use crate::*;

pub(crate) struct UserOperatorExport {
    pub(crate) reports: Value,
    pub(crate) moderation_cases: Value,
    pub(crate) feedback: Value,
}

pub(crate) async fn export_user_operator_data(
    db: &PgPool,
    user_id: &str,
) -> Result<UserOperatorExport, ApiError> {
    let reports: Value = sqlx::query_scalar(
        "SELECT COALESCE(json_agg(row_to_json(r)), '[]'::json)
         FROM (
            SELECT id, target_type, target_id, reason, details, illegal,
                   good_faith_confirmed_at, status, created_at, reviewed_at, reviewer_note
            FROM reports
            WHERE reporter_user_id = $1
            ORDER BY created_at DESC
         ) r",
    )
    .bind(user_id)
    .fetch_one(db)
    .await
    .map_err(ApiError::internal)?;
    let moderation_cases: Value = sqlx::query_scalar(
        "SELECT COALESCE(json_agg(row_to_json(m)), '[]'::json)
         FROM (
            SELECT id, subject_type, subject_id, target_id, field, content, source,
                   status, created_at, reviewed_at, reviewer_note
            FROM moderation_cases
            WHERE actor_user_id = $1
            ORDER BY created_at DESC
         ) m",
    )
    .bind(user_id)
    .fetch_one(db)
    .await
    .map_err(ApiError::internal)?;
    let feedback: Value = sqlx::query_scalar(
        "SELECT COALESCE(json_agg(row_to_json(f)), '[]'::json)
         FROM (
            SELECT id, category, message, app_version, status, created_at,
                   reviewed_at, reviewer_note
            FROM feedback_items
            WHERE user_id = $1
            ORDER BY created_at DESC
         ) f",
    )
    .bind(user_id)
    .fetch_one(db)
    .await
    .map_err(ApiError::internal)?;
    Ok(UserOperatorExport {
        reports,
        moderation_cases,
        feedback,
    })
}

/// The account export: who the person talked to, what they wrote and how they
/// reacted. What the other person wrote is that person's data and stays out. A
/// conversation counts only when it holds a message the person can see, so the
/// export never shows what a shadowbanned sender wrote to them.
pub(crate) async fn export_user_messages(db: &PgPool, user_id: &str) -> Result<Value, ApiError> {
    sqlx::query_scalar(
        "SELECT json_build_object(
            'conversations', COALESCE((SELECT json_agg(row_to_json(c)) FROM (
                SELECT id,
                       CASE WHEN requester_id = $1 THEN recipient_id ELSE requester_id END
                           AS other_user_id,
                       requester_id = $1 AS started_by_me, accepted_at, created_at
                FROM direct_conversations
                WHERE (requester_id = $1 OR recipient_id = $1)
                  AND EXISTS (
                      SELECT 1 FROM direct_messages seen
                      WHERE seen.conversation_id = direct_conversations.id
                        AND (seen.sender_id = $1 OR seen.sender_id NOT IN (
                            SELECT user_id FROM bespotted_shadowed_accounts))
                  )
                ORDER BY created_at DESC
            ) c), '[]'::json),
            'sentMessages', COALESCE((SELECT json_agg(row_to_json(m)) FROM (
                SELECT id, conversation_id, body, spot_id, created_at
                FROM direct_messages
                WHERE sender_id = $1
                ORDER BY created_at DESC
            ) m), '[]'::json),
            'reactions', COALESCE((SELECT json_agg(row_to_json(r)) FROM (
                SELECT r.message_id, m.conversation_id, r.emoji, r.created_at
                FROM direct_message_reactions r
                JOIN direct_messages m ON m.id = r.message_id
                WHERE r.user_id = $1
                ORDER BY r.created_at DESC
            ) r), '[]'::json)
        )",
    )
    .bind(user_id)
    .fetch_one(db)
    .await
    .map_err(ApiError::internal)
}
