use super::*;

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn spot_pace_rejects_duplicate_caption_from_same_day() {
    let db = setup_test_db().await;
    sqlx::query(
        "INSERT INTO spots (
            id, latitude, longitude, caption, topics, is_meetup, meetup_at,
            image_url, author_id, author_name, author_avatar, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW())",
    )
    .bind("spot-1")
    .bind(50.0)
    .bind(19.0)
    .bind("Oddam regał z bloku 4")
    .bind("")
    .bind(false)
    .bind(None::<String>)
    .bind(None::<String>)
    .bind("user-1")
    .bind("Marta")
    .bind(None::<String>)
    .execute(&db)
    .await
    .expect("Could not seed duplicate spot");

    let result = ensure_spot_human_pace(&db, "user-1", "  oddam regał z bloku 4  ").await;
    assert!(result.is_err());
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn reply_pace_rejects_duplicate_reply_on_same_spot() {
    let db = setup_test_db().await;
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup,
             author_id, author_name, created_at)
         VALUES ('spot-1', 50, 19, 'Spot', '', FALSE, 'author', 'Author', NOW())",
    )
    .execute(&db)
    .await
    .expect("Could not seed reply parent spot");
    sqlx::query(
        "INSERT INTO replies (
            id, spot_id, author_id, author_name, body, created_at
        ) VALUES ($1, $2, $3, $4, $5, NOW())",
    )
    .bind("reply-1")
    .bind("spot-1")
    .bind("user-1")
    .bind("Marta")
    .bind("Moge odebrac po 18")
    .execute(&db)
    .await
    .expect("Could not seed duplicate reply");

    let result = ensure_reply_human_pace(&db, "user-1", "spot-1", "  moge odebrac po 18  ").await;
    assert!(result.is_err());
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn the_official_quota_raises_the_counts_and_stays_bounded() {
    let db = setup_test_db().await;
    for index in 0..PERSONAL_SPOT_QUOTA.per_ten_minutes {
        sqlx::query(
            "INSERT INTO spots
                (id, latitude, longitude, caption, topics, is_meetup,
                 author_id, author_name, created_at)
             VALUES ($1, 51.1, 17.03, $2, '', FALSE, 'team', 'Bespotted', NOW())",
        )
        .bind(format!("team-spot-{index}"))
        .bind(format!("Wydarzenie numer {index} na kampusie"))
        .execute(&db)
        .await
        .expect("Could not seed spot");
    }
    let caption = "Kolejne wydarzenie na kampusie w piątek";

    let personal = ensure_spot_pace_within(&db, "team", caption, PERSONAL_SPOT_QUOTA).await;
    assert!(matches!(personal, Err(ApiError::TooManyRequests(_))));
    ensure_spot_pace_within(&db, "team", caption, OFFICIAL_SPOT_QUOTA)
        .await
        .expect("the official quota allows a batch");

    let tight_day = SpotQuota {
        per_day: PERSONAL_SPOT_QUOTA.per_ten_minutes,
        ..OFFICIAL_SPOT_QUOTA
    };
    let capped = ensure_spot_pace_within(&db, "team", caption, tight_day).await;
    assert!(matches!(capped, Err(ApiError::TooManyRequests(_))));
    // The duplicate check does not depend on the quota.
    let duplicate = ensure_spot_pace_within(
        &db,
        "team",
        "Wydarzenie numer 0 na kampusie",
        OFFICIAL_SPOT_QUOTA,
    )
    .await;
    assert!(duplicate.is_err());
}

#[test]
fn an_account_outside_the_official_list_keeps_the_personal_quota() {
    assert_eq!(spot_quota_for("someone-not-listed"), PERSONAL_SPOT_QUOTA);
}
