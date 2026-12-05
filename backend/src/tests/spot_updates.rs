use super::*;

async fn seed_editable_spot(db: &PgPool) {
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, meetup_at,
             author_id, author_name, created_at, expires_at, visibility)
         VALUES
            ('editable', 52.1, 21.1, 'Stary opis', 'stary', FALSE, NULL,
             'owner', 'Owner', NOW(), NOW() - INTERVAL '1 day', 'public')",
    )
    .execute(db)
    .await
    .unwrap();
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn owner_can_edit_expired_spot_and_reactivate_it() {
    let db = setup_test_db().await;
    register_authenticated_account(&db, "owner").await.unwrap();
    seed_current_legal_acceptance(&db, "owner").await;
    seed_user_profile(&db, "owner", "Owner").await;
    seed_editable_spot(&db).await;
    sqlx::query("UPDATE spots SET image_url = '/uploads/editable.jpg' WHERE id = 'editable'")
        .execute(&db)
        .await
        .unwrap();
    let state = test_state(db);
    let started_at = Utc::now();

    let updated = update_spot(
        State(state.clone()),
        Extension(UserId("owner".into())),
        Path("editable".into()),
        Json(SpotUpdate {
            caption: "  Nowy opis spotkania  ".into(),
            topics: " Park, Sąsiedzi,park ".into(),
            is_meetup: true,
            meetup_at: Some("  dziś o 18:00  ".into()),
            meetup_starts_at: None,
            ttl_hours: Some(12),
            visibility: "followers".into(),
        }),
    )
    .await
    .unwrap()
    .0;

    assert_eq!(updated.caption, "Nowy opis spotkania");
    assert_eq!(updated.topics, "park,sąsiedzi");
    assert!(updated.is_meetup);
    assert_eq!(updated.meetup_at.as_deref(), Some("dziś o 18:00"));
    assert_eq!(updated.visibility, "followers");
    assert!(updated.mine);
    let remaining = updated.expires_at - started_at;
    assert!(remaining >= ChronoDuration::hours(12));
    assert!(remaining < ChronoDuration::hours(12) + ChronoDuration::minutes(1));

    let topics: Vec<String> = sqlx::query_scalar(
        "SELECT topic FROM spot_topics WHERE spot_id = 'editable' ORDER BY topic",
    )
    .fetch_all(&state.db)
    .await
    .unwrap();
    assert_eq!(topics, vec!["park", "sąsiedzi"]);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn edit_cannot_turn_a_spot_without_media_into_an_event() {
    let db = setup_test_db().await;
    register_authenticated_account(&db, "owner").await.unwrap();
    seed_current_legal_acceptance(&db, "owner").await;
    seed_user_profile(&db, "owner", "Owner").await;
    seed_editable_spot(&db).await;
    let state = test_state(db);

    let result = update_spot(
        State(state.clone()),
        Extension(UserId("owner".into())),
        Path("editable".into()),
        Json(SpotUpdate {
            caption: "Teraz wydarzenie".into(),
            topics: "".into(),
            is_meetup: true,
            meetup_at: Some("dziś o 18:00".into()),
            meetup_starts_at: None,
            ttl_hours: None,
            visibility: "public".into(),
        }),
    )
    .await;

    assert!(matches!(result, Err(ApiError::BadRequest(message)) if message.contains("wydarzenia")));
    let is_meetup: bool = sqlx::query_scalar("SELECT is_meetup FROM spots WHERE id = 'editable'")
        .fetch_one(&state.db)
        .await
        .unwrap();
    assert!(!is_meetup);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn another_user_cannot_edit_someone_elses_spot() {
    let db = setup_test_db().await;
    register_authenticated_account(&db, "other").await.unwrap();
    seed_current_legal_acceptance(&db, "other").await;
    seed_editable_spot(&db).await;
    let state = test_state(db);

    let result = update_spot(
        State(state),
        Extension(UserId("other".into())),
        Path("editable".into()),
        Json(SpotUpdate {
            caption: "Przejęty wpis".into(),
            topics: "".into(),
            is_meetup: false,
            meetup_at: None,
            meetup_starts_at: None,
            ttl_hours: Some(24),
            visibility: "public".into(),
        }),
    )
    .await;

    assert!(matches!(result, Err(ApiError::NotFound(_))));
}

fn caption_only_edit(caption: &str) -> SpotUpdate {
    SpotUpdate {
        caption: caption.into(),
        topics: "stary".into(),
        is_meetup: false,
        meetup_at: None,
        meetup_starts_at: None,
        ttl_hours: None,
        visibility: "public".into(),
    }
}

async fn stored_expiry(db: &PgPool) -> DateTime<Utc> {
    sqlx::query_scalar("SELECT expires_at FROM spots WHERE id = 'editable'")
        .fetch_one(db)
        .await
        .unwrap()
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn an_edit_without_ttl_keeps_the_spot_expiry() {
    let db = setup_test_db().await;
    register_authenticated_account(&db, "owner").await.unwrap();
    seed_current_legal_acceptance(&db, "owner").await;
    seed_user_profile(&db, "owner", "Owner").await;
    seed_editable_spot(&db).await;
    sqlx::query("UPDATE spots SET expires_at = NOW() + INTERVAL '5 hours' WHERE id = 'editable'")
        .execute(&db)
        .await
        .unwrap();
    let state = test_state(db);
    let before = stored_expiry(&state.db).await;

    let updated = update_spot(
        State(state.clone()),
        Extension(UserId("owner".into())),
        Path("editable".into()),
        Json(caption_only_edit("Poprawiona literówka")),
    )
    .await
    .unwrap()
    .0;

    assert_eq!(updated.caption, "Poprawiona literówka");
    assert_eq!(updated.expires_at, before);
    assert_eq!(stored_expiry(&state.db).await, before);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn an_edit_without_ttl_does_not_revive_an_expired_spot() {
    let db = setup_test_db().await;
    register_authenticated_account(&db, "owner").await.unwrap();
    seed_current_legal_acceptance(&db, "owner").await;
    seed_user_profile(&db, "owner", "Owner").await;
    seed_editable_spot(&db).await;
    let state = test_state(db);
    let before = stored_expiry(&state.db).await;

    let updated = update_spot(
        State(state.clone()),
        Extension(UserId("owner".into())),
        Path("editable".into()),
        Json(caption_only_edit("Nowy opis")),
    )
    .await
    .unwrap()
    .0;

    let after = stored_expiry(&state.db).await;
    assert_eq!(updated.expires_at, before);
    assert_eq!(after, before);
    assert!(after < Utc::now());
}

#[test]
fn update_requests_from_old_and_new_clients_parse() {
    let old: SpotUpdate = serde_json::from_str(
        r#"{"caption":"a","topics":"","isMeetup":false,"meetupAt":null,"ttlHours":24,"visibility":"public"}"#,
    )
    .unwrap();
    assert_eq!(old.ttl_hours, Some(24));
    let new: SpotUpdate = serde_json::from_str(
        r#"{"caption":"a","topics":"","isMeetup":false,"meetupAt":null,"visibility":"public"}"#,
    )
    .unwrap();
    assert_eq!(new.ttl_hours, None);
}
