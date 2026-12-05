use crate::*;

pub(crate) const REPORT_OUTCOME_KIND: &str = "report_outcome";

/// DSA Art. 16(5): the reporter hears whether the reported content was acted
/// on. Runs in the review transaction behind a savepoint like the author
/// notices, so a lost notice never undoes the decision. The notice points at
/// the report only, so it names no author, also for an anonymous post. A
/// reporter that deleted the account gets nothing.
pub(crate) async fn notify_report_outcome(
    transaction: &mut sqlx::Transaction<'_, Postgres>,
    report_id: &str,
) {
    let result = insert_savepointed(
        transaction,
        &format!(
            "INSERT INTO notifications
                (id, user_id, actor_id, spot_id, kind, created_at, target_type, target_id)
             SELECT md5('report-outcome:' || report.id), owner.user_id, $2, NULL,
                    '{REPORT_OUTCOME_KIND}', NOW(), 'report', report.id
             FROM reports report
             CROSS JOIN LATERAL (SELECT report.reporter_user_id AS user_id) owner
             WHERE report.id = $1 AND report.status IN ('actioned', 'dismissed')
               AND report.reporter_user_id NOT LIKE 'deleted-reporter:%'
               AND {NOT_DELETED}
             ON CONFLICT (id) DO NOTHING"
        ),
        report_id,
    )
    .await;
    if let Err(error) = result {
        tracing::warn!(
            ?error,
            report_id,
            "Could not create a report outcome notice"
        );
    }
}
