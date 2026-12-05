use crate::*;

const MAX_REPORT_DETAILS_CHARS: usize = 1000;
const MIN_ILLEGAL_DETAILS_CHARS: usize = 10;

/// The free text of a report: the reporter's own explanation. Line breaks stay,
/// other control characters are refused.
fn normalize_report_details(raw: Option<String>) -> Result<Option<String>, ApiError> {
    let details = raw
        .map(|value| value.replace("\r\n", "\n").trim().to_owned())
        .filter(|value| !value.is_empty());
    if details.as_ref().is_some_and(|value| {
        value.chars().count() > MAX_REPORT_DETAILS_CHARS
            || value.chars().any(|c| c.is_control() && c != '\n')
    }) {
        return Err(ApiError::BadRequest(
            "Wyjaśnienie może mieć maksymalnie 1000 znaków.".into(),
        ));
    }
    Ok(details)
}

/// The part of a report that is the same whatever is reported.
pub(crate) struct ReportFields {
    reason: String,
    details: Option<String>,
    illegal: bool,
}

impl ReportFields {
    pub(crate) fn parse(
        reason: &str,
        details: Option<String>,
        illegal: Option<bool>,
        good_faith: Option<bool>,
    ) -> Result<Self, ApiError> {
        let reason = reason.trim();
        if reason.is_empty() || reason.chars().any(char::is_control) {
            return Err(ApiError::BadRequest("Brakuje danych zgłoszenia.".into()));
        }
        if reason.chars().count() > 240 {
            return Err(ApiError::BadRequest(
                "Powód zgłoszenia jest za długi.".into(),
            ));
        }
        let details = normalize_report_details(details)?;
        let illegal = illegal.unwrap_or(false);
        // DSA Art. 16(2): a notice of illegal content explains why and is made in
        // good faith.
        if illegal
            && details
                .as_ref()
                .is_none_or(|value| value.chars().count() < MIN_ILLEGAL_DETAILS_CHARS)
        {
            return Err(ApiError::BadRequest(
                "Napisz, dlaczego ta treść jest nielegalna (co najmniej 10 znaków).".into(),
            ));
        }
        if illegal && good_faith != Some(true) {
            return Err(ApiError::BadRequest(
                "Potwierdź, że zgłaszasz w dobrej wierze.".into(),
            ));
        }
        Ok(Self {
            reason: reason.to_owned(),
            details,
            illegal,
        })
    }
}

pub(crate) async fn enforce_report_rate_limit(db: &PgPool, user_id: &str) -> Result<(), ApiError> {
    enforce_action_rate_limit(db, user_id, REPORT_ACTION, 10, ChronoDuration::minutes(10)).await
}

pub(crate) async fn create_report(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Json(input): Json<NewReport>,
) -> Result<(StatusCode, Json<Value>), ApiError> {
    let target_type = input.target_type.trim().to_lowercase();
    let target_id = input.target_id.trim();

    if target_type.is_empty()
        || target_id.is_empty()
        || target_id.chars().count() > 128
        || target_id.chars().any(char::is_control)
        || input.reason.trim().is_empty()
    {
        return Err(ApiError::BadRequest("Brakuje danych zgłoszenia.".into()));
    }
    if !["spot", "reply", "user", "message"].contains(&target_type.as_str()) {
        return Err(ApiError::BadRequest("Nieznany typ zgłoszenia.".into()));
    }
    if target_type == "message" {
        super::direct_conversations::require_messages_enabled(&state)?;
    }
    let fields = ReportFields::parse(
        &input.reason,
        input.details,
        input.illegal,
        input.good_faith,
    )?;
    enforce_report_rate_limit(&state.db, &user.0).await?;

    match target_type.as_str() {
        "spot" => ensure_spot_visible_to_user(&state.db, target_id, &user.0).await?,
        "reply" => ensure_reply_visible_to_user(&state.db, target_id, &user.0).await?,
        "user" => {
            ensure_profile_visible_to_user(&state.db, target_id, &user.0).await?;
        }
        "message" => {
            // The operator cannot open a conversation, so a reported message is a
            // report about its sender that carries a copy of that message.
            let (sender_id, body) = reported_message(&state.db, target_id, &user.0).await?;
            return store_report(&state, &user.0, "user", &sender_id, fields, Some(&body)).await;
        }
        _ => unreachable!("target type was validated above"),
    }
    store_report(&state, &user.0, &target_type, target_id, fields, None).await
}

/// The sender and text of a message the reporter received.
async fn reported_message(
    db: &PgPool,
    message_id: &str,
    reporter_id: &str,
) -> Result<(String, String), ApiError> {
    sqlx::query_as(
        "SELECT m.sender_id, m.body
         FROM direct_messages m
         JOIN direct_conversations c ON c.id = m.conversation_id
         WHERE m.id = $1 AND m.sender_id <> $2
           AND (c.requester_id = $2 OR c.recipient_id = $2)
           AND m.sender_id NOT IN (SELECT user_id FROM bespotted_shadowed_accounts)",
    )
    .bind(message_id)
    .bind(reporter_id)
    .fetch_optional(db)
    .await
    .map_err(ApiError::internal)?
    .ok_or_else(|| ApiError::NotFound("Nie znaleziono wiadomości.".into()))
}

/// Stores the report, or joins the reporter's open report on the same target.
/// `evidence` is the copy of a reported private message. A second message
/// reported while the first report is open is added to it, never swapped in:
/// the sender may delete the original, and then this is the only copy.
pub(crate) async fn store_report(
    state: &AppState,
    reporter_id: &str,
    target_type: &str,
    target_id: &str,
    fields: ReportFields,
    evidence: Option<&str>,
) -> Result<(StatusCode, Json<Value>), ApiError> {
    let proposed_report_id = Uuid::new_v4().to_string();
    let (report_id, inserted) = sqlx::query_as::<_, (String, bool)>(
        "INSERT INTO reports AS existing
            (id, reporter_user_id, target_type, target_id, reason, details, illegal,
             good_faith_confirmed_at, created_at, evidence)
         VALUES ($1, $2, $3, $4, $5, $6, $7, CASE WHEN $7 THEN NOW() END, NOW(), $8)
         ON CONFLICT (reporter_user_id, target_type, target_id)
            WHERE status IN ('pending', 'reviewing')
         DO UPDATE SET
            reason = CASE WHEN EXCLUDED.illegal AND NOT existing.illegal
                THEN EXCLUDED.reason ELSE existing.reason END,
            details = COALESCE(EXCLUDED.details, existing.details),
            illegal = existing.illegal OR EXCLUDED.illegal,
            good_faith_confirmed_at =
                COALESCE(existing.good_faith_confirmed_at, EXCLUDED.good_faith_confirmed_at),
            evidence = CASE
                WHEN existing.evidence IS NULL THEN EXCLUDED.evidence
                WHEN EXCLUDED.evidence IS NULL
                    OR EXCLUDED.evidence = ANY(string_to_array(existing.evidence, E'\n---\n'))
                    THEN existing.evidence
                ELSE left(existing.evidence || E'\n---\n' || EXCLUDED.evidence, 4000)
            END
         RETURNING existing.id, (existing.id = $1) AS inserted",
    )
    .bind(&proposed_report_id)
    .bind(reporter_id)
    .bind(target_type)
    .bind(target_id)
    .bind(&fields.reason)
    .bind(&fields.details)
    .bind(fields.illegal)
    .bind(evidence)
    .fetch_one(&state.db)
    .await
    .map_err(ApiError::internal)?;

    if inserted {
        notify_operators(state, OPERATOR_REPORT_KIND, reporter_id).await;
    }

    Ok((
        if inserted {
            StatusCode::CREATED
        } else {
            StatusCode::OK
        },
        Json(serde_json::json!({
            "id": report_id,
            "duplicate": !inserted,
        })),
    ))
}

pub(crate) async fn get_cached_profile(
    db: &PgPool,
    user_id: &str,
) -> Result<Option<(String, Option<String>, Option<String>)>, ApiError> {
    let profile = sqlx::query_as::<_, (String, String, Option<String>)>(
        "SELECT display_name, bio, avatar_url FROM user_profiles WHERE user_id = $1",
    )
    .bind(user_id)
    .fetch_optional(db)
    .await
    .map_err(ApiError::internal)?
    .map(|(display_name, bio, avatar_url)| (display_name, Some(bio), avatar_url));

    if profile.is_some() {
        return Ok(profile);
    }

    let fallback_profile = sqlx::query_as::<_, (String, Option<String>)>(
        "SELECT author_name, author_avatar FROM spots
         WHERE author_id = $1 AND moderation_hidden_at IS NULL
           AND author_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
         ORDER BY created_at DESC LIMIT 1",
    )
    .bind(user_id)
    .fetch_optional(db)
    .await
    .map_err(ApiError::internal)?;
    Ok(fallback_profile.map(|(name, avatar_url)| (name, None, avatar_url)))
}

pub(crate) async fn upsert_user_profile(
    db: &PgPool,
    user_id: &str,
    display_name: &str,
    avatar_url: Option<&str>,
) -> Result<(), ApiError> {
    upsert_user_profile_with_bio(
        db,
        user_id,
        display_name,
        DEFAULT_USER_BIO,
        avatar_url,
        None,
        None,
    )
    .await
}

pub(crate) async fn upsert_user_profile_with_bio(
    db: &PgPool,
    user_id: &str,
    display_name: &str,
    bio: &str,
    avatar_url: Option<&str>,
    status: Option<&str>,
    handle: Option<&str>,
) -> Result<(), ApiError> {
    sqlx::query(
        "INSERT INTO user_profiles (user_id, display_name, bio, avatar_url, status, handle, updated_at)
         VALUES ($1, $2, $3, $4, COALESCE($5, ''), $6, NOW())
         ON CONFLICT (user_id) DO UPDATE SET
             display_name = excluded.display_name,
             bio = excluded.bio,
             avatar_url = COALESCE(excluded.avatar_url, user_profiles.avatar_url),
             status = COALESCE($5, user_profiles.status),
             handle = COALESCE($6, user_profiles.handle),
             updated_at = NOW()",
    )
    .bind(user_id)
    .bind(display_name)
    .bind(bio)
    .bind(avatar_url)
    .bind(status)
    .bind(handle)
    .execute(db)
    .await
    .map_err(map_profile_write_error)?;
    Ok(())
}
