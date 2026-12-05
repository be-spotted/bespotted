use super::scheduled_spots::{
    ScheduledInsert, Stored, remove_new_spot_files, store_scheduled_spot,
};
use super::spot_creation::PreparedSpot;
use crate::*;

/// Stores an anonymous post the moderation judge did not read where only its
/// author sees it, in their planned posts. It goes live once the judge or a
/// person lets it, timed from when it was sent.
pub(crate) async fn hold_spot_for_judge(
    state: &AppState,
    prepared: PreparedSpot,
) -> Result<(), ApiError> {
    let PreparedSpot {
        spot,
        ttl_hours,
        fingerprint,
        received_at,
        alerts,
        ..
    } = prepared;
    let stored = store_scheduled_spot(
        &state.db,
        &ScheduledInsert {
            spot: &spot,
            ttl_hours,
            fingerprint: &fingerprint,
            alerts: &alerts,
            publish_at: received_at,
            held_since: Some(received_at),
        },
    )
    .await;
    match stored {
        Ok(Stored::New(_)) => {
            alerts.published();
            tracing::info!("Anonymous spot waits for the moderation judge");
            Ok(())
        }
        Ok(Stored::Existing(_)) => {
            remove_new_spot_files(&spot).await;
            Ok(())
        }
        Err(error) => {
            remove_new_spot_files(&spot).await;
            Err(error)
        }
    }
}

/// The same post was sent before and still waits: sending it again says so
/// instead of refusing it as a repeat of a planned post.
pub(crate) async fn is_held_for_judge(
    db: &PgPool,
    user_id: &str,
    fingerprint: &str,
) -> Result<bool, ApiError> {
    sqlx::query_scalar(
        "SELECT EXISTS(
            SELECT 1 FROM scheduled_spots
            WHERE author_id = $1 AND submit_fingerprint = $2
              AND hold_state IN ('awaiting_judge', 'awaiting_person')
        )",
    )
    .bind(user_id)
    .bind(fingerprint)
    .fetch_one(db)
    .await
    .map_err(ApiError::internal)
}
