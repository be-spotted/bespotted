use crate::*;

pub(crate) fn admin_content_router() -> Router<AppState> {
    Router::new()
        .route(
            "/api/admin/spots",
            get(crate::routes::admin_spot_list::list_admin_spots),
        )
        .route("/api/admin/spots/{id}", get(get_admin_spot))
        .route("/api/admin/replies/{id}", get(get_admin_reply))
}

/// The hide that keeps a spot or reply out of view, with its ground, as the
/// hidden queue returns it. A reply hidden with its post points at the post's
/// action.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AdminHiddenState {
    action_id: String,
    target_type: String,
    target_id: String,
    hidden_at: DateTime<Utc>,
    rule: Option<String>,
    legal_basis: Option<String>,
    reviewer_note: String,
    report_id: Option<String>,
    report_reason: Option<String>,
    case_id: Option<String>,
    case_source: Option<String>,
    author_notified: bool,
}

/// Author fields match the operator queues: the account id always, as reports
/// and cases show it, and no handle or name for an anonymous post.
#[derive(Debug, FromRow)]
pub(crate) struct TargetRow {
    pub(crate) id: String,
    content: String,
    author_id: String,
    author_handle: Option<String>,
    author_name: Option<String>,
    author_restricted: bool,
    author_shadowed: bool,
    pub(crate) created_at: DateTime<Utc>,
    hidden_action_id: Option<String>,
    hidden_target_type: Option<String>,
    hidden_target_id: Option<String>,
    hidden_at: Option<DateTime<Utc>>,
    hidden_rule: Option<String>,
    hidden_legal_basis: Option<String>,
    hidden_note: Option<String>,
    hidden_report_id: Option<String>,
    hidden_report_reason: Option<String>,
    hidden_case_id: Option<String>,
    hidden_case_source: Option<String>,
    hidden_author_notified: bool,
}

#[derive(Debug, FromRow)]
pub(crate) struct SpotRow {
    #[sqlx(flatten)]
    pub(crate) target: TargetRow,
    media_url: Option<String>,
    image_url: Option<String>,
    image_width: Option<i32>,
    image_height: Option<i32>,
    media_kind: Option<String>,
    extra_pictures: StoredPictureList,
    visibility: String,
    is_anonymous: bool,
    expires_at: DateTime<Utc>,
    latitude: f64,
    longitude: f64,
    is_meetup: bool,
    meetup_at: Option<String>,
    pub(crate) reply_count: i64,
    pub(crate) like_count: i64,
    pub(crate) impression_count: i64,
    pub(crate) open_count: i64,
}

#[derive(Debug, FromRow)]
struct ReplyRow {
    #[sqlx(flatten)]
    target: TargetRow,
    spot_id: String,
    parent_reply_id: Option<String>,
    edited_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AdminSpot {
    id: String,
    content: String,
    media_url: Option<String>,
    image_url: Option<String>,
    image_thumb_url: Option<String>,
    image_width: Option<i32>,
    image_height: Option<i32>,
    pictures: Vec<SpotPicture>,
    visibility: String,
    is_anonymous: bool,
    author_id: String,
    author_handle: Option<String>,
    author_name: Option<String>,
    author_restricted: bool,
    author_shadowed: bool,
    created_at: DateTime<Utc>,
    expires_at: DateTime<Utc>,
    latitude: f64,
    longitude: f64,
    is_meetup: bool,
    meetup_at: Option<String>,
    reply_count: i64,
    like_count: i64,
    impression_count: i64,
    open_count: i64,
    hidden: Option<AdminHiddenState>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AdminReply {
    id: String,
    content: String,
    author_id: String,
    author_handle: Option<String>,
    author_name: Option<String>,
    author_restricted: bool,
    author_shadowed: bool,
    created_at: DateTime<Utc>,
    edited_at: Option<DateTime<Utc>>,
    parent_reply_id: Option<String>,
    hidden: Option<AdminHiddenState>,
    spot: AdminSpot,
}

// `target` is the spot or reply row; `anonymous` is a boolean SQL expression.
fn target_select(content: &str, anonymous: &str) -> String {
    format!(
        "target.id, target.{content} AS content, target.author_id,
         CASE WHEN {anonymous} THEN NULL ELSE profile.handle END AS author_handle,
         CASE WHEN {anonymous} THEN NULL ELSE target.author_name END AS author_name,
         EXISTS (
            SELECT 1 FROM user_account_states account
            WHERE account.user_id = target.author_id
              AND account.active_restriction_action_id IS NOT NULL
         ) AS author_restricted,
         target.author_id IN (SELECT user_id FROM bespotted_shadowed_accounts)
            AS author_shadowed,
         target.created_at,
         action.id AS hidden_action_id,
         action.target_type AS hidden_target_type,
         action.target_id AS hidden_target_id,
         target.moderation_hidden_at AS hidden_at,
         action.rule AS hidden_rule,
         action.legal_basis AS hidden_legal_basis,
         action.note AS hidden_note,
         action.report_id AS hidden_report_id,
         report.reason AS hidden_report_reason,
         action.case_id AS hidden_case_id,
         moderation_case.source AS hidden_case_source,
         action.id IS NOT NULL AND EXISTS (
            SELECT 1 FROM notifications notice
            WHERE notice.id = md5('moderation:' || action.id)
         ) AS hidden_author_notified"
    )
}

const TARGET_JOINS: &str = "LEFT JOIN user_profiles profile ON profile.user_id = target.author_id
     LEFT JOIN moderation_actions action ON action.id = target.moderation_hidden_by_action_id
     LEFT JOIN reports report ON report.id = action.report_id
     LEFT JOIN moderation_cases moderation_case ON moderation_case.id = action.case_id";

impl TargetRow {
    fn hidden(&mut self) -> Option<AdminHiddenState> {
        Some(AdminHiddenState {
            action_id: self.hidden_action_id.take()?,
            target_type: self.hidden_target_type.take()?,
            target_id: self.hidden_target_id.take()?,
            hidden_at: self.hidden_at?,
            rule: self.hidden_rule.take(),
            legal_basis: self.hidden_legal_basis.take(),
            reviewer_note: self.hidden_note.take().unwrap_or_default(),
            report_id: self.hidden_report_id.take(),
            report_reason: self.hidden_report_reason.take(),
            case_id: self.hidden_case_id.take(),
            case_source: self.hidden_case_source.take(),
            author_notified: self.hidden_author_notified,
        })
    }
}

/// Every post column the operator reads, one row per spot. Counts include
/// hidden replies. Anonymous coordinates are already coarse in storage.
pub(crate) fn spot_select() -> String {
    format!(
        "SELECT {}, COALESCE(target.media_url, target.image_url) AS media_url,
                target.image_url, target.image_width, target.image_height, target.media_kind,
                target.extra_pictures, target.visibility, target.is_anonymous, target.expires_at,
                target.latitude, target.longitude, target.is_meetup, target.meetup_at,
                (SELECT COUNT(*) FROM replies counted WHERE counted.spot_id = target.id)
                    AS reply_count,
                (SELECT COUNT(*) FROM likes liked WHERE liked.spot_id = target.id)
                    AS like_count,
                (SELECT COUNT(*) FROM spot_views viewed
                 WHERE viewed.spot_id = target.id AND viewed.kind = 'impression')
                    AS impression_count,
                (SELECT COUNT(*) FROM spot_views opened
                 WHERE opened.spot_id = target.id AND opened.kind = 'open')
                    AS open_count
         FROM spots target
         {TARGET_JOINS}",
        target_select("caption", "target.is_anonymous"),
    )
}

async fn fetch_admin_spot(state: &AppState, id: &str) -> Result<Option<AdminSpot>, ApiError> {
    let row = sqlx::query_as::<_, SpotRow>(&format!("{} WHERE target.id = $1", spot_select()))
        .bind(id)
        .fetch_optional(&state.db)
        .await
        .map_err(ApiError::internal)?;
    Ok(row.map(|row| admin_spot_from_row(state, row)))
}

pub(crate) fn admin_spot_from_row(state: &AppState, mut row: SpotRow) -> AdminSpot {
    let signer = &state.media_url_signer;
    AdminSpot {
        hidden: row.target.hidden(),
        pictures: signed_spot_pictures(
            signer,
            row.image_url.as_deref(),
            row.media_kind.as_deref(),
            (row.image_width, row.image_height),
            &row.extra_pictures,
            None,
        ),
        id: row.target.id,
        content: row.target.content,
        media_url: row.media_url.map(|url| signer.sign_url(&url)),
        image_thumb_url: sign_image_variant(
            signer,
            row.image_url.as_deref(),
            ImageVariant::Thumb,
            None,
        ),
        image_url: row.image_url.map(|url| signer.sign_url(&url)),
        image_width: row.image_width,
        image_height: row.image_height,
        visibility: row.visibility,
        is_anonymous: row.is_anonymous,
        author_id: row.target.author_id,
        author_handle: row.target.author_handle,
        author_name: row.target.author_name,
        author_restricted: row.target.author_restricted,
        author_shadowed: row.target.author_shadowed,
        created_at: row.target.created_at,
        expires_at: row.expires_at,
        latitude: row.latitude,
        longitude: row.longitude,
        is_meetup: row.is_meetup,
        meetup_at: row.meetup_at,
        reply_count: row.reply_count,
        like_count: row.like_count,
        impression_count: row.impression_count,
        open_count: row.open_count,
    }
}

fn not_found() -> ApiError {
    ApiError::NotFound("Nie znaleziono treści.".into())
}

/// One spot by id, whatever its visibility, hide or author restriction.
pub(crate) async fn get_admin_spot(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(id): Path<String>,
) -> Result<Response, ApiError> {
    require_admin(&state, &user)?;
    let id = normalize_action_target_id(&id)?;
    let spot = fetch_admin_spot(&state, &id).await?.ok_or_else(not_found)?;
    Ok(no_store_action_json(spot))
}

/// One reply by id with its post. Replies are never anonymous.
pub(crate) async fn get_admin_reply(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(id): Path<String>,
) -> Result<Response, ApiError> {
    require_admin(&state, &user)?;
    let id = normalize_action_target_id(&id)?;
    let row = sqlx::query_as::<_, ReplyRow>(&format!(
        "SELECT {}, target.spot_id, target.parent_reply_id, target.edited_at
         FROM replies target
         {TARGET_JOINS}
         WHERE target.id = $1",
        target_select("body", "FALSE"),
    ))
    .bind(&id)
    .fetch_optional(&state.db)
    .await
    .map_err(ApiError::internal)?;
    let Some(mut row) = row else {
        return Err(not_found());
    };
    let spot = fetch_admin_spot(&state, &row.spot_id)
        .await?
        .ok_or_else(not_found)?;
    Ok(no_store_action_json(AdminReply {
        hidden: row.target.hidden(),
        id: row.target.id,
        content: row.target.content,
        author_id: row.target.author_id,
        author_handle: row.target.author_handle,
        author_name: row.target.author_name,
        author_restricted: row.target.author_restricted,
        author_shadowed: row.target.author_shadowed,
        created_at: row.target.created_at,
        edited_at: row.edited_at,
        parent_reply_id: row.parent_reply_id,
        spot,
    }))
}
