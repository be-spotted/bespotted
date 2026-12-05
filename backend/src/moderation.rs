use crate::*;

pub(crate) fn parse_bool(value: &str) -> bool {
    matches!(
        value.trim().to_lowercase().as_str(),
        "1" | "true" | "yes" | "on" | "tak"
    )
}

pub(crate) fn normalized_human_text(value: &str) -> String {
    value
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}

pub(crate) fn ensure_human_text(value: &str, field_name: &str) -> Result<(), ApiError> {
    let normalized = normalized_human_text(value);
    if normalized.is_empty() {
        return Ok(());
    }
    let count = |needle: &str| normalized.matches(needle).count();
    // "https://www.x.pl" matches both a scheme and "www.", but it is one link.
    let urls = count("http://") + count("https://") + count("www.")
        - count("http://www.")
        - count("https://www.");
    if urls > 1 {
        return Err(ApiError::BadRequest(format!(
            "{field_name}: wrzuć normalny opis, nie listę linków."
        )));
    }
    let alpha_count = normalized.chars().filter(|c| c.is_alphabetic()).count();
    let unique_alpha = normalized
        .chars()
        .filter(|c| c.is_alphabetic())
        .collect::<std::collections::HashSet<_>>()
        .len();
    if alpha_count >= 12 && unique_alpha <= 3 {
        return Err(ApiError::BadRequest(format!(
            "{field_name}: wygląda jak automatyczny spam."
        )));
    }
    let mut previous = '\0';
    let mut run = 0;
    for ch in normalized.chars() {
        if ch == previous {
            run += 1;
            if run >= 8 {
                return Err(ApiError::BadRequest(format!(
                    "{field_name}: usuń powtarzające się znaki."
                )));
            }
        } else {
            previous = ch;
            run = 1;
        }
    }
    Ok(())
}

pub(crate) async fn ensure_spot_human_pace(
    db: &PgPool,
    user_id: &str,
    caption: &str,
) -> Result<(), ApiError> {
    ensure_spot_pace_within(db, user_id, caption, spot_quota_for(user_id)).await
}

pub(crate) async fn ensure_spot_pace_within(
    db: &PgPool,
    user_id: &str,
    caption: &str,
    quota: SpotQuota,
) -> Result<(), ApiError> {
    ensure_human_text(caption, "Opis spotu")?;
    if !rate_limit_bypassed(user_id) {
        let recent_count: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM spots
             WHERE author_id = $1 AND created_at >= $2",
        )
        .bind(user_id)
        .bind(Utc::now() - ChronoDuration::minutes(10))
        .fetch_one(db)
        .await
        .map_err(ApiError::internal)?;
        if recent_count >= quota.per_ten_minutes {
            return Err(ApiError::TooManyRequests(
                "Zwolnij chwilę. Bespotted ma być dla ludzi, nie do masowego wrzucania pinezek."
                    .into(),
            ));
        }

        let daily_count: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM spots
             WHERE author_id = $1 AND created_at >= $2",
        )
        .bind(user_id)
        .bind(Utc::now() - ChronoDuration::hours(24))
        .fetch_one(db)
        .await
        .map_err(ApiError::internal)?;
        if daily_count >= quota.per_day {
            return Err(ApiError::TooManyRequests(
                "Dzisiejszy limit pinezek wyczerpany. Wróć jutro.".into(),
            ));
        }
    }

    let duplicate_count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM spots
         WHERE author_id = $1
           AND btrim(regexp_replace(lower(caption), '[\\s\\u0085\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000]+', ' ', 'g')) = $2
           AND created_at >= $3",
    )
    .bind(user_id)
    .bind(normalized_human_text(caption))
    .bind(Utc::now() - ChronoDuration::hours(24))
    .fetch_one(db)
    .await
    .map_err(ApiError::internal)?;
    if duplicate_count > 0 {
        return Err(ApiError::BadRequest(
            "Ten sam opis już dziś dodałeś. Napisz konkretniej albo odśwież istniejący spot."
                .into(),
        ));
    }
    // A planned post is not in `spots` yet, so the check above cannot see it.
    let planned_duplicate: bool = sqlx::query_scalar(
        "SELECT EXISTS(
            SELECT 1 FROM scheduled_spots
            WHERE author_id = $1
              AND btrim(regexp_replace(lower(caption), '[\\s\\u0085\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000]+', ' ', 'g')) = $2
        )",
    )
    .bind(user_id)
    .bind(normalized_human_text(caption))
    .fetch_one(db)
    .await
    .map_err(ApiError::internal)?;
    if planned_duplicate {
        return Err(ApiError::BadRequest(
            "Masz już zaplanowany wpis z tym samym opisem. Anuluj go albo zmień opis.".into(),
        ));
    }
    Ok(())
}

pub(crate) async fn ensure_reply_human_pace(
    db: &PgPool,
    user_id: &str,
    spot_id: &str,
    body: &str,
) -> Result<(), ApiError> {
    ensure_human_text(body, "Odpowiedź")?;
    if !rate_limit_bypassed(user_id) {
        let recent_count: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM replies
             WHERE author_id = $1 AND created_at >= $2",
        )
        .bind(user_id)
        .bind(Utc::now() - ChronoDuration::minutes(10))
        .fetch_one(db)
        .await
        .map_err(ApiError::internal)?;
        if recent_count >= 12 {
            return Err(ApiError::TooManyRequests(
                "Zwolnij chwilę z odpowiedziami. Rozmowa ma być ludzka.".into(),
            ));
        }
    }

    let duplicate_count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM replies
         WHERE author_id = $1
           AND spot_id = $2
           AND btrim(regexp_replace(lower(body), '[\\s\\u0085\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000]+', ' ', 'g')) = $3
           AND created_at >= $4",
    )
    .bind(user_id)
    .bind(spot_id)
    .bind(normalized_human_text(body))
    .bind(Utc::now() - ChronoDuration::hours(1))
    .fetch_one(db)
    .await
    .map_err(ApiError::internal)?;
    if duplicate_count > 0 {
        return Err(ApiError::BadRequest(
            "Nie wysyłaj tej samej odpowiedzi kilka razy.".into(),
        ));
    }
    Ok(())
}
