use super::*;
use axum::extract::FromRequest;

fn spot_lookup(id: &str) -> Query<SpotQuery> {
    Query(SpotQuery {
        lat: None,
        lng: None,
        id: Some(id.to_owned()),
        following_only: None,
        hide_official: None,
        saved_only: None,
        topic: None,
        meetup_only: None,
        cursor_before: None,
        cursor_distance: None,
        cursor_id: None,
        sort: None,
        min_distance_km: None,
        radius_km: None,
        limit: None,
    })
}

async fn multipart(state: &AppState, fields: &[(&str, &str)]) -> Multipart {
    let boundary = "bespotted-anonymous-boundary";
    let mut body = String::new();
    for (name, value) in fields {
        body.push_str(&format!(
            "--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"\r\n\r\n{value}\r\n"
        ));
    }
    body.push_str(&format!("--{boundary}--\r\n"));
    let request = Request::builder()
        .method("POST")
        .uri("/api/spots")
        .header(
            header::CONTENT_TYPE,
            format!("multipart/form-data; boundary={boundary}"),
        )
        .body(Body::from(body))
        .unwrap();
    Multipart::from_request(request, state).await.unwrap()
}

async fn seed_spots_by_author(db: &PgPool) {
    seed_user_profile(db, "author", "Author").await;
    seed_user_profile(db, "viewer", "Viewer").await;
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, author_id,
             author_name, created_at, expires_at, visibility, is_anonymous)
         VALUES
            ('named-spot', 52, 21, 'Named', '', FALSE, 'author', 'Author',
             NOW(), NOW() + INTERVAL '1 day', 'public', FALSE),
            ('anon-spot', 52, 21, 'Anon', '', FALSE, 'author', 'Author',
             NOW(), NOW() + INTERVAL '1 day', 'public', TRUE)",
    )
    .execute(db)
    .await
    .unwrap();
}

async fn visible_ids(state: &AppState, viewer: &str) -> Vec<String> {
    let mut ids = Vec::new();
    for id in ["named-spot", "anon-spot"] {
        let found = list_spots(
            State(state.clone()),
            Extension(UserId(viewer.to_owned())),
            spot_lookup(id),
        )
        .await
        .unwrap()
        .0;
        ids.extend(found.into_iter().map(|spot| spot.id));
    }
    ids
}

#[test]
fn coordinates_round_to_a_fixed_grid() {
    assert_eq!(round_anonymous_coordinate(50.3228022), 50.323);
    assert_eq!(round_anonymous_coordinate(19.2034999), 19.203);
    assert_eq!(round_anonymous_coordinate(-0.0004), 0.0);
    assert_eq!(round_anonymous_coordinate(180.0), 180.0);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_block_in_either_direction_cannot_reveal_an_anonymous_author() {
    for (blocker, blocked) in [("viewer", "author"), ("author", "viewer")] {
        let db = setup_test_db().await;
        seed_spots_by_author(&db).await;
        let state = test_state(db);
        sqlx::query("INSERT INTO blocks VALUES ($1, $2, NOW())")
            .bind(blocker)
            .bind(blocked)
            .execute(&state.db)
            .await
            .unwrap();

        assert_eq!(visible_ids(&state, "viewer").await, vec!["anon-spot"]);
        ensure_spot_visible_to_user(&state.db, "anon-spot", "viewer")
            .await
            .expect("anonymous spot stays visible");
        assert!(
            ensure_spot_visible_to_user(&state.db, "named-spot", "viewer")
                .await
                .is_err(),
            "a named spot still honours the block"
        );

        for (reply_id, spot_id) in [("reply-anon", "anon-spot"), ("reply-named", "named-spot")] {
            sqlx::query(
                "INSERT INTO replies (id, spot_id, author_id, author_name, body, created_at)
                 VALUES ($1, $2, 'third', 'Third', 'Hej', NOW())",
            )
            .bind(reply_id)
            .bind(spot_id)
            .execute(&state.db)
            .await
            .unwrap();
        }
        ensure_reply_visible_to_user(&state.db, "reply-anon", "viewer")
            .await
            .expect("a reply under an anonymous spot stays visible");
        assert!(
            ensure_reply_visible_to_user(&state.db, "reply-named", "viewer")
                .await
                .is_err()
        );

        let mut transaction = state.db.begin().await.unwrap();
        lock_spot_for_reply_creation(&mut transaction, "anon-spot", "viewer")
            .await
            .expect("replying under an anonymous spot stays allowed");
    }
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn creating_an_anonymous_spot_stores_a_rounded_public_position() {
    let db = setup_test_db().await;
    let state = test_state(db);
    seed_current_legal_acceptance(&state.db, "author").await;
    let fields = [
        ("latitude", "50.3228022"),
        ("longitude", "19.2034999"),
        ("caption", "Uwaga na zamknięte przejście przy bramie"),
        ("author_name", "Author"),
        ("is_anonymous", "true"),
    ];
    let (_, Json(spot)) = create_spot(
        State(state.clone()),
        Extension(UserId("author".into())),
        multipart(&state, &fields).await,
    )
    .await
    .unwrap();
    assert_eq!((spot.latitude, spot.longitude), (50.323, 19.203));
    let stored: (f64, f64) = sqlx::query_as("SELECT latitude, longitude FROM spots WHERE id = $1")
        .bind(&spot.id)
        .fetch_one(&state.db)
        .await
        .unwrap();
    assert_eq!(stored, (50.323, 19.203));

    let followers_only = [
        ("latitude", "50.1"),
        ("longitude", "19.1"),
        ("caption", "Drugi wpis tylko dla obserwujących"),
        ("author_name", "Author"),
        ("is_anonymous", "true"),
        ("visibility", "followers"),
    ];
    let rejected = create_spot(
        State(state.clone()),
        Extension(UserId("author".into())),
        multipart(&state, &followers_only).await,
    )
    .await;
    assert!(matches!(rejected, Err(ApiError::BadRequest(_))));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn an_anonymous_spot_cannot_be_edited_to_followers_only() {
    let db = setup_test_db().await;
    seed_spots_by_author(&db).await;
    let state = test_state(db);
    seed_current_legal_acceptance(&state.db, "author").await;
    let request = |visibility: &str| SpotUpdate {
        caption: "Nowy opis wpisu anonimowego".into(),
        topics: String::new(),
        is_meetup: false,
        meetup_at: None,
        meetup_starts_at: None,
        ttl_hours: Some(24),
        visibility: visibility.to_owned(),
    };
    let rejected = update_spot(
        State(state.clone()),
        Extension(UserId("author".into())),
        Path("anon-spot".into()),
        Json(request("followers")),
    )
    .await;
    assert!(matches!(rejected, Err(ApiError::BadRequest(_))));
    let _ = update_spot(
        State(state.clone()),
        Extension(UserId("author".into())),
        Path("named-spot".into()),
        Json(request("followers")),
    )
    .await
    .expect("a named spot may be followers only");
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn the_migration_coarsens_existing_rows_and_forbids_private_anonymous_spots() {
    let db = setup_isolated_test_db().await;
    run_database_migrations(&db).await.unwrap();
    let insert = |id: &'static str, anonymous: bool, visibility: &'static str| {
        sqlx::query(
            "INSERT INTO spots
                (id, latitude, longitude, caption, topics, is_meetup, author_id, author_name,
                 created_at, expires_at, visibility, is_anonymous, submit_fingerprint)
             VALUES ($1, 50.3228022, 19.2034999, 'x', '', FALSE, 'author', 'Author',
                 NOW(), NOW() + INTERVAL '1 day', $2, $3, 'old')",
        )
        .bind(id)
        .bind(visibility)
        .bind(anonymous)
    };
    assert!(
        insert("forbidden", true, "followers")
            .execute(&db)
            .await
            .is_err()
    );

    sqlx::query("ALTER TABLE spots DROP CONSTRAINT spots_anonymous_is_public")
        .execute(&db)
        .await
        .unwrap();
    insert("anon", true, "followers")
        .execute(&db)
        .await
        .unwrap();
    insert("named", false, "followers")
        .execute(&db)
        .await
        .unwrap();
    sqlx::raw_sql(include_str!(
        "../../migrations/20261106100000_anonymous_spots_public.sql"
    ))
    .execute(&db)
    .await
    .unwrap();

    let read = |id: &'static str| {
        sqlx::query_as::<_, (f64, f64, String, Option<String>)>(
            "SELECT latitude, longitude, visibility, submit_fingerprint FROM spots WHERE id = $1",
        )
        .bind(id)
    };
    assert_eq!(
        read("anon").fetch_one(&db).await.unwrap(),
        (50.323, 19.203, "public".to_owned(), None)
    );
    assert_eq!(
        read("named").fetch_one(&db).await.unwrap(),
        (
            50.3228022,
            19.2034999,
            "followers".to_owned(),
            Some("old".to_owned())
        )
    );
}
