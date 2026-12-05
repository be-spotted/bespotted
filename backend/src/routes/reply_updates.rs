use super::mentions::*;
use crate::*;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ReplyUpdate {
    pub(crate) body: String,
}

pub(crate) async fn update_reply(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(id): Path<String>,
    Json(request): Json<ReplyUpdate>,
) -> Result<Json<Reply>, ApiError> {
    require_account_unrestricted(&state.db, &user.0).await?;
    require_current_legal_acceptance(&state.db, &user.0).await?;
    let (spot_id, current_body) = find_owned_editable_reply(&state.db, &id, &user.0).await?;
    ensure_spot_visible_to_user(&state.db, &spot_id, &user.0).await?;

    let body = request.body.trim().to_owned();
    if body.is_empty() || body.chars().count() > 280 {
        return Err(ApiError::BadRequest(
            "Odpowiedź musi mieć 1-280 znaków".into(),
        ));
    }
    if body != current_body {
        enforce_action_rate_limit(
            &state.db,
            &user.0,
            REPLY_UPDATE_ACTION,
            20,
            ChronoDuration::minutes(10),
        )
        .await?;
        store_reply_edit(&state, &user.0, &spot_id, &id, &body).await?;
    }

    let mut reply = fetch_own_reply(&state.db, &id, &user.0).await?;
    sign_reply_media(&state, &mut reply);
    Ok(Json(reply))
}

/// The edited text passes the same moderation as a new reply. A blocked or
/// held edit changes nothing: the reply keeps the text it had.
async fn store_reply_edit(
    state: &AppState,
    user_id: &str,
    spot_id: &str,
    reply_id: &str,
    body: &str,
) -> Result<(), ApiError> {
    let mut alerts = PendingAlertCases::new(&state.db);
    alerts.add(
        check_published_text(
            state,
            ModerationAuditContext {
                actor_user_id: user_id,
                subject_type: "reply",
                subject_id: Some(spot_id),
            },
            body,
            None,
        )
        .await?,
    );
    let mentions = resolve_mentions(&state.db, user_id, body).await?;
    let edited_at = Utc::now();

    let mut transaction = state.db.begin().await.map_err(ApiError::internal)?;
    let result = sqlx::query(
        "UPDATE replies SET body = $1, edited_at = $2
         WHERE id = $3 AND author_id = $4 AND moderation_hidden_at IS NULL",
    )
    .bind(body)
    .bind(edited_at)
    .bind(reply_id)
    .bind(user_id)
    .execute(&mut *transaction)
    .await
    .map_err(map_account_write_error)?;
    if result.rows_affected() == 0 {
        return Err(reply_not_found());
    }
    link_alert_cases(&mut transaction, &alerts.ids(), reply_id).await?;
    let added = replace_mentions(&mut transaction, spot_id, Some(reply_id), &mentions).await?;
    notify_mentioned(&mut transaction, spot_id, user_id, false, &added, edited_at).await?;
    transaction.commit().await.map_err(ApiError::internal)?;
    alerts.published();
    if !added.is_empty() {
        state.push.wake();
    }
    // Other readers must stop seeing the old text at once.
    clear_response_cache_prefix(state, "replies:").await;
    Ok(())
}

/// Removes the reply and, through the foreign key, every answer under it.
pub(crate) async fn delete_reply(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(id): Path<String>,
) -> Result<StatusCode, ApiError> {
    require_account_unrestricted(&state.db, &user.0).await?;
    let spot_id: Option<String> = sqlx::query_scalar(
        "DELETE FROM replies WHERE id = $1 AND author_id = $2 RETURNING spot_id",
    )
    .bind(&id)
    .bind(&user.0)
    .fetch_optional(&state.db)
    .await
    .map_err(map_account_write_error)?;
    let spot_id = spot_id.ok_or_else(reply_not_found)?;
    forget_spot_card(&state, &spot_id).await;
    clear_user_response_cache(&state, &user.0).await;
    clear_response_cache_prefix(&state, "replies:").await;

    Ok(StatusCode::NO_CONTENT)
}

fn reply_not_found() -> ApiError {
    ApiError::NotFound("Nie znaleziono komentarza albo nie masz do niego uprawnień.".into())
}

/// Returns the spot and the current text of a reply the user wrote and that
/// moderation did not hide.
async fn find_owned_editable_reply(
    db: &PgPool,
    reply_id: &str,
    user_id: &str,
) -> Result<(String, String), ApiError> {
    sqlx::query_as(
        "SELECT spot_id, body FROM replies
         WHERE id = $1 AND author_id = $2 AND moderation_hidden_at IS NULL",
    )
    .bind(reply_id)
    .bind(user_id)
    .fetch_optional(db)
    .await
    .map_err(ApiError::internal)?
    .ok_or_else(reply_not_found)
}

async fn fetch_own_reply(db: &PgPool, reply_id: &str, user_id: &str) -> Result<Reply, ApiError> {
    sqlx::query_as::<_, Reply>(
        "SELECT
            r.id,
            r.spot_id,
            r.parent_reply_id,
            r.author_id,
            COALESCE(up.display_name, r.author_name) AS author_name,
            up.avatar_url AS author_avatar,
            r.body,
            r.created_at,
            r.edited_at,
            (SELECT COUNT(*) FROM reply_likes rl
             WHERE rl.reply_id = r.id
               AND rl.user_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)) AS likes_count,
            FALSE AS liked,
            FALSE AS author_shadowed,
            bespotted_mentions_json(r.id, r.author_id) AS mentions
         FROM replies r
         LEFT JOIN user_profiles up ON up.user_id = r.author_id
         WHERE r.id = $1 AND r.author_id = $2",
    )
    .bind(reply_id)
    .bind(user_id)
    .fetch_optional(db)
    .await
    .map_err(ApiError::internal)?
    .ok_or_else(reply_not_found)
}
