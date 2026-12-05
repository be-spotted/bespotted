use super::event_start::event_expires_at;
use super::mentions::resolve_caption_mentions;
use super::scheduled_spots::ScheduledLeftovers;
use crate::*;

const PUBLISH_INTERVAL_SECONDS: u64 = 15;
const PUBLISH_BATCH_SIZE: usize = 50;

#[derive(FromRow)]
struct DueSpot {
    id: String,
    author_id: String,
    latitude: f64,
    longitude: f64,
    caption: String,
    topics: String,
    is_meetup: bool,
    meetup_at: Option<String>,
    meetup_starts_at: Option<DateTime<Utc>>,
    image_url: Option<String>,
    media_kind: Option<String>,
    media_url: Option<String>,
    media_mime: Option<String>,
    image_width: Option<i32>,
    image_height: Option<i32>,
    extra_pictures: StoredPictureList,
    is_anonymous: bool,
    visibility: String,
    ttl_hours: i64,
    submit_fingerprint: String,
    alert_case_ids: Vec<String>,
    opened_alert_case_ids: Vec<String>,
    opened_alert_cases_at: Vec<DateTime<Utc>>,
    publish_at: DateTime<Utc>,
    held_since: Option<DateTime<Utc>>,
}

#[derive(Debug, Default, PartialEq, Eq)]
pub(crate) struct ScheduledPublishStats {
    pub(crate) published: usize,
    pub(crate) dropped: usize,
    pub(crate) failed: usize,
}

pub(crate) fn spawn_scheduled_spot_worker(state: AppState) {
    tokio::spawn(async move {
        let mut interval = tokio::time::interval(StdDuration::from_secs(PUBLISH_INTERVAL_SECONDS));
        loop {
            interval.tick().await;
            match publish_due_scheduled_spots(&state).await {
                Ok(stats) if stats.failed > 0 => {
                    tracing::error!(
                        failed = stats.failed,
                        "Scheduled spots could not be published; they are retried"
                    );
                }
                Ok(_) => {}
                Err(error) => tracing::error!(?error, "Scheduled spot worker failed"),
            }
        }
    });
}

/// Turns every planned post whose time has come into a real spot. A post that
/// fails waits one more minute per failure and goes behind the others, so a bad
/// row can neither hold them back nor fill the log.
pub(crate) async fn publish_due_scheduled_spots(
    state: &AppState,
) -> Result<ScheduledPublishStats, ApiError> {
    let mut stats = ScheduledPublishStats::default();
    // The publishing switch pauses planned posts too; they go out once it is back on.
    if !state.runtime_features.spot_creation_enabled {
        return Ok(stats);
    }
    let mut handled_ids: Vec<String> = Vec::new();
    for _ in 0..PUBLISH_BATCH_SIZE {
        let candidate: Option<(String, String)> = sqlx::query_as(
            "SELECT id, author_id FROM scheduled_spots
             WHERE publish_at + make_interval(mins => publish_attempts) <= NOW()
               AND (hold_state IS NULL OR hold_state = 'released')
               AND id <> ALL($1)
             ORDER BY publish_attempts, publish_at, id
             LIMIT 1",
        )
        .bind(&handled_ids)
        .fetch_optional(&state.db)
        .await
        .map_err(ApiError::internal)?;
        let Some((id, author_id)) = candidate else {
            break;
        };
        match publish_one(state, &id, &author_id).await {
            Ok(Outcome::Published) => stats.published += 1,
            Ok(Outcome::Dropped) => stats.dropped += 1,
            Ok(Outcome::Gone) => {}
            Err(error) => {
                tracing::error!(?error, "Could not publish a scheduled spot");
                stats.failed += 1;
                note_failed_attempt(&state.db, &id).await;
            }
        }
        handled_ids.push(id);
    }
    Ok(stats)
}

async fn note_failed_attempt(db: &PgPool, id: &str) {
    let result = sqlx::query(
        "UPDATE scheduled_spots SET publish_attempts = publish_attempts + 1 WHERE id = $1",
    )
    .bind(id)
    .execute(db)
    .await;
    if let Err(error) = result {
        tracing::warn!(?error, "Could not count a failed scheduled publish");
    }
}

enum Outcome {
    Published,
    /// Its author is gone or restricted, or a held post's lifetime ended while
    /// it waited, so the post was removed unpublished.
    Dropped,
    /// Cancelled, deleted with the account or taken by another worker meanwhile.
    Gone,
}

async fn publish_one(state: &AppState, id: &str, author_id: &str) -> Result<Outcome, ApiError> {
    let mut transaction = state.db.begin().await.map_err(ApiError::internal)?;
    // The account lock comes before the row, in the order account deletion and
    // the write guard on spots take them. Deleting the account or restricting it
    // then runs wholly before or wholly after this post is published.
    lock_account_moderation_state(&mut transaction, author_id).await?;
    let due = sqlx::query_as::<_, DueSpot>(
        "SELECT id, author_id, latitude, longitude, caption, topics, is_meetup, meetup_at,
                meetup_starts_at, image_url, media_kind, media_url, media_mime, image_width,
                image_height, extra_pictures, is_anonymous, visibility,
                ttl_hours, submit_fingerprint, alert_case_ids,
                opened_alert_case_ids, opened_alert_cases_at, publish_at, held_since
         FROM scheduled_spots
         WHERE id = $1 AND publish_at <= NOW()
           AND (hold_state IS NULL OR hold_state = 'released')
         FOR UPDATE SKIP LOCKED",
    )
    .bind(id)
    .fetch_optional(&mut *transaction)
    .await
    .map_err(ApiError::internal)?;
    let Some(due) = due else {
        return Ok(Outcome::Gone);
    };
    let author: Option<(String, Option<String>)> = sqlx::query_as(
        "SELECT display_name, avatar_url FROM user_profiles
         WHERE user_id = $1 AND NOT bespotted_account_is_restricted($1)",
    )
    .bind(&due.author_id)
    .fetch_optional(&mut *transaction)
    .await
    .map_err(ApiError::internal)?;
    sqlx::query("DELETE FROM scheduled_spots WHERE id = $1")
        .bind(&due.id)
        .execute(&mut *transaction)
        .await
        .map_err(ApiError::internal)?;
    // A post held for the moderation judge keeps the time it was meant to go
    // live, so its lifetime does not grow with the wait. One whose lifetime
    // ended meanwhile is not published.
    let published_at = match due.held_since {
        Some(_) => due.publish_at.min(Utc::now()),
        None => Utc::now(),
    };
    let expires_at = match due.meetup_starts_at {
        Some(starts_at) => event_expires_at(starts_at, published_at),
        None => published_at + ChronoDuration::hours(due.ttl_hours),
    };
    let author = author.filter(|_| expires_at > Utc::now());
    let Some((author_name, author_avatar)) = author else {
        transaction.commit().await.map_err(ApiError::internal)?;
        ScheduledLeftovers {
            image_url: due.image_url,
            media_url: due.media_url,
            extra_pictures: due.extra_pictures,
            opened_alert_case_ids: due.opened_alert_case_ids,
            opened_alert_cases_at: due.opened_alert_cases_at,
        }
        .discard(&state.db)
        .await;
        return Ok(Outcome::Dropped);
    };

    let mut spot = Spot {
        id: due.id,
        latitude: due.latitude,
        longitude: due.longitude,
        caption: due.caption,
        topics: due.topics,
        is_meetup: due.is_meetup,
        meetup_at: due.meetup_at,
        meetup_starts_at: due.meetup_starts_at,
        image_url: due.image_url,
        media_kind: due.media_kind,
        media_url: due.media_url,
        media_mime: due.media_mime,
        is_anonymous: due.is_anonymous,
        author_id: due.author_id,
        author_handle: String::new(),
        author_name,
        author_avatar,
        created_at: published_at,
        // An event's lifetime follows its start, even when the worker runs late.
        expires_at,
        visibility: due.visibility,
        mine: true,
        likes_count: 0,
        saves_count: 0,
        replies_count: 0,
        liked: false,
        saved: false,
        author_shadowed: false,
        mentions: Default::default(),
        image: SpotImageSizes {
            image_width: due.image_width,
            image_height: due.image_height,
            ..Default::default()
        },
        extra_pictures: due.extra_pictures,
        pictures: Vec::new(),
    };
    // Resolved now, not when the post was planned: a block or a changed tag
    // since then must count.
    spot.mentions.0 =
        resolve_caption_mentions(&state.db, &spot.author_id, &spot.caption, spot.is_anonymous)
            .await?;
    write_new_spot(
        &mut transaction,
        &spot,
        &due.submit_fingerprint,
        &due.alert_case_ids,
    )
    .await?;
    transaction.commit().await.map_err(ApiError::internal)?;
    state.push.wake();
    clear_user_response_cache(state, &spot.author_id).await;
    Ok(Outcome::Published)
}
