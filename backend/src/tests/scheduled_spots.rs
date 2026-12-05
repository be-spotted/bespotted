use super::duplicate_submit::{count, multipart, png, spot_fields, spot_state, upload_path};
use super::*;
use crate::routes::scheduled_spots::*;

pub(super) fn in_minutes(minutes: i64) -> String {
    (Utc::now() + ChronoDuration::minutes(minutes)).to_rfc3339()
}

pub(super) async fn schedule(
    state: &AppState,
    user: &str,
    caption: &str,
    publish_at: &str,
    media: Option<&[u8]>,
) -> Result<(StatusCode, Json<ScheduledSpot>), ApiError> {
    let mut fields = spot_fields(caption, "52.2297");
    fields.push(("ttl_hours", "6"));
    fields.push(("publish_at", publish_at));
    let form = multipart(state, &fields, media).await;
    schedule_spot(
        State(state.clone()),
        Extension(UserId(user.to_owned())),
        form,
    )
    .await
}

pub(super) async fn make_due(db: &PgPool) {
    sqlx::query("UPDATE scheduled_spots SET publish_at = NOW() - INTERVAL '1 second'")
        .execute(db)
        .await
        .unwrap();
}

#[test]
fn publish_time_must_be_a_near_future_instant() {
    let now = Utc::now();
    let ok = (now + ChronoDuration::hours(2)).to_rfc3339();
    assert!(parse_publish_at(Some(&ok), now).is_ok());
    let right_now = now.to_rfc3339();
    let past = (now - ChronoDuration::hours(1)).to_rfc3339();
    let too_far =
        (now + ChronoDuration::days(MAX_SCHEDULE_AHEAD_DAYS) + ChronoDuration::minutes(5))
            .to_rfc3339();
    for bad in [
        None,
        Some(""),
        Some("jutro o 8"),
        Some(right_now.as_str()),
        Some(past.as_str()),
        Some(too_far.as_str()),
    ] {
        assert!(
            matches!(parse_publish_at(bad, now), Err(ApiError::BadRequest(_))),
            "{bad:?} must be refused"
        );
    }
}

#[test]
fn the_same_post_at_another_time_is_another_post() {
    let at = Utc::now();
    let same = scheduled_fingerprint("post", at);
    assert_eq!(same, scheduled_fingerprint("post", at));
    assert_ne!(
        same,
        scheduled_fingerprint("post", at + ChronoDuration::hours(1))
    );
    assert_ne!(same, scheduled_fingerprint("other", at));
    assert_ne!(same, "post");
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_scheduled_post_is_stored_apart_and_shown_only_to_its_author() {
    let state = spot_state(&["author", "other"]).await;
    sqlx::query(
        "INSERT INTO follows (follower_id, following_id, created_at)
         VALUES ('follower', 'author', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();
    let publish_at = in_minutes(90);

    let (status, Json(scheduled)) =
        schedule(&state, "author", "Kawa jutro rano", &publish_at, None)
            .await
            .unwrap();

    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(scheduled.caption, "Kawa jutro rano");
    assert_eq!(scheduled.ttl_hours, 6);
    assert_eq!(count(&state.db, "SELECT COUNT(*) FROM spots").await, 0);
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM notifications").await,
        0
    );
    let Json(mine) = list_scheduled_spots(State(state.clone()), Extension(UserId("author".into())))
        .await
        .unwrap();
    assert_eq!(mine.len(), 1);
    assert_eq!(mine[0].id, scheduled.id);
    let Json(theirs) =
        list_scheduled_spots(State(state.clone()), Extension(UserId("other".into())))
            .await
            .unwrap();
    assert!(theirs.is_empty());

    let (again_status, Json(again)) =
        schedule(&state, "author", "Kawa jutro rano", &publish_at, None)
            .await
            .unwrap();
    assert_eq!(again_status, StatusCode::OK);
    assert_eq!(again.id, scheduled.id);
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM scheduled_spots").await,
        1
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn scheduling_without_a_valid_time_stores_nothing() {
    let state = spot_state(&["author"]).await;

    let past = schedule(&state, "author", "Za późno", &in_minutes(-5), None).await;
    let far = schedule(
        &state,
        "author",
        "Za daleko",
        &in_minutes(60 * 24 * (MAX_SCHEDULE_AHEAD_DAYS + 1)),
        None,
    )
    .await;

    assert!(matches!(past, Err(ApiError::BadRequest(_))));
    assert!(matches!(far, Err(ApiError::BadRequest(_))));
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM scheduled_spots").await,
        0
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn an_author_can_hold_only_a_few_scheduled_posts_and_cancel_frees_a_slot() {
    let state = spot_state(&["author", "other"]).await;
    // The limit under test is the one on waiting posts, not the ten minute pace.
    sqlx::query(
        "INSERT INTO scheduled_spots
            (id, author_id, latitude, longitude, caption, ttl_hours,
             submit_fingerprint, publish_at)
         SELECT 'waiting-' || n, 'author', 52, 21, 'Wpis ' || n, 6, 'print-' || n,
                NOW() + INTERVAL '1 day'
         FROM generate_series(1, $1) AS n",
    )
    .bind(PERSONAL_SCHEDULED_SPOT_LIMIT as i32)
    .execute(&state.db)
    .await
    .unwrap();

    let over = schedule(&state, "author", "O jeden za dużo", &in_minutes(60), None).await;
    assert!(matches!(over, Err(ApiError::Conflict(_))));

    let foreign = cancel_scheduled_spot(
        State(state.clone()),
        Extension(UserId("other".into())),
        Path("waiting-1".into()),
    )
    .await;
    assert!(matches!(foreign, Err(ApiError::NotFound(_))));
    let cancelled = cancel_scheduled_spot(
        State(state.clone()),
        Extension(UserId("author".into())),
        Path("waiting-1".into()),
    )
    .await
    .unwrap();
    assert_eq!(cancelled, StatusCode::NO_CONTENT);

    let (status, _) = schedule(&state, "author", "Teraz się mieści", &in_minutes(60), None)
        .await
        .unwrap();
    assert_eq!(status, StatusCode::CREATED);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn cancelling_removes_the_stored_media() {
    let state = spot_state(&["author"]).await;
    let (_, Json(scheduled)) = schedule(
        &state,
        "author",
        "Zdjęcie na później",
        &in_minutes(30),
        Some(&png(9)),
    )
    .await
    .unwrap();
    assert!(
        scheduled
            .media_url
            .as_deref()
            .is_some_and(|url| url.contains("signature="))
    );
    let media_url: String = sqlx::query_scalar("SELECT media_url FROM scheduled_spots")
        .fetch_one(&state.db)
        .await
        .unwrap();
    assert!(upload_path(&media_url).exists());

    cancel_scheduled_spot(
        State(state.clone()),
        Extension(UserId("author".into())),
        Path(scheduled.id),
    )
    .await
    .unwrap();

    assert!(!upload_path(&media_url).exists());
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM scheduled_spots").await,
        0
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn the_media_sweep_keeps_files_of_waiting_posts() {
    let state = spot_state(&["author"]).await;
    let root = std::env::temp_dir().join(format!("bespotted-scheduled-{}", Uuid::new_v4()));
    tokio::fs::create_dir_all(&root).await.unwrap();
    for name in ["waiting.jpg", "orphan.jpg"] {
        tokio::fs::write(root.join(name), name.as_bytes())
            .await
            .unwrap();
    }
    sqlx::query(
        "INSERT INTO scheduled_spots
            (id, author_id, latitude, longitude, caption, ttl_hours, image_url,
             media_kind, media_url, media_mime, submit_fingerprint, publish_at)
         VALUES ('waiting', 'author', 52, 21, 'Ze zdjęciem', 6, '/uploads/waiting.jpg',
                 'image', '/uploads/waiting.jpg', 'image/jpeg', 'print',
                 NOW() + INTERVAL '1 day')",
    )
    .execute(&state.db)
    .await
    .unwrap();

    let stats = sweep_media_lifecycle(&state.db, &root, StdDuration::ZERO)
        .await
        .unwrap();

    assert_eq!(stats.orphan_files_removed, 1);
    assert!(root.join("waiting.jpg").exists());
    assert!(!root.join("orphan.jpg").exists());
    tokio::fs::remove_dir_all(root).await.unwrap();
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn export_lists_and_account_deletion_removes_scheduled_posts() {
    let state = spot_state(&["leaver", "stayer"]).await;
    let _ = schedule(&state, "leaver", "Mój plan", &in_minutes(30), None)
        .await
        .unwrap();
    let _ = schedule(&state, "stayer", "Cudzy plan", &in_minutes(30), None)
        .await
        .unwrap();

    let Json(export) =
        export_current_user_data(State(state.clone()), Extension(UserId("leaver".into())))
            .await
            .unwrap();
    assert_eq!(export["scheduledSpots"].as_array().unwrap().len(), 1);
    assert_eq!(export["scheduledSpots"][0]["caption"], "Mój plan");

    let _ = delete_current_user_data(State(state.clone()), Extension(UserId("leaver".into())))
        .await
        .unwrap();

    let authors: Vec<String> = sqlx::query_scalar("SELECT author_id FROM scheduled_spots")
        .fetch_all(&state.db)
        .await
        .unwrap();
    assert_eq!(authors, vec!["stayer"]);
}

async fn seed_model_alert(db: &PgPool, id: &str) -> DateTime<Utc> {
    sqlx::query_scalar(
        "INSERT INTO moderation_cases
            (id, actor_user_id, subject_type, field, content, content_hash, source)
         VALUES ($1, 'author', 'spot', 'caption', 'Tekst z alertem', repeat('a', 63) || $1,
                 'model_alert')
         RETURNING updated_at",
    )
    .bind(id)
    .fetch_one(db)
    .await
    .unwrap()
}

async fn seed_waiting_with_alert(db: &PgPool, id: &str, case_id: &str, opened_at: DateTime<Utc>) {
    sqlx::query(
        "INSERT INTO scheduled_spots
            (id, author_id, latitude, longitude, caption, ttl_hours, submit_fingerprint,
             alert_case_ids, opened_alert_case_ids, opened_alert_cases_at, publish_at)
         VALUES ($1, 'author', 52, 21, 'Tekst z alertem ' || $1, 6, 'print-' || $1,
                 ARRAY[$2], ARRAY[$2], ARRAY[$3::timestamptz], NOW() + INTERVAL '1 day')",
    )
    .bind(id)
    .bind(case_id)
    .bind(opened_at)
    .execute(db)
    .await
    .unwrap();
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn cancelling_removes_only_the_alert_no_other_post_joined() {
    let state = spot_state(&["author"]).await;
    let own_opened = seed_model_alert(&state.db, "1").await;
    let shared_opened = seed_model_alert(&state.db, "2").await;
    seed_waiting_with_alert(&state.db, "own", "1", own_opened).await;
    seed_waiting_with_alert(&state.db, "first", "2", shared_opened).await;
    // The same text sent again joins the case, which moves its updated_at.
    sqlx::query(
        "UPDATE moderation_cases SET updated_at = updated_at + INTERVAL '1 second' WHERE id = '2'",
    )
    .execute(&state.db)
    .await
    .unwrap();

    for id in ["own", "first"] {
        cancel_scheduled_spot(
            State(state.clone()),
            Extension(UserId("author".into())),
            Path(id.into()),
        )
        .await
        .unwrap();
    }

    let left: Vec<String> = sqlx::query_scalar("SELECT id FROM moderation_cases ORDER BY id")
        .fetch_all(&state.db)
        .await
        .unwrap();
    assert_eq!(left, vec!["2"]);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_caption_already_planned_cannot_be_planned_or_posted_again() {
    let state = spot_state(&["author", "other"]).await;
    let _ = schedule(&state, "author", "Ten sam opis", &in_minutes(30), None)
        .await
        .unwrap();

    let planned_again = schedule(&state, "author", "ten  sam OPIS", &in_minutes(90), None).await;
    let posted = super::duplicate_submit::submit_spot(
        &state,
        "author",
        &spot_fields("Ten sam opis", "52.2297"),
        None,
    )
    .await;
    let someone_else = schedule(&state, "other", "Ten sam opis", &in_minutes(30), None).await;

    assert!(matches!(planned_again, Err(ApiError::BadRequest(_))));
    assert!(matches!(posted, Err(ApiError::BadRequest(_))));
    assert!(someone_else.is_ok());
    assert_eq!(count(&state.db, "SELECT COUNT(*) FROM spots").await, 0);
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM scheduled_spots").await,
        2
    );
}
