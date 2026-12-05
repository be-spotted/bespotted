use crate::*;

pub(crate) const MAX_SPOT_TOPICS: usize = 5;
pub(crate) const MAX_SPOT_TOPICS_CHARS: usize = 200;

pub(crate) fn parse_spot_cursor_before(
    value: Option<&str>,
) -> Result<Option<DateTime<Utc>>, ApiError> {
    value
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(|value| {
            DateTime::parse_from_rfc3339(value)
                .map(|date| date.with_timezone(&Utc))
                .map_err(|_| ApiError::BadRequest("Nieprawidłowy kursor listy wpisów.".into()))
        })
        .transpose()
}

pub(crate) fn normalize_topics(raw: String) -> String {
    let mut topics: Vec<String> = Vec::new();
    for topic in raw.split(',') {
        let topic = topic.trim().trim_start_matches('#').to_lowercase();
        if topic.is_empty() {
            continue;
        }
        if !topics.iter().any(|item| item == &topic) {
            topics.push(topic);
        }
    }
    topics.join(",")
}

pub(crate) fn event_media_required() -> ApiError {
    ApiError::BadRequest("Dodaj zdjęcie lub film do wydarzenia.".into())
}

pub(crate) fn validate_spot_topics(raw: String) -> Result<String, ApiError> {
    let topics = normalize_topics(raw);
    let count = topics.split(',').filter(|topic| !topic.is_empty()).count();
    if count > MAX_SPOT_TOPICS {
        return Err(ApiError::BadRequest(format!(
            "Możesz dodać maksymalnie {MAX_SPOT_TOPICS} tematów."
        )));
    }
    if topics.chars().count() > MAX_SPOT_TOPICS_CHARS {
        return Err(ApiError::BadRequest(format!(
            "Tematy nie mogą być dłuższe niż {MAX_SPOT_TOPICS_CHARS} znaków."
        )));
    }
    Ok(topics)
}

pub(crate) async fn write_spot_topics(
    transaction: &mut sqlx::Transaction<'_, Postgres>,
    spot_id: &str,
    topics: &str,
) -> Result<()> {
    sqlx::query("DELETE FROM spot_topics WHERE spot_id = $1")
        .bind(spot_id)
        .execute(&mut **transaction)
        .await?;

    let normalized = normalize_topics(topics.to_owned());
    for topic in normalized.split(',').filter(|value| !value.is_empty()) {
        sqlx::query(
            "INSERT INTO spot_topics (spot_id, topic) VALUES ($1, $2) ON CONFLICT DO NOTHING",
        )
        .bind(spot_id)
        .bind(topic)
        .execute(&mut **transaction)
        .await?;
    }

    Ok(())
}

pub(crate) async fn create_notifications_for_spot(
    transaction: &mut sqlx::Transaction<'_, Postgres>,
    spot: &Spot,
) -> Result<()> {
    // Followers of the author would learn who wrote an anonymous post.
    if spot.is_anonymous {
        return Ok(());
    }
    sqlx::query(
        "INSERT INTO notifications (id, user_id, actor_id, spot_id, kind, created_at)
         SELECT
             $1 || ':' || f.follower_id || ':followed_spot',
             f.follower_id,
             $2,
             $3,
             'followed_spot',
             $4
         FROM follows f
         WHERE f.following_id = $5
           AND f.follower_id <> $6
           AND f.follower_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
           AND f.following_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
           AND f.following_id NOT IN (SELECT user_id FROM bespotted_shadowed_accounts)
           AND NOT EXISTS (
               SELECT 1 FROM blocks b
               WHERE (b.blocker_id = f.follower_id AND b.blocked_id = $7)
                  OR (b.blocker_id = $8 AND b.blocked_id = f.follower_id)
           )
         ON CONFLICT (user_id, spot_id, kind) DO NOTHING",
    )
    .bind(&spot.id)
    .bind(&spot.author_id)
    .bind(&spot.id)
    .bind(spot.created_at)
    .bind(&spot.author_id)
    .bind(&spot.author_id)
    .bind(&spot.author_id)
    .bind(&spot.author_id)
    .execute(&mut **transaction)
    .await?;

    Ok(())
}

pub(crate) async fn ensure_spot_visible_to_user(
    db: &PgPool,
    spot_id: &str,
    user_id: &str,
) -> Result<(), ApiError> {
    ensure_spot_visible(db, spot_id, user_id, false, false).await
}

/// Reading only: the author may still open the replies of their own expired
/// spot, which their profile lists, and the operator a shadowbanned one.
pub(crate) async fn ensure_spot_readable_by_user(
    db: &PgPool,
    spot_id: &str,
    user_id: &str,
    operator: bool,
) -> Result<(), ApiError> {
    ensure_spot_visible(db, spot_id, user_id, true, operator).await
}

async fn ensure_spot_visible(
    db: &PgPool,
    spot_id: &str,
    user_id: &str,
    include_own_expired: bool,
    operator: bool,
) -> Result<(), ApiError> {
    let exists: i64 = sqlx::query_scalar(
        "SELECT COUNT(*)
         FROM spots s
         WHERE s.id = $1
           AND s.moderation_hidden_at IS NULL
           AND s.author_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
           AND s.author_id NOT IN (
                SELECT user_id FROM bespotted_shadowed_accounts WHERE user_id <> $3 AND NOT $6
           )
           AND (s.expires_at > $2 OR ($5 AND s.author_id = $3))
           AND (
                s.visibility = 'public'
                OR s.author_id = $3
                OR (
                    s.visibility = 'followers'
                    AND EXISTS (
                        SELECT 1 FROM follows vf
                        WHERE vf.follower_id = $4 AND vf.following_id = s.author_id
                          AND vf.follower_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
                          AND vf.following_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
                    )
                )
           )
           AND (s.is_anonymous OR NOT EXISTS (
                SELECT 1 FROM blocks b
                WHERE (b.blocker_id = $3 AND b.blocked_id = s.author_id)
                   OR (b.blocker_id = s.author_id AND b.blocked_id = $3)
           ))",
    )
    .bind(spot_id)
    .bind(Utc::now())
    .bind(user_id)
    .bind(user_id)
    .bind(include_own_expired)
    .bind(operator)
    .fetch_one(db)
    .await
    .map_err(ApiError::internal)?;

    if exists == 0 {
        return Err(ApiError::NotFound("Nie znaleziono spotu.".into()));
    }

    Ok(())
}

pub(crate) async fn ensure_reply_visible_to_user(
    db: &PgPool,
    reply_id: &str,
    user_id: &str,
) -> Result<(), ApiError> {
    let visible: bool = sqlx::query_scalar(
        "SELECT EXISTS(
            SELECT 1
            FROM replies r
            JOIN spots s ON s.id = r.spot_id
            LEFT JOIN replies root ON root.id = r.parent_reply_id
            WHERE r.id = $1
              AND r.moderation_hidden_at IS NULL
              AND r.author_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
              AND r.author_id NOT IN (
                    SELECT user_id FROM bespotted_shadowed_accounts WHERE user_id <> $3
              )
              AND s.moderation_hidden_at IS NULL
              AND s.author_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
              AND s.author_id NOT IN (
                    SELECT user_id FROM bespotted_shadowed_accounts WHERE user_id <> $3
              )
              AND s.expires_at > $2
              AND (
                    root.id IS NULL
                    OR (root.moderation_hidden_at IS NULL
                        AND root.author_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
                        AND root.author_id NOT IN (
                            SELECT user_id FROM bespotted_shadowed_accounts WHERE user_id <> $3
                        ))
              )
              AND (
                    s.visibility = 'public'
                    OR s.author_id = $3
                    OR (
                        s.visibility = 'followers'
                        AND EXISTS (
                            SELECT 1 FROM follows vf
                            WHERE vf.follower_id = $3
                              AND vf.following_id = s.author_id
                              AND vf.follower_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
                              AND vf.following_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
                        )
                    )
              )
              AND NOT EXISTS (
                    SELECT 1 FROM blocks b
                    WHERE b.blocker_id IN (CASE WHEN s.is_anonymous THEN NULL ELSE s.author_id END, r.author_id, root.author_id)
                      AND b.blocked_id = $3
                       OR b.blocker_id = $3
                      AND b.blocked_id IN (CASE WHEN s.is_anonymous THEN NULL ELSE s.author_id END, r.author_id, root.author_id)
              )
        )",
    )
    .bind(reply_id)
    .bind(Utc::now())
    .bind(user_id)
    .fetch_one(db)
    .await
    .map_err(ApiError::internal)?;
    if visible {
        Ok(())
    } else {
        Err(ApiError::NotFound("Nie znaleziono komentarza.".into()))
    }
}

pub(crate) async fn lock_spot_for_reply_creation(
    transaction: &mut sqlx::Transaction<'_, Postgres>,
    spot_id: &str,
    user_id: &str,
) -> Result<(), ApiError> {
    let visible: Option<String> = sqlx::query_scalar(
        "SELECT s.id
         FROM spots s
         WHERE s.id = $1
           AND s.moderation_hidden_at IS NULL
           AND s.author_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
           AND s.author_id NOT IN (
                SELECT user_id FROM bespotted_shadowed_accounts WHERE user_id <> $3
           )
           AND s.expires_at > $2
           AND (
                s.visibility = 'public'
                OR s.author_id = $3
                OR (
                    s.visibility = 'followers'
                    AND EXISTS (
                        SELECT 1 FROM follows vf
                        WHERE vf.follower_id = $4 AND vf.following_id = s.author_id
                          AND vf.follower_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
                          AND vf.following_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
                    )
                )
           )
           AND (s.is_anonymous OR NOT EXISTS (
                SELECT 1 FROM blocks b
                WHERE (b.blocker_id = $3 AND b.blocked_id = s.author_id)
                   OR (b.blocker_id = s.author_id AND b.blocked_id = $3)
           ))
         FOR SHARE OF s",
    )
    .bind(spot_id)
    .bind(Utc::now())
    .bind(user_id)
    .bind(user_id)
    .fetch_optional(&mut **transaction)
    .await
    .map_err(ApiError::internal)?;
    if visible.is_none() {
        return Err(ApiError::NotFound("Nie znaleziono spotu.".into()));
    }
    Ok(())
}

pub(crate) async fn ensure_users_not_blocked(
    db: &PgPool,
    first_user_id: &str,
    second_user_id: &str,
) -> Result<(), ApiError> {
    if first_user_id == second_user_id {
        return Ok(());
    }

    let blocked: bool = sqlx::query_scalar(
        "SELECT EXISTS(
            SELECT 1 FROM blocks
            WHERE (blocker_id = $1 AND blocked_id = $2)
               OR (blocker_id = $3 AND blocked_id = $4)
        )",
    )
    .bind(first_user_id)
    .bind(second_user_id)
    .bind(second_user_id)
    .bind(first_user_id)
    .fetch_one(db)
    .await
    .map_err(ApiError::internal)?;

    if blocked {
        Err(ApiError::NotFound("Nie znaleziono użytkownika.".into()))
    } else {
        Ok(())
    }
}
