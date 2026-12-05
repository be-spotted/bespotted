use super::duplicate_submit::*;
use super::*;

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn repeated_spot_submit_returns_existing_row_without_extra_side_effects() {
    let state = spot_state(&["author"]).await;
    sqlx::query(
        "INSERT INTO follows (follower_id, following_id, created_at)
         VALUES ('follower', 'author', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();
    let fields = spot_fields("Kawa przy fontannie", "52.2297");

    let (first_status, Json(first)) = submit_spot(&state, "author", &fields, None).await.unwrap();
    let (second_status, Json(second)) = submit_spot(&state, "author", &fields, None).await.unwrap();

    assert_eq!(first_status, StatusCode::CREATED);
    assert_eq!(second_status, StatusCode::OK);
    assert_eq!(first.id, second.id);
    assert!(second.mine);
    assert_eq!(count(&state.db, "SELECT COUNT(*) FROM spots").await, 1);
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM notifications").await,
        1
    );
    assert_eq!(
        count(
            &state.db,
            "SELECT COUNT(*) FROM rate_limit_events WHERE action = 'spot_create'"
        )
        .await,
        1
    );
    assert_eq!(
        count(
            &state.db,
            "SELECT COUNT(*) FROM rate_limit_events WHERE action = 'spot_create_attempt'"
        )
        .await,
        2
    );
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn concurrent_spot_submits_store_one_row_and_one_notification() {
    let state = spot_state(&["author"]).await;
    sqlx::query(
        "INSERT INTO follows (follower_id, following_id, created_at)
         VALUES ('follower', 'author', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();

    let mut handles = Vec::new();
    for _ in 0..4 {
        let state = state.clone();
        handles.push(tokio::spawn(async move {
            submit_spot(
                &state,
                "author",
                &spot_fields("Wspolny spacer", "52.2297"),
                None,
            )
            .await
            .map(|(status, Json(spot))| (status, spot.id))
        }));
    }
    let mut results = Vec::new();
    for handle in handles {
        results.push(handle.await.unwrap().unwrap());
    }

    let created = results
        .iter()
        .filter(|(status, _)| *status == StatusCode::CREATED)
        .count();
    assert_eq!(created, 1);
    assert!(results.iter().all(|(_, id)| *id == results[0].1));
    assert_eq!(count(&state.db, "SELECT COUNT(*) FROM spots").await, 1);
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM notifications").await,
        1
    );
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn locked_persist_lets_only_one_identical_spot_through() {
    let state = spot_state(&["author"]).await;
    let mut handles = Vec::new();
    for index in 0..6 {
        let state = state.clone();
        handles.push(tokio::spawn(async move {
            let spot = test_spot(&format!("racer-{index}"), "author", None);
            persist_new_spot_once(&state, &spot, "same-fingerprint", Utc::now())
                .await
                .unwrap()
        }));
    }
    let mut inserted = 0;
    for handle in handles {
        if handle.await.unwrap().is_none() {
            inserted += 1;
        }
    }
    assert_eq!(inserted, 1);
    assert_eq!(count(&state.db, "SELECT COUNT(*) FROM spots").await, 1);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn spot_resubmitted_after_the_window_is_not_treated_as_a_duplicate() {
    let state = spot_state(&["author"]).await;
    let fields = spot_fields("Stary opis", "52.2297");
    let (_, Json(first)) = submit_spot(&state, "author", &fields, None).await.unwrap();

    backdate(&state.db, "spots", "61 seconds").await;
    let blocked = submit_spot(&state, "author", &fields, None).await;
    assert!(matches!(blocked, Err(ApiError::BadRequest(_))));
    assert_eq!(count(&state.db, "SELECT COUNT(*) FROM spots").await, 1);

    backdate(&state.db, "spots", "25 hours").await;
    let (status, Json(second)) = submit_spot(&state, "author", &fields, None).await.unwrap();
    assert_eq!(status, StatusCode::CREATED);
    assert_ne!(first.id, second.id);
    assert_eq!(count(&state.db, "SELECT COUNT(*) FROM spots").await, 2);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn different_spot_content_or_author_is_never_returned_as_the_existing_row() {
    let state = spot_state(&["author", "other"]).await;
    let (_, Json(first)) = submit_spot(
        &state,
        "author",
        &spot_fields("Pierwszy opis", "52.2297"),
        None,
    )
    .await
    .unwrap();

    let (status, Json(other_text)) = submit_spot(
        &state,
        "author",
        &spot_fields("Drugi opis", "52.2297"),
        None,
    )
    .await
    .unwrap();
    assert_eq!(status, StatusCode::CREATED);
    assert_ne!(other_text.id, first.id);

    let moved = submit_spot(
        &state,
        "author",
        &spot_fields("Pierwszy opis", "52.5000"),
        None,
    )
    .await;
    assert!(matches!(moved, Err(ApiError::BadRequest(_))));

    let (status, Json(other_author)) = submit_spot(
        &state,
        "other",
        &spot_fields("Pierwszy opis", "52.2297"),
        None,
    )
    .await
    .unwrap();
    assert_eq!(status, StatusCode::CREATED);
    assert_ne!(other_author.id, first.id);
    assert_eq!(count(&state.db, "SELECT COUNT(*) FROM spots").await, 3);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn repeated_spot_with_same_photo_returns_the_first_row_and_its_file() {
    let state = spot_state(&["author"]).await;
    let fields = spot_fields("Zdjecie z parku", "52.2297");
    let image = png(200);

    let (_, Json(first)) = submit_spot(&state, "author", &fields, Some(&image))
        .await
        .unwrap();
    let (status, Json(second)) = submit_spot(&state, "author", &fields, Some(&image))
        .await
        .unwrap();

    assert_eq!(status, StatusCode::OK);
    assert_eq!(first.id, second.id);
    let stored: Vec<Option<String>> = sqlx::query_scalar("SELECT media_url FROM spots")
        .fetch_all(&state.db)
        .await
        .unwrap();
    assert_eq!(stored.len(), 1);
    assert!(upload_path(stored[0].as_deref().unwrap()).exists());
    remove_uploaded_file(stored[0].as_deref()).await;
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn anonymous_spot_replay_does_not_leak_the_author() {
    let state = spot_state(&["author"]).await;
    let mut fields = spot_fields("Anonimowa tajemnica", "52.2297");
    fields.push(("is_anonymous", "true"));

    let (_, Json(first)) = submit_spot(&state, "author", &fields, None).await.unwrap();
    let (status, Json(second)) = submit_spot(&state, "author", &fields, None).await.unwrap();

    assert_eq!(status, StatusCode::OK);
    assert_eq!(first.id, second.id);
    assert!(second.is_anonymous);
    assert!(second.author_id.is_empty());
    assert_ne!(second.author_name, "author");
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM notifications").await,
        0
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn hidden_spot_is_not_returned_as_a_duplicate() {
    let state = spot_state(&["author"]).await;
    let fields = spot_fields("Ukryty wpis", "52.2297");
    let (_, Json(first)) = submit_spot(&state, "author", &fields, None).await.unwrap();
    sqlx::query(
        "UPDATE spots SET moderation_hidden_at = NOW(), moderation_hidden_by_action_id = 'action'
         WHERE id = $1",
    )
    .bind(&first.id)
    .execute(&state.db)
    .await
    .unwrap();

    let second = submit_spot(&state, "author", &fields, None).await;
    assert!(second.is_err());
    assert_eq!(count(&state.db, "SELECT COUNT(*) FROM spots").await, 1);
}
