use crate::*;

#[derive(Debug, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub(crate) struct LabAuditEntry {
    id: i64,
    actor_user_id: String,
    action: String,
    target_id: Option<String>,
    details: Value,
    created_at: DateTime<Utc>,
}

/// Appends one lab change to its append-only trail. Watch case texts are not
/// copied here: only which fields changed and a digest, so deleting a case
/// deletes the text.
pub(crate) async fn record_lab_audit<'e, E>(
    executor: E,
    actor: &str,
    action: &str,
    target_id: Option<&str>,
    details: Value,
) -> Result<(), ApiError>
where
    E: sqlx::Executor<'e, Database = Postgres>,
{
    sqlx::query(
        "INSERT INTO moderation_lab_audit (actor_user_id, action, target_id, details)
         VALUES ($1, $2, $3, $4)",
    )
    .bind(actor)
    .bind(action)
    .bind(target_id)
    .bind(details)
    .execute(executor)
    .await
    .map_err(ApiError::internal)?;
    Ok(())
}

pub(crate) async fn list_lab_audit(
    db: &PgPool,
    limit: i64,
) -> Result<Vec<LabAuditEntry>, ApiError> {
    sqlx::query_as(
        "SELECT id, actor_user_id, action, target_id, details, created_at
         FROM moderation_lab_audit
         ORDER BY created_at DESC, id DESC
         LIMIT $1",
    )
    .bind(limit.clamp(1, 200))
    .fetch_all(db)
    .await
    .map_err(ApiError::internal)
}
