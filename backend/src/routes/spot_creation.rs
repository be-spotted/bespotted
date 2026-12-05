use super::duplicate_submit::*;
use super::event_start::*;
use super::held_spots::{hold_spot_for_judge, is_held_for_judge};
use super::mentions::resolve_caption_mentions;
use super::scheduled_spots::{
    find_scheduled_duplicate_id, has_recent_scheduled_spot, parse_publish_at, scheduled_fingerprint,
};
use super::spot_author::resolve_spot_author_identity;
use super::spot_form::{SpotForm, store_spot_media, validate_spot_media};
use super::spot_helpers::*;
use crate::*;

const SPOT_CREATE_ATTEMPT_ACTION: &str = "spot_create_attempt";

/// Whether an accepted post goes live at once or waits for its publish time.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum SpotTiming {
    Now,
    Scheduled,
}

/// A post that passed every check and has its media stored, not yet saved.
pub(crate) struct PreparedSpot {
    pub(crate) spot: Spot,
    pub(crate) ttl_hours: i64,
    pub(crate) fingerprint: String,
    pub(crate) received_at: DateTime<Utc>,
    pub(crate) alerts: PendingAlertCases,
    pub(crate) publish_at: Option<DateTime<Utc>>,
    /// Anonymous, and the judge did not read it: stored unpublished until it does.
    pub(crate) awaiting_judge: bool,
}

/// An anonymous post the judge did not read waits for it unpublished.
pub(crate) fn holds_for_judge(state: &AppState, is_anonymous: bool) -> bool {
    is_anonymous
        && state
            .moderation_judge
            .as_ref()
            .is_some_and(ModerationJudge::holds_anonymous)
}

/// The texts of a new post the moderation checks, in the order they are checked.
pub(crate) fn spot_moderation_texts<'a>(
    caption: &'a str,
    topics: &'a str,
    meetup_at: Option<&'a str>,
) -> [(Option<&'a str>, ModeratedField); 3] {
    [
        (Some(caption), ModeratedField::Caption),
        (
            Some(topics).filter(|t| !t.is_empty()),
            ModeratedField::Topics,
        ),
        (meetup_at, ModeratedField::MeetupAt),
    ]
}

pub(crate) enum SpotSubmissionOutcome {
    /// The same post was just sent: the id of the row that already holds it.
    Duplicate(String),
    Ready(Box<PreparedSpot>),
}

pub(crate) async fn create_spot(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    multipart: Multipart,
) -> Result<(StatusCode, Json<Spot>), ApiError> {
    let prepared = match prepare_spot(&state, &user, multipart, SpotTiming::Now).await? {
        SpotSubmissionOutcome::Duplicate(existing_id) => {
            return existing_spot_response(&state, &user, existing_id).await;
        }
        SpotSubmissionOutcome::Ready(prepared) => *prepared,
    };
    if prepared.awaiting_judge {
        hold_spot_for_judge(&state, prepared).await?;
        return Err(ApiError::ModerationAwaitingCheck);
    }
    let PreparedSpot {
        mut spot,
        fingerprint,
        received_at,
        alerts,
        ..
    } = prepared;
    spot.mentions.0 =
        resolve_caption_mentions(&state.db, &user.0, &spot.caption, spot.is_anonymous).await?;

    if let Some(existing_id) =
        persist_new_spot_with_alerts(&state, &spot, &fingerprint, received_at, &alerts.ids())
            .await?
    {
        return existing_spot_response(&state, &user, existing_id).await;
    }
    alerts.published();
    clear_user_response_cache(&state, &user.0).await;
    sign_spot_media(&state, &mut spot);
    anonymize_spot_author(&mut spot);

    Ok((StatusCode::CREATED, Json(spot)))
}

/// Everything a new post goes through before it is saved, shared by posts that
/// publish now and posts planned for later.
pub(crate) async fn prepare_spot(
    state: &AppState,
    user: &UserId,
    multipart: Multipart,
    timing: SpotTiming,
) -> Result<SpotSubmissionOutcome, ApiError> {
    require_feature_enabled(
        state.runtime_features.spot_creation_enabled,
        "Publikowanie jest chwilowo wstrzymane.",
    )?;
    require_account_unrestricted(&state.db, &user.0).await?;
    require_current_legal_acceptance(&state.db, &user.0).await?;
    let received_at = Utc::now();
    let quota = spot_quota_for(&user.0);
    if action_rate_limited(
        &state.db,
        &user.0,
        SPOT_CREATE_ACTION,
        quota.per_ten_minutes,
        ChronoDuration::minutes(10),
    )
    .await?
        && !recently_submitted(state, user, received_at, timing).await?
    {
        return Err(rate_limit_exceeded_error());
    }
    enforce_action_rate_limit(
        &state.db,
        &user.0,
        SPOT_CREATE_ATTEMPT_ACTION,
        quota.attempts_per_ten_minutes,
        ChronoDuration::minutes(10),
    )
    .await?;
    let SpotForm {
        latitude,
        longitude,
        caption,
        topics,
        is_meetup,
        mut meetup_at,
        meetup_starts_at,
        author_name,
        author_avatar,
        raw_media,
        ttl_hours,
        visibility,
        is_anonymous,
        media_digest,
        publish_at,
    } = within_upload_deadline(SpotForm::read(multipart)).await?;
    let publish_at = match timing {
        SpotTiming::Scheduled => Some(parse_publish_at(publish_at.as_deref(), received_at)?),
        SpotTiming::Now => None,
    };

    let latitude = latitude
        .filter(|v| (-90.0..=90.0).contains(v))
        .ok_or_else(|| ApiError::BadRequest("Nieprawidłowa szerokość".into()))?;
    let longitude = longitude
        .filter(|v| (-180.0..=180.0).contains(v))
        .ok_or_else(|| ApiError::BadRequest("Nieprawidłowa długość".into()))?;
    let caption = caption
        .map(|v| v.trim().to_owned())
        .filter(|v| !v.is_empty() && v.chars().count() <= 280)
        .ok_or_else(|| ApiError::BadRequest("Opis musi mieć 1-280 znaków".into()))?;

    let topics = validate_spot_topics(topics)?;
    if is_meetup && raw_media.is_empty() {
        return Err(event_media_required());
    }

    if is_meetup
        && meetup_at
            .as_ref()
            .is_none_or(|value| value.trim().is_empty())
    {
        meetup_at = None;
    }
    let meetup_at = meetup_at
        .as_ref()
        .map(|value| value.trim().to_owned())
        .filter(|value| !value.is_empty())
        .filter(|value| value.chars().count() <= 200);

    let live_at = publish_at.unwrap_or(received_at);
    let meetup_starts_at = if is_meetup {
        parse_event_start(meetup_starts_at.as_deref())?
    } else {
        None
    };
    if let Some(starts_at) = meetup_starts_at {
        validate_event_start(starts_at, live_at)?;
    }
    let ttl_hours = match meetup_starts_at {
        Some(starts_at) => event_ttl_hours(starts_at, live_at),
        None => parse_spot_ttl_hours(ttl_hours.as_deref())?,
    };
    let visibility = normalize_spot_visibility(visibility.as_deref())?;
    ensure_anonymous_spot_is_public(is_anonymous, &visibility)?;
    let (latitude, longitude) = if is_anonymous {
        (
            round_anonymous_coordinate(latitude),
            round_anonymous_coordinate(longitude),
        )
    } else {
        (latitude, longitude)
    };
    let fingerprint = SpotSubmission {
        latitude,
        longitude,
        caption: &caption,
        topics: &topics,
        is_meetup,
        meetup_at: meetup_at.as_deref(),
        is_anonymous,
        // An event's stored lifetime moves with the clock; its start time names it instead.
        ttl_hours: if meetup_starts_at.is_some() {
            0
        } else {
            ttl_hours
        },
        visibility: &visibility,
        media_digest: &media_digest,
    }
    .fingerprint();
    let fingerprint = match meetup_starts_at {
        Some(starts_at) => event_fingerprint(&fingerprint, starts_at),
        None => fingerprint,
    };
    let fingerprint = match publish_at {
        Some(publish_at) => scheduled_fingerprint(&fingerprint, publish_at),
        None => fingerprint,
    };
    if let Some(existing_id) =
        find_duplicate(state, user, &fingerprint, received_at, timing).await?
    {
        return Ok(SpotSubmissionOutcome::Duplicate(existing_id));
    }
    if timing == SpotTiming::Now && is_held_for_judge(&state.db, &user.0, &fingerprint).await? {
        return Err(ApiError::ModerationAwaitingCheck);
    }
    if let Err(error) = enforce_action_rate_limit(
        &state.db,
        &user.0,
        SPOT_CREATE_ACTION,
        quota.per_ten_minutes,
        ChronoDuration::minutes(10),
    )
    .await
    {
        return duplicate_or(state, user, &fingerprint, received_at, timing, error).await;
    }
    let media_upload = validate_spot_media(&state.media_processing_semaphore, raw_media).await?;

    let author = resolve_spot_author_identity(
        &state.db,
        &user.0,
        author_name.as_deref(),
        // Anyone can upload an image to Clerk, so with media checks on a submitted
        // avatar URL would publish an unchecked image.
        author_avatar
            .as_deref()
            .filter(|_| state.image_moderation.is_none()),
    )
    .await?;
    let author_name = author.display_name;
    let author_avatar = author.avatar_url;

    if let Err(error) = ensure_spot_human_pace(&state.db, &user.0, &caption).await {
        return duplicate_or(state, user, &fingerprint, received_at, timing, error).await;
    }
    let moderation_context = || ModerationAuditContext {
        actor_user_id: &user.0,
        subject_type: "spot",
        subject_id: None,
    };
    let hold_for_judge = holds_for_judge(state, is_anonymous);
    let mut alerts = PendingAlertCases::new(&state.db);
    let mut awaiting_judge = false;
    for (text, field) in spot_moderation_texts(&caption, &topics, meetup_at.as_deref()) {
        let Some(text) = text else { continue };
        if hold_for_judge {
            let checked =
                check_text_for_hold(state, moderation_context(), text, Some(field)).await?;
            awaiting_judge |= checked.judge_missed;
            alerts.add(checked.alert);
        } else {
            alerts.add(check_published_text(state, moderation_context(), text, Some(field)).await?);
        }
    }
    // A stored name was checked when it was saved. Checking it again on every
    // post would lock out a person whose surname trips a word rule.
    if author.profile_missing {
        check_user_text_content(
            state,
            ModerationAuditContext {
                actor_user_id: &user.0,
                subject_type: "profile",
                subject_id: Some(&user.0),
            },
            &author_name,
            Some(ModeratedField::Profile),
        )
        .await?;
        upsert_user_profile(&state.db, &user.0, &author_name, author_avatar.as_deref()).await?;
        forget_spot_cards_by_author(state, &user.0).await;
    }
    let (author_handle, _, _) = get_profile_identity_details(&state.db, &user.0).await?;
    let guard = MediaGuard::new(state, moderation_context());
    let (stored_media, extra_pictures) = store_spot_media(state, media_upload, &guard).await?;
    let image = SpotImageSizes::measured(stored_media.as_ref().and_then(|media| media.dimensions));
    let (image_url, media_kind, media_url, media_mime) = into_spot_media_fields(stored_media);

    let spot = Spot {
        id: Uuid::new_v4().to_string(),
        latitude,
        longitude,
        caption,
        topics,
        is_meetup,
        meetup_at,
        meetup_starts_at,
        image_url,
        media_kind,
        media_url,
        media_mime,
        is_anonymous,
        author_id: user.0.clone(),
        author_handle,
        author_name,
        author_avatar,
        created_at: Utc::now(),
        expires_at: match meetup_starts_at {
            Some(starts_at) => event_expires_at(starts_at, Utc::now()),
            None => Utc::now() + ChronoDuration::hours(ttl_hours),
        },
        visibility,
        mine: true,
        likes_count: 0,
        saves_count: 0,
        replies_count: 0,
        liked: false,
        saved: false,
        author_shadowed: false,
        mentions: Default::default(),
        image,
        extra_pictures: sqlx::types::Json(extra_pictures),
        pictures: Vec::new(),
    };

    Ok(SpotSubmissionOutcome::Ready(Box::new(PreparedSpot {
        spot,
        ttl_hours,
        fingerprint,
        received_at,
        alerts,
        publish_at,
        awaiting_judge,
    })))
}

async fn recently_submitted(
    state: &AppState,
    user: &UserId,
    received_at: DateTime<Utc>,
    timing: SpotTiming,
) -> Result<bool, ApiError> {
    match timing {
        SpotTiming::Now => has_recent_spot(&state.db, &user.0, received_at).await,
        SpotTiming::Scheduled => has_recent_scheduled_spot(&state.db, &user.0, received_at).await,
    }
}

async fn find_duplicate(
    state: &AppState,
    user: &UserId,
    fingerprint: &str,
    received_at: DateTime<Utc>,
    timing: SpotTiming,
) -> Result<Option<String>, ApiError> {
    match timing {
        SpotTiming::Now => {
            find_recent_duplicate_spot_id(&state.db, &user.0, fingerprint, received_at).await
        }
        SpotTiming::Scheduled => find_scheduled_duplicate_id(&state.db, &user.0, fingerprint).await,
    }
}

async fn existing_spot_response(
    state: &AppState,
    user: &UserId,
    spot_id: String,
) -> Result<(StatusCode, Json<Spot>), ApiError> {
    let Json(mut spot) =
        get_spot(State(state.clone()), Extension(user.clone()), Path(spot_id)).await?;
    anonymize_spot_author(&mut spot);
    Ok((StatusCode::OK, Json(spot)))
}

async fn duplicate_or(
    state: &AppState,
    user: &UserId,
    fingerprint: &str,
    received_at: DateTime<Utc>,
    timing: SpotTiming,
    error: ApiError,
) -> Result<SpotSubmissionOutcome, ApiError> {
    match find_duplicate(state, user, fingerprint, received_at, timing).await? {
        Some(existing_id) => Ok(SpotSubmissionOutcome::Duplicate(existing_id)),
        None => Err(error),
    }
}
