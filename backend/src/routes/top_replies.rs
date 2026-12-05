use super::replies::Reply;
use crate::*;

pub(crate) const MAX_TOP_REPLY_SPOTS: usize = 50;

#[derive(Debug, Deserialize)]
pub(crate) struct TopReplyQuery {
    pub(crate) ids: Option<String>,
}

pub(crate) fn parse_top_reply_ids(raw: Option<&str>) -> Result<Vec<String>, ApiError> {
    let mut ids: Vec<String> = Vec::new();
    for id in raw.unwrap_or("").split(',').map(str::trim) {
        if id.is_empty() || ids.iter().any(|seen| seen == id) {
            continue;
        }
        if id.chars().count() > 128 || id.chars().any(char::is_control) {
            return Err(ApiError::BadRequest("Nieprawidłowe id spotu.".into()));
        }
        ids.push(id.to_owned());
    }
    if ids.len() > MAX_TOP_REPLY_SPOTS {
        return Err(ApiError::BadRequest(format!(
            "Najwyżej {MAX_TOP_REPLY_SPOTS} spotów naraz."
        )));
    }
    Ok(ids)
}

/// The most liked root reply of each listed spot the viewer may read, for the
/// comment preview under a post. The visibility rules match list_replies.
pub(crate) async fn list_top_replies(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Query(query): Query<TopReplyQuery>,
) -> Result<Json<Vec<Reply>>, ApiError> {
    let ids = parse_top_reply_ids(query.ids.as_deref())?;
    if ids.is_empty() {
        return Ok(Json(Vec::new()));
    }
    let operator = sees_shadowed_content(&state, &user.0);
    let mut rows = sqlx::query_as::<_, Reply>(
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
            top.likes_count,
            (ul.reply_id IS NOT NULL) AS liked,
            ($3 AND r.author_id IN (SELECT user_id FROM bespotted_shadowed_accounts))
                AS author_shadowed,
            bespotted_mentions_json(r.id, $1) AS mentions
         FROM spots s
         JOIN LATERAL (
            SELECT root.id,
                   (SELECT COUNT(*) FROM reply_likes rl
                    WHERE rl.reply_id = root.id
                      AND rl.user_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts))
                       AS likes_count,
                   root.created_at
            FROM replies root
            WHERE root.spot_id = s.id
              AND root.parent_reply_id IS NULL
              AND root.moderation_hidden_at IS NULL
              AND root.author_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
              AND root.author_id NOT IN (
                  SELECT user_id FROM bespotted_shadowed_accounts
                  WHERE user_id <> $1 AND NOT $3
              )
              AND NOT EXISTS (
                  SELECT 1 FROM blocks root_block
                  WHERE (root_block.blocker_id = $1 AND root_block.blocked_id = root.author_id)
                     OR (root_block.blocker_id = root.author_id AND root_block.blocked_id = $1)
              )
            ORDER BY likes_count DESC, root.created_at ASC, root.id ASC
            LIMIT 1
         ) top ON TRUE
         JOIN replies r ON r.id = top.id
         LEFT JOIN user_profiles up ON up.user_id = r.author_id
         LEFT JOIN reply_likes ul ON ul.reply_id = r.id AND ul.user_id = $1
           AND ul.user_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
         WHERE s.id = ANY($2)
           AND s.moderation_hidden_at IS NULL
           AND s.author_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
           AND s.author_id NOT IN (
                SELECT user_id FROM bespotted_shadowed_accounts WHERE user_id <> $1 AND NOT $3
           )
           AND (s.expires_at > $4 OR s.author_id = $1)
           AND (
                s.visibility = 'public'
                OR s.author_id = $1
                OR (
                    s.visibility = 'followers'
                    AND EXISTS (
                        SELECT 1 FROM follows vf
                        WHERE vf.follower_id = $1 AND vf.following_id = s.author_id
                          AND vf.follower_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
                          AND vf.following_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
                    )
                )
           )
           AND (s.is_anonymous OR NOT EXISTS (
                SELECT 1 FROM blocks b
                WHERE (b.blocker_id = $1 AND b.blocked_id = s.author_id)
                   OR (b.blocker_id = s.author_id AND b.blocked_id = $1)
           ))",
    )
    .bind(&user.0)
    .bind(&ids)
    .bind(operator)
    .bind(Utc::now())
    .fetch_all(&state.db)
    .await
    .map_err(ApiError::internal)?;
    sign_reply_collection(&state, &mut rows);
    Ok(Json(rows))
}
