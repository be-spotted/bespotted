use super::event_start::*;
use super::mentions::*;
use super::spot_helpers::*;
use crate::*;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SpotUpdate {
    pub(crate) caption: String,
    pub(crate) topics: String,
    pub(crate) is_meetup: bool,
    pub(crate) meetup_at: Option<String>,
    /// Left out by older apps, which keeps the stored start. `null` removes it.
    #[serde(default, deserialize_with = "present")]
    pub(crate) meetup_starts_at: Option<Option<String>>,
    pub(crate) ttl_hours: Option<i64>,
    pub(crate) visibility: String,
}

pub(crate) async fn update_spot(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(id): Path<String>,
    Json(request): Json<SpotUpdate>,
) -> Result<Json<Spot>, ApiError> {
    require_account_unrestricted(&state.db, &user.0).await?;
    require_current_legal_acceptance(&state.db, &user.0).await?;
    let EditableSpot {
        is_anonymous,
        is_meetup: was_meetup,
        has_media,
        meetup_starts_at: stored_start,
        caption: stored_caption,
        topics: stored_topics,
        meetup_at: stored_meetup_at,
    } = ensure_owned_editable_spot(&state.db, &id, &user.0).await?;
    enforce_action_rate_limit(
        &state.db,
        &user.0,
        SPOT_UPDATE_ACTION,
        20,
        ChronoDuration::minutes(10),
    )
    .await?;

    let caption = request.caption.trim().to_owned();
    if caption.is_empty() || caption.chars().count() > 280 {
        return Err(ApiError::BadRequest("Opis musi mieć 1-280 znaków".into()));
    }
    ensure_human_text(&caption, "Opis spotu")?;

    let topics = validate_spot_topics(request.topics)?;
    if request.is_meetup && !was_meetup && !has_media {
        return Err(event_media_required());
    }
    let meetup_at = normalize_meetup_details(request.is_meetup, request.meetup_at)?;
    let now = Utc::now();
    let meetup_starts_at = match (request.is_meetup, &request.meetup_starts_at) {
        (false, _) => None,
        (true, None) => stored_start,
        (true, Some(raw)) => parse_event_start(raw.as_deref())?,
    };
    // A start that did not change keeps its lifetime, so an event that has
    // begun can still get a corrected caption.
    let new_start = meetup_starts_at.filter(|starts_at| Some(*starts_at) != stored_start);
    if let Some(starts_at) = new_start {
        validate_event_start(starts_at, now)?;
    }
    let ttl_hours = request
        .ttl_hours
        .filter(|_| meetup_starts_at.is_none())
        .map(|hours| parse_spot_ttl_hours(Some(&hours.to_string())))
        .transpose()?;
    let visibility = normalize_spot_visibility(Some(&request.visibility))?;
    ensure_anonymous_spot_is_public(is_anonymous, &visibility)?;

    let moderation_context = || ModerationAuditContext {
        actor_user_id: &user.0,
        subject_type: "spot",
        subject_id: Some(id.as_str()),
    };
    // A changed text of an anonymous post would go public unread by the judge,
    // so it waits until the judge answers. An unchanged one was handled when
    // it was first sent.
    let hold_for_judge = is_anonymous
        && state
            .moderation_judge
            .as_ref()
            .is_some_and(ModerationJudge::holds_anonymous);
    let mut alerts = PendingAlertCases::new(&state.db);
    let texts = [
        (
            Some(caption.as_str()),
            Some(stored_caption.as_str()),
            ModeratedField::Caption,
        ),
        (
            Some(topics.as_str()).filter(|t| !t.is_empty()),
            Some(stored_topics.as_str()),
            ModeratedField::Topics,
        ),
        (
            meetup_at.as_deref(),
            stored_meetup_at.as_deref(),
            ModeratedField::MeetupAt,
        ),
    ];
    for (text, stored, field) in texts {
        let Some(text) = text else { continue };
        if !hold_for_judge {
            alerts
                .add(check_published_text(&state, moderation_context(), text, Some(field)).await?);
            continue;
        }
        let checked = check_text_for_hold(&state, moderation_context(), text, Some(field)).await?;
        if checked.judge_missed && stored.map(str::trim) != Some(text.trim()) {
            return Err(ApiError::ModerationUnavailable);
        }
        alerts.add(checked.alert);
    }

    let mentions = resolve_caption_mentions(&state.db, &user.0, &caption, is_anonymous).await?;
    let expires_at = match new_start {
        Some(starts_at) => Some(event_expires_at(starts_at, now)),
        None => ttl_hours.map(|hours| now + ChronoDuration::hours(hours)),
    };
    let mut transaction = state.db.begin().await.map_err(ApiError::internal)?;
    let result = sqlx::query(
        "UPDATE spots
         SET caption = $1, topics = $2, is_meetup = $3, meetup_at = $4,
             expires_at = COALESCE($5, expires_at), visibility = $6, submit_fingerprint = NULL,
             meetup_starts_at = $9
         WHERE id = $7 AND author_id = $8 AND moderation_hidden_at IS NULL",
    )
    .bind(&caption)
    .bind(&topics)
    .bind(request.is_meetup)
    .bind(&meetup_at)
    .bind(expires_at)
    .bind(&visibility)
    .bind(&id)
    .bind(&user.0)
    .bind(meetup_starts_at)
    .execute(&mut *transaction)
    .await
    .map_err(map_account_write_error)?;
    if result.rows_affected() == 0 {
        return Err(ApiError::NotFound(
            "Nie znaleziono wpisu albo nie masz uprawnień do edycji.".into(),
        ));
    }
    write_spot_topics(&mut transaction, &id, &topics)
        .await
        .map_err(ApiError::internal)?;
    link_alert_cases(&mut transaction, &alerts.ids(), &id).await?;
    let added = replace_mentions(&mut transaction, &id, None, &mentions).await?;
    notify_mentioned(
        &mut transaction,
        &id,
        &user.0,
        is_anonymous,
        &added,
        Utc::now(),
    )
    .await?;
    let mut spot = fetch_updated_spot(&mut transaction, &id, &user.0).await?;
    transaction.commit().await.map_err(ApiError::internal)?;
    alerts.published();
    if !added.is_empty() {
        state.push.wake();
    }
    forget_spot_card(&state, &id).await;
    // A caption or visibility edit must reach every viewer's cached lists at once.
    clear_response_cache(&state).await;

    sign_spot_media(&state, &mut spot);
    Ok(Json(spot))
}

fn present<'de, D>(deserializer: D) -> Result<Option<Option<String>>, D::Error>
where
    D: serde::Deserializer<'de>,
{
    Option::<String>::deserialize(deserializer).map(Some)
}

#[derive(FromRow)]
struct EditableSpot {
    is_anonymous: bool,
    is_meetup: bool,
    has_media: bool,
    meetup_starts_at: Option<DateTime<Utc>>,
    caption: String,
    topics: String,
    meetup_at: Option<String>,
}

async fn ensure_owned_editable_spot(
    db: &PgPool,
    spot_id: &str,
    user_id: &str,
) -> Result<EditableSpot, ApiError> {
    sqlx::query_as(
        "SELECT is_anonymous, is_meetup,
                (image_url IS NOT NULL OR media_url IS NOT NULL) AS has_media, meetup_starts_at,
                caption, topics, meetup_at
         FROM spots
         WHERE id = $1 AND author_id = $2 AND moderation_hidden_at IS NULL",
    )
    .bind(spot_id)
    .bind(user_id)
    .fetch_optional(db)
    .await
    .map_err(ApiError::internal)?
    .ok_or_else(|| {
        ApiError::NotFound("Nie znaleziono wpisu albo nie masz uprawnień do edycji.".into())
    })
}

fn normalize_meetup_details(
    is_meetup: bool,
    value: Option<String>,
) -> Result<Option<String>, ApiError> {
    if !is_meetup {
        return Ok(None);
    }
    let value = value
        .map(|item| item.trim().to_owned())
        .filter(|item| !item.is_empty());
    if value
        .as_ref()
        .is_some_and(|item| item.chars().count() > 200)
    {
        return Err(ApiError::BadRequest(
            "Termin i miejsce mogą mieć maksymalnie 200 znaków.".into(),
        ));
    }
    Ok(value)
}

async fn fetch_updated_spot(
    transaction: &mut sqlx::Transaction<'_, Postgres>,
    spot_id: &str,
    user_id: &str,
) -> Result<Spot, ApiError> {
    sqlx::query_as::<_, Spot>(
        "SELECT
            s.id, s.latitude, s.longitude, s.caption, s.topics,
            s.is_meetup, s.meetup_at, s.meetup_starts_at, s.image_url, s.media_kind,
            s.media_url, s.media_mime, s.image_width, s.image_height, s.extra_pictures,
            s.is_anonymous,
            CASE WHEN s.is_anonymous THEN '' ELSE s.author_id END AS author_id,
            CASE WHEN s.is_anonymous THEN 'anonimowy' ELSE COALESCE(up.handle, 'u_' || substr(md5(s.author_id), 1, 18)) END AS author_handle,
            CASE WHEN s.is_anonymous THEN 'Anonimowy wpis' ELSE COALESCE(up.display_name, s.author_name) END AS author_name,
            CASE WHEN s.is_anonymous THEN NULL ELSE COALESCE(up.avatar_url, s.author_avatar) END AS author_avatar,
            s.created_at, s.expires_at, s.visibility, TRUE AS mine,
            (SELECT COUNT(*) FROM likes l WHERE l.spot_id = s.id
                AND l.user_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)) AS likes_count,
            (SELECT COUNT(*) FROM spot_saves ss WHERE ss.spot_id = s.id
                AND ss.user_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)) AS saves_count,
            (SELECT COUNT(*) FROM replies r WHERE r.spot_id = s.id
                AND r.moderation_hidden_at IS NULL
                AND r.author_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
                AND r.author_id NOT IN (
                    SELECT user_id FROM bespotted_shadowed_accounts WHERE user_id <> $2
                )) AS replies_count,
            EXISTS(SELECT 1 FROM likes l WHERE l.spot_id = s.id AND l.user_id = $2) AS liked,
            EXISTS(SELECT 1 FROM spot_saves ss WHERE ss.spot_id = s.id AND ss.user_id = $2) AS saved,
            FALSE AS author_shadowed,
            bespotted_mentions_json(s.id, $2) AS mentions
         FROM spots s
         LEFT JOIN user_profiles up ON up.user_id = s.author_id
         WHERE s.id = $1 AND s.author_id = $2",
    )
    .bind(spot_id)
    .bind(user_id)
    .fetch_one(&mut **transaction)
    .await
    .map_err(ApiError::internal)
}
