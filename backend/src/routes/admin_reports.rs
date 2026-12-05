use crate::*;
use axum::http::HeaderValue;

const DEFAULT_ADMIN_REPORT_LIMIT: i64 = 50;
const MAX_ADMIN_REPORT_LIMIT: i64 = 100;

#[derive(Debug, FromRow, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ModerationReportItem {
    pub(crate) id: String,
    pub(crate) target_type: String,
    pub(crate) target_id: String,
    pub(crate) reason: String,
    pub(crate) status: String,
    pub(crate) created_at: DateTime<Utc>,
    pub(crate) reviewer_id: Option<String>,
    pub(crate) reviewed_at: Option<DateTime<Utc>>,
    pub(crate) note: Option<String>,
    pub(crate) updated_at: DateTime<Utc>,
}

#[derive(Debug, FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ModerationReportListItem {
    id: String,
    target_type: String,
    target_id: String,
    reason: String,
    status: String,
    created_at: DateTime<Utc>,
    reviewer_id: Option<String>,
    reviewed_at: Option<DateTime<Utc>>,
    note: Option<String>,
    updated_at: DateTime<Utc>,
    target_content: Option<String>,
    target_media_url: Option<String>,
    target_author_id: Option<String>,
    target_created_at: Option<DateTime<Utc>>,
    target_exists: bool,
    target_hidden: bool,
    target_author_restricted: bool,
    target_author_shadowed: bool,
    details: Option<String>,
    illegal: bool,
    priority: i32,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AdminReportQuery {
    pub(crate) status: Option<String>,
    pub(crate) limit: Option<i64>,
    pub(crate) cursor_priority: Option<i32>,
    pub(crate) cursor_after: Option<String>,
    pub(crate) cursor_id: Option<String>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct ReviewReportInput {
    pub(crate) status: String,
    pub(crate) note: Option<String>,
    pub(crate) action: Option<String>,
    #[serde(rename = "notifyAuthor")]
    pub(crate) notify_author: Option<bool>,
    pub(crate) rule: Option<String>,
    #[serde(rename = "legalBasis")]
    pub(crate) legal_basis: Option<String>,
}

type QueueCursor = (i32, DateTime<Utc>, String);

pub(crate) async fn list_admin_reports(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Query(query): Query<AdminReportQuery>,
) -> Result<Response, ApiError> {
    require_admin(&state, &user)?;
    let (status, limit, cursor) = parse_queue_query(query)?;
    let (cursor_priority, cursor_after, cursor_id) = cursor
        .map(|(priority, created_at, id)| (Some(priority), Some(created_at), Some(id)))
        .unwrap_or((None, None, None));
    // Before the read, so an alert for a report this list misses stays unread. Only
    // the open queue counts as seeing them, not the archive.
    if matches!(status.as_deref(), None | Some("pending" | "reviewing")) {
        mark_operator_alerts_read(&state.db, &user.0, OPERATOR_REPORT_KIND).await;
    }
    let mut reports = sqlx::query_as::<_, ModerationReportListItem>(
        "SELECT
            report.id, report.target_type, report.target_id, report.reason,
            report.status, report.created_at,
            report.reviewer_user_id AS reviewer_id, report.reviewed_at,
            report.reviewer_note AS note, report.updated_at, queue.priority,
            report.details, report.illegal,
            CASE report.target_type
                WHEN 'spot' THEN spot.caption
                WHEN 'reply' THEN reply.body
                WHEN 'user' THEN concat_ws(E'\\n',
                    COALESCE(profile.display_name, fallback.author_name),
                    NULLIF(profile.status, ''), NULLIF(profile.bio, ''),
                    'Zgłoszona wiadomość prywatna: ' || report.evidence)
            END AS target_content,
            CASE report.target_type
                WHEN 'spot' THEN COALESCE(spot.media_url, spot.image_url)
                WHEN 'user' THEN profile.avatar_url
                ELSE NULL
            END AS target_media_url,
            CASE report.target_type
                WHEN 'spot' THEN spot.author_id
                WHEN 'reply' THEN reply.author_id
                WHEN 'user' THEN report.target_id
            END AS target_author_id,
            CASE report.target_type
                WHEN 'spot' THEN spot.created_at
                WHEN 'reply' THEN reply.created_at
                ELSE NULL
            END AS target_created_at,
            CASE report.target_type
                WHEN 'spot' THEN spot.id IS NOT NULL
                WHEN 'reply' THEN reply.id IS NOT NULL
                WHEN 'user' THEN profile.user_id IS NOT NULL OR fallback.author_name IS NOT NULL
                ELSE FALSE
            END AS target_exists,
            CASE report.target_type
                WHEN 'spot' THEN spot.moderation_hidden_at IS NOT NULL
                WHEN 'reply' THEN reply.moderation_hidden_at IS NOT NULL
                WHEN 'user' THEN bespotted_account_is_restricted(report.target_id)
                ELSE FALSE
            END AS target_hidden,
            EXISTS (
                SELECT 1
                FROM user_account_states account
                WHERE account.active_restriction_action_id IS NOT NULL
                  AND account.user_id = CASE report.target_type
                      WHEN 'spot' THEN spot.author_id
                      WHEN 'reply' THEN reply.author_id
                      WHEN 'user' THEN report.target_id
                  END
            ) AS target_author_restricted,
            COALESCE(CASE report.target_type
                WHEN 'spot' THEN spot.author_id
                WHEN 'reply' THEN reply.author_id
                WHEN 'user' THEN report.target_id
            END IN (SELECT user_id FROM bespotted_shadowed_accounts), FALSE)
                AS target_author_shadowed
         FROM reports report
         CROSS JOIN LATERAL (
            SELECT CASE
                WHEN report.reason IN (
                    'Bezpieczeństwo dziecka lub wykorzystywanie seksualne',
                    'Child safety or sexual exploitation'
                ) THEN 0
                WHEN report.illegal THEN 1
                WHEN report.reason IN (
                    'Naruszenie prywatności', 'Privacy violation',
                    'Treść obraźliwa lub nękanie', 'Abusive content or harassment'
                ) THEN 1
                ELSE 2
            END AS priority
         ) queue
         LEFT JOIN spots spot
           ON report.target_type = 'spot' AND spot.id = report.target_id
         LEFT JOIN replies reply
           ON report.target_type = 'reply' AND reply.id = report.target_id
         LEFT JOIN user_profiles profile
           ON report.target_type = 'user' AND profile.user_id = report.target_id
         LEFT JOIN LATERAL (
            SELECT author_name
            FROM spots
            WHERE author_id = report.target_id
            ORDER BY created_at DESC
            LIMIT 1
         ) fallback ON report.target_type = 'user'
         WHERE (
            ($1::text IS NULL AND report.status IN ('pending', 'reviewing'))
            OR report.status = $1
         )
           AND (
            $2::int IS NULL
            OR (queue.priority, report.created_at, report.id) > ($2, $3::timestamptz, $4::text)
         )
         ORDER BY queue.priority ASC, report.created_at ASC, report.id ASC
         LIMIT $5",
    )
    .bind(status)
    .bind(cursor_priority)
    .bind(cursor_after)
    .bind(cursor_id)
    .bind(limit)
    .fetch_all(&state.db)
    .await
    .map_err(ApiError::internal)?;
    for report in &mut reports {
        if let Some(media_url) = report.target_media_url.as_mut() {
            *media_url = state.media_url_signer.sign_url(media_url);
        }
    }
    Ok(no_store_json(reports))
}

pub(crate) async fn review_admin_report(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(id): Path<String>,
    Json(input): Json<ReviewReportInput>,
) -> Result<Response, ApiError> {
    require_admin(&state, &user)?;
    let next_status = normalize_status(&input.status)?;
    let action = input.action.map(|value| value.trim().to_ascii_lowercase());
    let note = normalize_operator_note(input.note, next_status != "reviewing")?;
    if input.notify_author == Some(false) && next_status != "actioned" {
        return Err(ApiError::Conflict(
            "notifyAuthor dotyczy wyłącznie akcji hide_target.".into(),
        ));
    }
    if next_status == "actioned" {
        if action.as_deref() != Some("hide_target") {
            return Err(ApiError::Conflict(
                "Status actioned wymaga jawnej akcji hide_target.".into(),
            ));
        }
        let ground = normalize_hide_ground(input.rule, input.legal_basis)?;
        let report = hide_report_target(
            &state.db,
            &id,
            &user.0,
            note.as_deref().expect("actioned requires note"),
            input.notify_author.unwrap_or(true),
            &ground,
        )
        .await?;
        clear_all_response_caches(&state).await;
        return Ok(no_store_json(report));
    }
    if action.is_some() {
        return Err(ApiError::Conflict(
            "Akcja hide_target jest dozwolona wyłącznie ze statusem actioned.".into(),
        ));
    }
    // A restriction proposal locks the report row too, so holding it here keeps
    // the pending check and the status change atomic.
    let mut transaction = state.db.begin().await.map_err(ApiError::internal)?;
    sqlx::query("SELECT id FROM reports WHERE id = $1 FOR UPDATE")
        .bind(&id)
        .execute(&mut *transaction)
        .await
        .map_err(ApiError::internal)?;
    if next_status != "reviewing" {
        let has_pending_account_action: bool = sqlx::query_scalar(
            "SELECT EXISTS(
                SELECT 1
                FROM reports report
                JOIN user_account_states account ON account.user_id = report.target_id
                WHERE report.id = $1
                  AND report.target_type = 'user'
                  AND account.pending_restriction_action_id IS NOT NULL
            )",
        )
        .bind(&id)
        .fetch_one(&mut *transaction)
        .await
        .map_err(ApiError::internal)?;
        if has_pending_account_action {
            return Err(ApiError::Conflict(
                "Najpierw zatwierdź albo anuluj oczekującą propozycję ograniczenia konta.".into(),
            ));
        }
    }
    let report = sqlx::query_as::<_, ModerationReportItem>(
        "UPDATE reports
         SET
            status = $2,
            reviewer_user_id = $3,
            reviewed_at = CASE WHEN $2 IN ('reviewing', 'pending') THEN NULL ELSE NOW() END,
            reviewer_note = COALESCE($4, reviewer_note),
            updated_at = NOW()
         WHERE id = $1
           AND (
              (status = 'pending' AND $2 = 'reviewing')
              OR (status = 'reviewing' AND $2 IN ('pending', 'dismissed'))
           )
         RETURNING
            id, target_type, target_id, reason, status, created_at,
            reviewer_user_id AS reviewer_id, reviewed_at,
            reviewer_note AS note, updated_at",
    )
    .bind(&id)
    .bind(&next_status)
    .bind(&user.0)
    .bind(note)
    .fetch_optional(&mut *transaction)
    .await
    .map_err(ApiError::internal)?;
    if let Some(report) = report {
        notify_report_outcome(&mut transaction, &report.id).await;
        transaction.commit().await.map_err(ApiError::internal)?;
        return Ok(no_store_json(report));
    }

    let current: Option<String> = sqlx::query_scalar("SELECT status FROM reports WHERE id = $1")
        .bind(&id)
        .fetch_optional(&mut *transaction)
        .await
        .map_err(ApiError::internal)?;
    match current {
        None => Err(ApiError::NotFound("Nie znaleziono zgłoszenia.".into())),
        Some(current) => Err(ApiError::Conflict(format!(
            "Niedozwolone przejście statusu: {current} -> {next_status}."
        ))),
    }
}

fn parse_queue_query(
    query: AdminReportQuery,
) -> Result<(Option<String>, i64, Option<QueueCursor>), ApiError> {
    let status = query
        .status
        .map(|value| normalize_status(&value))
        .transpose()?;
    let limit = query
        .limit
        .unwrap_or(DEFAULT_ADMIN_REPORT_LIMIT)
        .clamp(1, MAX_ADMIN_REPORT_LIMIT);
    let after = query.cursor_after.as_deref().map(str::trim);
    let id = query.cursor_id.as_deref().map(str::trim);
    let cursor = match (query.cursor_priority, after, id) {
        (None, None, None) => None,
        (Some(priority), Some(after), Some(id)) => {
            if id.is_empty() || id.chars().count() > 128 || id.chars().any(char::is_control) {
                return Err(ApiError::BadRequest("Nieprawidłowy cursorId.".into()));
            }
            let after = DateTime::parse_from_rfc3339(after)
                .map(|value| value.with_timezone(&Utc))
                .map_err(|_| ApiError::BadRequest("cursorAfter musi być datą ISO 8601.".into()))?;
            Some((priority, after, id.to_owned()))
        }
        _ => {
            return Err(ApiError::BadRequest(
                "Cursor kolejki wymaga cursorPriority, cursorAfter i cursorId.".into(),
            ));
        }
    };
    Ok((status, limit, cursor))
}

fn normalize_status(raw: &str) -> Result<String, ApiError> {
    let status = raw.trim().to_ascii_lowercase();
    if ["pending", "reviewing", "actioned", "dismissed"].contains(&status.as_str()) {
        Ok(status)
    } else {
        Err(ApiError::BadRequest("Nieznany status zgłoszenia.".into()))
    }
}

pub(crate) fn no_store_json(value: impl Serialize) -> Response {
    let mut response = Json(value).into_response();
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response.headers_mut().insert(
        header::X_CONTENT_TYPE_OPTIONS,
        HeaderValue::from_static("nosniff"),
    );
    response
}
