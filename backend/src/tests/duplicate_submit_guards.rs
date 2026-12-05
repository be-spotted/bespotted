use super::duplicate_submit::*;
use super::*;
use crate::routes::duplicate_submit::*;

async fn fill_spot_rate_limit(db: &PgPool, user: &str, events: i64) {
    for index in 0..events {
        sqlx::query(
            "INSERT INTO rate_limit_events (id, user_id, action, created_at)
             VALUES ($1, $2, $3, NOW())",
        )
        .bind(format!("event-{user}-{index}"))
        .bind(user)
        .bind(SPOT_CREATE_ACTION)
        .execute(db)
        .await
        .unwrap();
    }
}

fn corrupt_png() -> Vec<u8> {
    let mut bytes = vec![0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a];
    bytes.extend_from_slice(&[0xde, 0xad, 0xbe, 0xef, 0x00, 0x01]);
    bytes
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn limited_user_with_corrupt_image_gets_429_before_any_decoding() {
    let state = spot_state(&["limited", "free"]).await;
    fill_spot_rate_limit(&state.db, "limited", 5).await;
    let corrupt = corrupt_png();
    let fields = spot_fields("Zepsute zdjecie", "52.2297");

    let limited = submit_spot(&state, "limited", &fields, Some(&corrupt)).await;
    assert!(matches!(limited, Err(ApiError::TooManyRequests(_))));

    let free = submit_spot(&state, "free", &fields, Some(&corrupt)).await;
    assert!(matches!(free, Err(ApiError::BadRequest(_))));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn limited_user_with_a_recent_spot_still_gets_429_for_new_content() {
    let state = spot_state(&["limited"]).await;
    let fields = spot_fields("Piaty wpis", "52.2297");
    let _ = submit_spot(&state, "limited", &fields, None).await.unwrap();
    fill_spot_rate_limit(&state.db, "limited", 4).await;

    let corrupt = corrupt_png();
    let other = spot_fields("Szosty wpis", "52.2297");
    let blocked = submit_spot(&state, "limited", &other, Some(&corrupt)).await;
    assert!(matches!(blocked, Err(ApiError::TooManyRequests(_))));

    let (status, _) = submit_spot(&state, "limited", &fields, None).await.unwrap();
    assert_eq!(status, StatusCode::OK);
    assert_eq!(count(&state.db, "SELECT COUNT(*) FROM spots").await, 1);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn slow_twin_still_sees_a_row_committed_after_it_was_received() {
    let state = spot_state(&["author"]).await;
    let mut winner = test_spot("winner", "author", None);
    winner.created_at = Utc::now() - ChronoDuration::seconds(70);
    let received_before_winner_finished = Utc::now() - ChronoDuration::seconds(100);
    assert!(
        persist_new_spot_once(&state, &winner, "slow", Utc::now())
            .await
            .unwrap()
            .is_none()
    );

    let loser = test_spot("loser", "author", None);
    let existing =
        persist_new_spot_once(&state, &loser, "slow", received_before_winner_finished).await;
    assert_eq!(existing.unwrap().as_deref(), Some("winner"));

    let later = persist_new_spot_once(&state, &loser, "slow", Utc::now()).await;
    assert!(later.unwrap().is_none());
    assert_eq!(count(&state.db, "SELECT COUNT(*) FROM spots").await, 2);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn slow_twin_reply_lookup_uses_the_time_the_request_was_received() {
    let state = spot_state(&["responder"]).await;
    seed_reply_spot(&state.db).await;
    sqlx::query(
        "INSERT INTO replies (id, spot_id, author_id, author_name, body, created_at)
         VALUES ('first', 'reply-spot', 'responder', 'R', 'Wolna', NOW() - INTERVAL '70 seconds')",
    )
    .execute(&state.db)
    .await
    .unwrap();

    let find = |received_at| {
        find_recent_duplicate_reply(
            &state.db,
            "responder",
            "reply-spot",
            None,
            "Wolna",
            received_at,
        )
    };
    let early = find(Utc::now() - ChronoDuration::seconds(100))
        .await
        .unwrap();
    assert_eq!(early.unwrap().id, "first");
    assert!(find(Utc::now()).await.unwrap().is_none());
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn race_loser_media_is_removed_and_winner_media_stays() {
    let state = spot_state(&["author"]).await;
    let mut stored = Vec::new();
    for color in [30, 90] {
        let upload =
            validate_media_upload(&state.media_processing_semaphore, "image/png", png(color))
                .await
                .unwrap();
        let guard = moderation_media::guard(&state, "author");
        stored.push(
            process_media_upload(upload, state.media_processing_semaphore.clone(), &guard)
                .await
                .unwrap()
                .media_url,
        );
    }
    let winner = test_spot("winner", "author", Some(&stored[0]));
    let loser = test_spot("loser", "author", Some(&stored[1]));

    assert!(
        persist_new_spot_once(&state, &winner, "media", Utc::now())
            .await
            .unwrap()
            .is_none()
    );
    let existing = persist_new_spot_once(&state, &loser, "media", Utc::now()).await;
    assert_eq!(existing.unwrap().as_deref(), Some("winner"));

    assert!(upload_path(&stored[0]).exists());
    assert!(!upload_path(&stored[1]).exists());
    remove_uploaded_file(Some(&stored[0])).await;
}

async fn events(db: &PgPool, action: &str) -> i64 {
    sqlx::query_scalar("SELECT COUNT(*) FROM rate_limit_events WHERE action = $1")
        .bind(action)
        .fetch_one(db)
        .await
        .unwrap()
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn invalid_upload_flood_is_capped_by_the_attempt_bucket() {
    let state = spot_state(&["flooder"]).await;
    let image = png(10);
    let fields = spot_fields("Za duzy upload", "999");

    for _ in 0..15 {
        let result = submit_spot(&state, "flooder", &fields, Some(&image)).await;
        assert!(matches!(result, Err(ApiError::BadRequest(_))));
    }
    let blocked = submit_spot(&state, "flooder", &fields, Some(&image)).await;
    assert!(matches!(blocked, Err(ApiError::TooManyRequests(_))));
    assert_eq!(events(&state.db, "spot_create_attempt").await, 15);
    assert_eq!(events(&state.db, SPOT_CREATE_ACTION).await, 0);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn genuine_retry_still_returns_200_while_the_attempt_budget_lasts() {
    let state = spot_state(&["author"]).await;
    let bad = spot_fields("Zly", "999");
    for _ in 0..12 {
        assert!(submit_spot(&state, "author", &bad, None).await.is_err());
    }
    let fields = spot_fields("Prawdziwy wpis", "52.2297");
    let (first, _) = submit_spot(&state, "author", &fields, None).await.unwrap();
    let (retry, _) = submit_spot(&state, "author", &fields, None).await.unwrap();
    assert_eq!(first, StatusCode::CREATED);
    assert_eq!(retry, StatusCode::OK);
    assert_eq!(events(&state.db, SPOT_CREATE_ACTION).await, 1);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn more_media_fields_than_pictures_allowed_are_rejected_without_spending_a_create_slot() {
    let state = spot_state(&["author"]).await;
    let image = png(50);
    let form = multipart_files(
        &state,
        &spot_fields("Pięć plików", "52.2297"),
        &[
            ("image", &image),
            ("media", &image),
            ("media", &image),
            ("media", &image),
            ("media", &image),
        ],
    )
    .await;

    let result = create_spot(
        State(state.clone()),
        Extension(UserId("author".to_owned())),
        form,
    )
    .await;

    assert!(matches!(result, Err(ApiError::BadRequest(_))));
    assert_eq!(count(&state.db, "SELECT COUNT(*) FROM spots").await, 0);
    assert_eq!(events(&state.db, SPOT_CREATE_ACTION).await, 0);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn editing_a_spot_clears_its_fingerprint_so_the_old_text_can_be_posted_again() {
    let state = spot_state(&["author"]).await;
    let fields = spot_fields("Opis A", "52.2297");
    let (_, Json(first)) = submit_spot(&state, "author", &fields, None).await.unwrap();

    let _ = update_spot(
        State(state.clone()),
        Extension(UserId("author".to_owned())),
        Path(first.id.clone()),
        Json(SpotUpdate {
            caption: "Opis B".into(),
            topics: String::new(),
            is_meetup: false,
            meetup_at: None,
            meetup_starts_at: None,
            ttl_hours: Some(24),
            visibility: "public".into(),
        }),
    )
    .await
    .unwrap();

    let (status, Json(second)) = submit_spot(&state, "author", &fields, None).await.unwrap();
    assert_eq!(status, StatusCode::CREATED);
    assert_ne!(first.id, second.id);
    assert_eq!(count(&state.db, "SELECT COUNT(*) FROM spots").await, 2);
}
