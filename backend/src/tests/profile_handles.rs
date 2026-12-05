use super::*;

async fn handle_of(db: &PgPool, user_id: &str) -> String {
    sqlx::query_scalar("SELECT handle FROM user_profiles WHERE user_id = $1")
        .bind(user_id)
        .fetch_one(db)
        .await
        .unwrap()
}

async fn create_profile(
    state: &AppState,
    user_id: &str,
    display_name: Option<&str>,
    handle: Option<&str>,
) -> Result<CreatedProfile, ApiError> {
    create_current_user_profile(
        State(state.clone()),
        Extension(UserId(user_id.into())),
        Json(CreateProfile {
            display_name: display_name.map(str::to_owned),
            handle: handle.map(str::to_owned),
            use_sign_in_avatar: None,
        }),
    )
    .await
    .map(|Json(created)| created)
}

async fn suggestion(state: &AppState, user_id: &str, name: &str) -> Option<String> {
    suggest_profile_handle(
        State(state.clone()),
        Extension(UserId(user_id.into())),
        Query(HandleSuggestionQuery {
            name: Some(name.into()),
        }),
    )
    .await
    .unwrap()
    .0
    .handle
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_new_profile_gets_a_readable_handle_without_diacritics_or_collisions() {
    let db = setup_test_db().await;
    for (id, name) in [
        ("jan", "Jan Kowalski"),
        ("jan-again", "Jan Kowalski"),
        ("jan-third", "jan  kowalski!"),
        ("lukasz", "Łukasz Żółć-Świętochowski"),
        ("upper", "ŁUCJA ŚLĄSKA"),
        ("long", "Konstantynopolitańczykowianeczka Nowak"),
        ("long-again", "Konstantynopolitańczykowianeczka Nowak"),
        ("digits", "2024 Ola"),
        ("emoji", "🙂🙂"),
        ("short", "Jo"),
        ("reserved", "Admin"),
    ] {
        seed_user_profile(&db, id, name).await;
    }

    let expected = [
        ("jan", "jan_kowalski"),
        ("jan-again", "jan_kowalski2"),
        ("jan-third", "jan_kowalski3"),
        ("lukasz", "lukasz_zolc_swietoch"),
        ("upper", "lucja_slaska"),
        ("long", "konstantynopolitancz"),
        ("long-again", "konstantynopolitanc2"),
        ("digits", "ola"),
        ("emoji", "spotter"),
        ("short", "spotter2"),
        ("reserved", "spotter3"),
    ];
    for (id, handle) in expected {
        let stored = handle_of(&db, id).await;
        assert_eq!(stored, handle, "{id}");
        assert_eq!(validate_profile_handle(&stored).unwrap(), stored);
    }

    sqlx::query("UPDATE user_profiles SET display_name = 'Inna Nazwa' WHERE user_id = 'jan'")
        .execute(&db)
        .await
        .unwrap();
    assert_eq!(handle_of(&db, "jan").await, "jan_kowalski");
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn the_migration_replaces_random_handles_and_keeps_chosen_ones() {
    let db = setup_test_db().await;
    seed_user_profile(&db, "random", "Łukasz Nowak").await;
    seed_user_profile(&db, "chosen", "Łukasz Nowak").await;
    for update in [
        "UPDATE user_profiles SET handle = 'u_' || substr(md5(user_id), 1, 18)
         WHERE user_id = 'random'",
        "UPDATE user_profiles SET handle = 'lukasz_nowak' WHERE user_id = 'chosen'",
    ] {
        sqlx::query(update).execute(&db).await.unwrap();
    }

    sqlx::raw_sql(include_str!(
        "../../migrations/20261112100000_readable_handles.sql"
    ))
    .execute(&db)
    .await
    .unwrap();

    assert_eq!(handle_of(&db, "random").await, "lukasz_nowak2");
    assert_eq!(handle_of(&db, "chosen").await, "lukasz_nowak");
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn first_run_suggests_a_free_handle_and_creates_the_profile_once() {
    let state = test_state(setup_test_db().await);
    seed_user_profile(&state.db, "taken", "Jan Kowalski").await;
    for id in ["new", "picker", "late"] {
        seed_current_legal_acceptance(&state.db, id).await;
    }

    assert_eq!(
        suggestion(&state, "new", "Jan Kowalski").await.as_deref(),
        Some("jan_kowalski2")
    );
    assert_eq!(suggestion(&state, "taken", "Jan Kowalski").await, None);

    let created = create_profile(&state, "new", Some("Jan Kowalski"), None)
        .await
        .unwrap();
    assert!(created.created);
    assert_eq!(created.handle, "jan_kowalski2");
    let again = create_profile(&state, "new", Some("Ktoś Inny"), Some("inny_tag"))
        .await
        .unwrap();
    assert!(!again.created);
    assert_eq!(again.handle, "jan_kowalski2");

    let conflict = create_profile(&state, "picker", Some("Jan"), Some("@Jan_Kowalski")).await;
    assert!(
        matches!(conflict, Err(ApiError::Conflict(message)) if message == "Ten tag jest już zajęty.")
    );
    let picked = create_profile(&state, "picker", Some("Jan"), Some("@Janek"))
        .await
        .unwrap();
    assert_eq!(picked.handle, "janek");

    let unnamed = create_profile(&state, "late", None, None).await.unwrap();
    assert_eq!(unnamed.handle, "uzytkownik_late");

    let without_terms = create_profile(&state, "no-terms", Some("Ala"), None).await;
    assert!(without_terms.is_err());
}
