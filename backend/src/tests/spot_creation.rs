use super::*;
use axum::extract::FromRequest;

// tests/mod.rs is at the file size limit, so this module hangs off spot creation.
#[path = "mentions.rs"]
mod mentions;

fn multipart_body(boundary: &str, fields: &[(&str, &str)]) -> String {
    let mut body = String::new();
    for (name, value) in fields {
        body.push_str(&format!("--{boundary}\r\n"));
        body.push_str(&format!(
            "Content-Disposition: form-data; name=\"{name}\"\r\n\r\n"
        ));
        body.push_str(value);
        body.push_str("\r\n");
    }
    body.push_str(&format!("--{boundary}--\r\n"));
    body
}

async fn spot_multipart(state: &AppState, fields: &[(&str, &str)]) -> Multipart {
    let boundary = "bespotted-spot-integration-boundary";
    let request = Request::builder()
        .method("POST")
        .uri("/api/spots")
        .header(
            header::CONTENT_TYPE,
            format!("multipart/form-data; boundary={boundary}"),
        )
        .body(Body::from(multipart_body(boundary, fields)))
        .unwrap();
    Multipart::from_request(request, state)
        .await
        .expect("Multipart request should parse")
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn create_spot_accepts_saved_local_avatar_and_persists_map_contract() {
    let db = setup_test_db().await;
    let state = test_state(db);
    let user_id = "spot-creator";
    seed_current_legal_acceptance(&state.db, user_id).await;
    sqlx::query(
        "INSERT INTO user_profiles
            (user_id, display_name, bio, avatar_url, updated_at)
         VALUES ($1, 'Adam z profilu', 'Bio', '/uploads/avatars/saved.jpg', NOW())",
    )
    .bind(user_id)
    .execute(&state.db)
    .await
    .unwrap();

    let multipart = spot_multipart(
        &state,
        &[
            ("latitude", "52.2297"),
            ("longitude", "21.0122"),
            ("caption", "Kawa przy zaznaczonej pinezce"),
            ("topics", " Kawa, #kawa, park, sąsiedzi "),
            ("meetup_at", "dzisiaj o 18:00"),
            ("ttl_hours", "24"),
            ("visibility", "followers"),
            ("author_name", "Nazwa z formularza"),
            (
                "author_avatar",
                "/uploads/avatars/saved.jpg?expires=1&signature=form-value",
            ),
        ],
    )
    .await;

    let (status, Json(created)) = create_spot(
        State(state.clone()),
        Extension(UserId(user_id.to_owned())),
        multipart,
    )
    .await
    .expect("Valid spot should be created");

    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(created.author_name, "Adam z profilu");
    assert_eq!(created.author_handle, "adam_z_profilu");
    assert_eq!(created.topics, "kawa,park,sąsiedzi");
    assert_eq!(created.meetup_at.as_deref(), Some("dzisiaj o 18:00"));
    assert_eq!(created.visibility, "followers");
    assert_eq!(created.latitude, 52.2297);
    assert_eq!(created.longitude, 21.0122);

    let stored: (String, Option<String>, String) =
        sqlx::query_as("SELECT author_name, author_avatar, topics FROM spots WHERE id = $1")
            .bind(&created.id)
            .fetch_one(&state.db)
            .await
            .unwrap();
    assert_eq!(stored.0, "Adam z profilu");
    assert_eq!(stored.1.as_deref(), Some("/uploads/avatars/saved.jpg"));
    assert_eq!(stored.2, "kawa,park,sąsiedzi");
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn create_spot_rejects_more_than_five_topics() {
    let db = setup_test_db().await;
    let state = test_state(db);
    let user_id = "topic-limit-creator";
    seed_current_legal_acceptance(&state.db, user_id).await;

    let multipart = spot_multipart(
        &state,
        &[
            ("latitude", "52.2297"),
            ("longitude", "21.0122"),
            ("caption", "Spot z nadmiarem tematów"),
            ("topics", "jeden,dwa,trzy,cztery,pięć,sześć"),
            ("author_name", "Tester"),
        ],
    )
    .await;
    let result = create_spot(
        State(state),
        Extension(UserId(user_id.to_owned())),
        multipart,
    )
    .await;

    assert!(matches!(result, Err(ApiError::BadRequest(message)) if message.contains('5')));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn create_spot_rejects_event_without_media() {
    let db = setup_test_db().await;
    let state = test_state(db);
    let user_id = "event-without-media";
    seed_current_legal_acceptance(&state.db, user_id).await;

    let multipart = spot_multipart(
        &state,
        &[
            ("latitude", "52.2297"),
            ("longitude", "21.0122"),
            ("caption", "Planszówki w parku"),
            ("is_meetup", "true"),
            ("meetup_at", "dziś o 18:00"),
            ("author_name", "Tester"),
        ],
    )
    .await;
    let result = create_spot(
        State(state.clone()),
        Extension(UserId(user_id.to_owned())),
        multipart,
    )
    .await;

    assert!(matches!(result, Err(ApiError::BadRequest(message)) if message.contains("wydarzenia")));
    let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM spots WHERE author_id = $1")
        .bind(user_id)
        .fetch_one(&state.db)
        .await
        .unwrap();
    assert_eq!(count, 0);
}
