use super::duplicate_submit::{SubmitFingerprint, duplicate_submit_cutoff};
use super::spot_creation::{PreparedSpot, SpotSubmissionOutcome, SpotTiming, prepare_spot};
use crate::*;

pub(crate) const MAX_SCHEDULE_AHEAD_DAYS: i64 = 31;
const MIN_SCHEDULE_AHEAD_SECONDS: i64 = 60;
pub(crate) const PERSONAL_SCHEDULED_SPOT_LIMIT: i64 = 5;
pub(crate) const OFFICIAL_SCHEDULED_SPOT_LIMIT: i64 = 20;

const SCHEDULED_SPOT_COLUMNS: &str =
    "id, latitude, longitude, caption, topics, is_meetup, meetup_at, meetup_starts_at,
    image_url, media_kind, media_url, media_mime, is_anonymous, visibility, ttl_hours,
    publish_at, created_at, extra_pictures,
    (hold_state IS NOT NULL AND hold_state <> 'released') AS awaiting_check";

/// A post the author sees in their own list until its publish time.
#[derive(Clone, Debug, FromRow, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ScheduledSpot {
    pub(crate) id: String,
    pub(crate) latitude: f64,
    pub(crate) longitude: f64,
    pub(crate) caption: String,
    pub(crate) topics: String,
    pub(crate) is_meetup: bool,
    pub(crate) meetup_at: Option<String>,
    pub(crate) meetup_starts_at: Option<DateTime<Utc>>,
    pub(crate) image_url: Option<String>,
    pub(crate) media_kind: Option<String>,
    pub(crate) media_url: Option<String>,
    pub(crate) media_mime: Option<String>,
    #[sqlx(skip)]
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) image_small_url: Option<String>,
    pub(crate) is_anonymous: bool,
    pub(crate) visibility: String,
    pub(crate) ttl_hours: i64,
    pub(crate) publish_at: DateTime<Utc>,
    pub(crate) created_at: DateTime<Utc>,
    /// Anonymous and not read by the moderation judge yet: it publishes once
    /// the judge or a person lets it.
    #[serde(default)]
    pub(crate) awaiting_check: bool,
    #[serde(skip)]
    pub(crate) extra_pictures: StoredPictureList,
    #[sqlx(skip)]
    #[serde(default)]
    pub(crate) pictures: Vec<SpotPicture>,
}

pub(crate) fn scheduled_spot_limit_for(user_id: &str) -> i64 {
    if spot_quota_for(user_id) == OFFICIAL_SPOT_QUOTA {
        OFFICIAL_SCHEDULED_SPOT_LIMIT
    } else {
        PERSONAL_SCHEDULED_SPOT_LIMIT
    }
}

pub(crate) fn parse_publish_at(
    raw: Option<&str>,
    now: DateTime<Utc>,
) -> Result<DateTime<Utc>, ApiError> {
    let publish_at = raw
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .and_then(|value| DateTime::parse_from_rfc3339(value).ok())
        .map(|value| value.with_timezone(&Utc))
        .ok_or_else(|| ApiError::BadRequest("Podaj datę i godzinę publikacji.".into()))?;
    if publish_at < now + ChronoDuration::seconds(MIN_SCHEDULE_AHEAD_SECONDS) {
        return Err(ApiError::BadRequest(
            "Czas publikacji musi być co najmniej minutę w przyszłości.".into(),
        ));
    }
    if publish_at > now + ChronoDuration::days(MAX_SCHEDULE_AHEAD_DAYS) {
        return Err(ApiError::BadRequest(format!(
            "Wpis można zaplanować najwyżej {MAX_SCHEDULE_AHEAD_DAYS} dni do przodu."
        )));
    }
    Ok(publish_at)
}

/// The same post planned for another time is another post, and a planned one
/// is never a repeat of one published a moment ago.
pub(crate) fn scheduled_fingerprint(fingerprint: &str, publish_at: DateTime<Utc>) -> String {
    SubmitFingerprint::new("scheduled-spot")
        .text(fingerprint)
        .field(&publish_at.timestamp().to_le_bytes())
        .finish()
}

pub(crate) async fn find_scheduled_duplicate_id(
    executor: impl sqlx::PgExecutor<'_>,
    user_id: &str,
    fingerprint: &str,
) -> Result<Option<String>, ApiError> {
    sqlx::query_scalar(
        "SELECT id FROM scheduled_spots
         WHERE author_id = $1 AND submit_fingerprint = $2
         ORDER BY created_at DESC, id DESC
         LIMIT 1",
    )
    .bind(user_id)
    .bind(fingerprint)
    .fetch_optional(executor)
    .await
    .map_err(ApiError::internal)
}

pub(crate) async fn has_recent_scheduled_spot(
    db: &PgPool,
    user_id: &str,
    received_at: DateTime<Utc>,
) -> Result<bool, ApiError> {
    sqlx::query_scalar(
        "SELECT EXISTS(
            SELECT 1 FROM scheduled_spots WHERE author_id = $1 AND created_at >= $2
        )",
    )
    .bind(user_id)
    .bind(duplicate_submit_cutoff(received_at))
    .fetch_one(db)
    .await
    .map_err(ApiError::internal)
}

pub(crate) async fn schedule_spot(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    multipart: Multipart,
) -> Result<(StatusCode, Json<ScheduledSpot>), ApiError> {
    let prepared = match prepare_spot(&state, &user, multipart, SpotTiming::Scheduled).await? {
        SpotSubmissionOutcome::Duplicate(existing_id) => {
            let existing = load_scheduled_spot(&state, &user.0, &existing_id).await?;
            return Ok((StatusCode::OK, Json(existing)));
        }
        SpotSubmissionOutcome::Ready(prepared) => *prepared,
    };
    let held_since = prepared.awaiting_judge.then_some(prepared.received_at);
    let PreparedSpot {
        spot,
        ttl_hours,
        fingerprint,
        alerts,
        publish_at,
        ..
    } = prepared;
    let stored = match publish_at {
        Some(publish_at) => {
            store_scheduled_spot(
                &state.db,
                &ScheduledInsert {
                    spot: &spot,
                    ttl_hours,
                    fingerprint: &fingerprint,
                    alerts: &alerts,
                    publish_at,
                    held_since,
                },
            )
            .await
        }
        None => Err(ApiError::internal("A scheduled spot has no publish time")),
    };
    let (status, mut scheduled) = match stored {
        Ok(Stored::New(scheduled)) => {
            alerts.published();
            (StatusCode::CREATED, scheduled)
        }
        Ok(Stored::Existing(existing)) => {
            remove_new_spot_files(&spot).await;
            (StatusCode::OK, existing)
        }
        Err(error) => {
            remove_new_spot_files(&spot).await;
            return Err(error);
        }
    };
    sign_scheduled_media(&state, &mut scheduled);
    Ok((status, Json(scheduled)))
}

pub(crate) async fn remove_new_spot_files(spot: &Spot) {
    remove_spot_media_files(
        spot.image_url.as_deref(),
        spot.media_url.as_deref(),
        &spot.extra_pictures,
    )
    .await;
}

pub(crate) enum Stored {
    New(ScheduledSpot),
    Existing(ScheduledSpot),
}

pub(crate) struct ScheduledInsert<'a> {
    pub(crate) spot: &'a Spot,
    pub(crate) ttl_hours: i64,
    pub(crate) fingerprint: &'a str,
    pub(crate) alerts: &'a PendingAlertCases,
    pub(crate) publish_at: DateTime<Utc>,
    /// Set when the post waits for the moderation judge.
    pub(crate) held_since: Option<DateTime<Utc>>,
}

pub(crate) async fn store_scheduled_spot(
    db: &PgPool,
    insert: &ScheduledInsert<'_>,
) -> Result<Stored, ApiError> {
    let &ScheduledInsert {
        spot,
        ttl_hours,
        fingerprint,
        alerts,
        publish_at,
        held_since,
    } = insert;
    let mut transaction = db.begin().await.map_err(ApiError::internal)?;
    // One lock per author makes the count below and the insert one step.
    sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))")
        .bind(format!("bespotted-schedule:{}", spot.author_id))
        .execute(&mut *transaction)
        .await
        .map_err(ApiError::internal)?;
    if let Some(existing_id) =
        find_scheduled_duplicate_id(&mut *transaction, &spot.author_id, fingerprint).await?
    {
        let existing = sqlx::query_as::<_, ScheduledSpot>(&format!(
            "SELECT {SCHEDULED_SPOT_COLUMNS} FROM scheduled_spots WHERE id = $1"
        ))
        .bind(existing_id)
        .fetch_one(&mut *transaction)
        .await
        .map_err(ApiError::internal)?;
        return Ok(Stored::Existing(existing));
    }
    // A post sent to go live now and held for the judge is not a planned one.
    let waiting: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM scheduled_spots
         WHERE author_id = $1 AND NOT COALESCE(publish_at <= held_since, FALSE)",
    )
    .bind(&spot.author_id)
    .fetch_one(&mut *transaction)
    .await
    .map_err(ApiError::internal)?;
    let limit = scheduled_spot_limit_for(&spot.author_id);
    let planned = held_since.is_none_or(|since| publish_at > since);
    if planned && waiting >= limit {
        return Err(ApiError::Conflict(format!(
            "Możesz mieć najwyżej {limit} zaplanowanych wpisów naraz. Anuluj jeden albo poczekaj na publikację."
        )));
    }
    let (opened_ids, opened_at) = alerts.opened();
    let scheduled = sqlx::query_as::<_, ScheduledSpot>(&format!(
        "INSERT INTO scheduled_spots
            (id, author_id, latitude, longitude, caption, topics, is_meetup, meetup_at,
             image_url, media_kind, media_url, media_mime, is_anonymous, visibility,
             ttl_hours, submit_fingerprint, alert_case_ids, opened_alert_case_ids,
             opened_alert_cases_at, publish_at, created_at, meetup_starts_at, image_width,
             image_height, held_since, hold_state, extra_pictures)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19,
                 $20, $21, $22, $23, $24, $25,
                 CASE WHEN $25::timestamptz IS NULL THEN NULL ELSE 'awaiting_judge' END, $26)
         RETURNING {SCHEDULED_SPOT_COLUMNS}"
    ))
    .bind(&spot.id)
    .bind(&spot.author_id)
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
    .bind(&spot.visibility)
    .bind(ttl_hours)
    .bind(fingerprint)
    .bind(alerts.ids())
    .bind(opened_ids)
    .bind(opened_at)
    .bind(publish_at)
    .bind(spot.created_at)
    .bind(spot.meetup_starts_at)
    .bind(spot.image.image_width)
    .bind(spot.image.image_height)
    .bind(held_since)
    .bind(&spot.extra_pictures)
    .fetch_one(&mut *transaction)
    .await
    .map_err(ApiError::internal)?;
    transaction.commit().await.map_err(ApiError::internal)?;
    Ok(Stored::New(scheduled))
}

async fn load_scheduled_spot(
    state: &AppState,
    user_id: &str,
    id: &str,
) -> Result<ScheduledSpot, ApiError> {
    let mut scheduled = sqlx::query_as::<_, ScheduledSpot>(&format!(
        "SELECT {SCHEDULED_SPOT_COLUMNS} FROM scheduled_spots WHERE id = $1 AND author_id = $2"
    ))
    .bind(id)
    .bind(user_id)
    .fetch_optional(&state.db)
    .await
    .map_err(ApiError::internal)?
    .ok_or_else(|| ApiError::NotFound("Nie znaleziono zaplanowanego wpisu.".into()))?;
    sign_scheduled_media(state, &mut scheduled);
    Ok(scheduled)
}

pub(crate) async fn list_scheduled_spots(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
) -> Result<Json<Vec<ScheduledSpot>>, ApiError> {
    let mut scheduled = sqlx::query_as::<_, ScheduledSpot>(&format!(
        "SELECT {SCHEDULED_SPOT_COLUMNS} FROM scheduled_spots
         WHERE author_id = $1
         ORDER BY publish_at, id"
    ))
    .bind(&user.0)
    .fetch_all(&state.db)
    .await
    .map_err(ApiError::internal)?;
    for item in &mut scheduled {
        sign_scheduled_media(&state, item);
    }
    Ok(Json(scheduled))
}

/// What a planned post leaves behind when it is never published.
#[derive(FromRow)]
pub(crate) struct ScheduledLeftovers {
    pub(crate) image_url: Option<String>,
    pub(crate) media_url: Option<String>,
    pub(crate) extra_pictures: StoredPictureList,
    pub(crate) opened_alert_case_ids: Vec<String>,
    pub(crate) opened_alert_cases_at: Vec<DateTime<Utc>>,
}

impl ScheduledLeftovers {
    /// Removes the files and the model alerts that would point at nothing.
    pub(crate) async fn discard(&self, db: &PgPool) {
        remove_spot_media_files(
            self.image_url.as_deref(),
            self.media_url.as_deref(),
            &self.extra_pictures,
        )
        .await;
        remove_unjoined_model_alerts(db, &self.opened_alert_case_ids, &self.opened_alert_cases_at)
            .await;
    }
}

/// Open to a restricted account too: taking a planned post back harms no one.
pub(crate) async fn cancel_scheduled_spot(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(id): Path<String>,
) -> Result<StatusCode, ApiError> {
    let removed = sqlx::query_as::<_, ScheduledLeftovers>(
        "DELETE FROM scheduled_spots WHERE id = $1 AND author_id = $2
         RETURNING image_url, media_url, extra_pictures, opened_alert_case_ids,
                   opened_alert_cases_at",
    )
    .bind(&id)
    .bind(&user.0)
    .fetch_optional(&state.db)
    .await
    .map_err(ApiError::internal)?;
    let Some(leftovers) = removed else {
        return Err(ApiError::NotFound(
            "Nie znaleziono zaplanowanego wpisu.".into(),
        ));
    };
    leftovers.discard(&state.db).await;
    Ok(StatusCode::NO_CONTENT)
}

fn sign_scheduled_media(state: &AppState, scheduled: &mut ScheduledSpot) {
    scheduled.pictures = signed_spot_pictures(
        &state.media_url_signer,
        scheduled.image_url.as_deref(),
        scheduled.media_kind.as_deref(),
        (None, None),
        &scheduled.extra_pictures,
        None,
    );
    scheduled.image_small_url = sign_image_variant(
        &state.media_url_signer,
        scheduled.image_url.as_deref(),
        ImageVariant::Small,
        None,
    );
    for url in [&mut scheduled.image_url, &mut scheduled.media_url] {
        if let Some(raw) = url.as_deref() {
            *url = Some(state.media_url_signer.sign_url(raw));
        }
    }
}
