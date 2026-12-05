use super::duplicate_submit::*;
use super::mentions::*;
use super::spot_helpers::*;
use crate::*;

#[cfg(test)]
pub(crate) async fn persist_new_spot_once(
    state: &AppState,
    spot: &Spot,
    fingerprint: &str,
    received_at: DateTime<Utc>,
) -> Result<Option<String>, ApiError> {
    persist_new_spot_with_alerts(state, spot, fingerprint, received_at, &[]).await
}

/// Stores the spot and links the alert cases its text opened to it.
pub(crate) async fn persist_new_spot_with_alerts(
    state: &AppState,
    spot: &Spot,
    fingerprint: &str,
    received_at: DateTime<Utc>,
    alert_case_ids: &[String],
) -> Result<Option<String>, ApiError> {
    let result =
        persist_new_spot_transaction(state, spot, fingerprint, received_at, alert_case_ids).await;
    if !matches!(result, Ok(None)) {
        remove_spot_media_files(
            spot.image_url.as_deref(),
            spot.media_url.as_deref(),
            &spot.extra_pictures,
        )
        .await;
    }
    result
}

async fn persist_new_spot_transaction(
    state: &AppState,
    spot: &Spot,
    fingerprint: &str,
    received_at: DateTime<Utc>,
    alert_case_ids: &[String],
) -> Result<Option<String>, ApiError> {
    let mut transaction = state.db.begin().await.map_err(ApiError::internal)?;
    lock_duplicate_submit(&mut transaction, &spot.author_id, fingerprint).await?;
    if let Some(existing_id) =
        find_recent_duplicate_spot_id(&mut *transaction, &spot.author_id, fingerprint, received_at)
            .await?
    {
        return Ok(Some(existing_id));
    }
    write_new_spot(&mut transaction, spot, fingerprint, alert_case_ids).await?;
    transaction.commit().await.map_err(ApiError::internal)?;
    state.push.wake();
    Ok(None)
}

/// Every row a new spot needs, inside the caller's transaction.
pub(crate) async fn write_new_spot(
    transaction: &mut sqlx::Transaction<'_, Postgres>,
    spot: &Spot,
    fingerprint: &str,
    alert_case_ids: &[String],
) -> Result<(), ApiError> {
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, meetup_at,
             image_url, media_kind, media_url, media_mime, is_anonymous,
             author_id, author_name, author_avatar, created_at, expires_at, visibility,
             submit_fingerprint, meetup_starts_at, image_width, image_height, extra_pictures)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19,
                 $20, $21, $22, $23)",
    )
    .bind(&spot.id)
    .bind(spot.latitude)
    .bind(spot.longitude)
    .bind(&spot.caption)
    .bind(&spot.topics)
    .bind(spot.is_meetup)
    .bind(&spot.meetup_at)
    .bind(&spot.image_url)
    .bind(&spot.media_kind)
    .bind(&spot.media_url)
    .bind(&spot.media_mime)
    .bind(spot.is_anonymous)
    .bind(&spot.author_id)
    .bind(&spot.author_name)
    .bind(&spot.author_avatar)
    .bind(spot.created_at)
    .bind(spot.expires_at)
    .bind(&spot.visibility)
    .bind(fingerprint)
    .bind(spot.meetup_starts_at)
    .bind(spot.image.image_width)
    .bind(spot.image.image_height)
    .bind(&spot.extra_pictures)
    .execute(&mut **transaction)
    .await
    .map_err(map_account_write_error)?;
    write_spot_topics(transaction, &spot.id, &spot.topics)
        .await
        .map_err(ApiError::internal)?;
    create_notifications_for_spot(transaction, spot)
        .await
        .map_err(ApiError::internal)?;
    store_mentions(transaction, &spot.id, None, &spot.mentions).await?;
    let mentioned: Vec<String> = spot.mentions.iter().map(|m| m.user_id.clone()).collect();
    notify_mentioned(
        transaction,
        &spot.id,
        &spot.author_id,
        spot.is_anonymous,
        &mentioned,
        spot.created_at,
    )
    .await?;
    link_alert_cases(transaction, alert_case_ids, &spot.id).await?;
    Ok(())
}
