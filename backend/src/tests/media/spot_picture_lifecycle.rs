use super::spot_pictures::*;
use crate::routes::scheduled_spots::*;
use crate::tests::duplicate_submit::*;
use crate::tests::moderation_fake::*;
use crate::tests::*;
use axum::body::to_bytes;

async fn checked_state(users: &[&str], endpoint: &str) -> AppState {
    let mut state = spot_state(users).await;
    state.image_moderation = Some(ImageModeration::new("test-only-image-key".into()));
    state.openai_moderation_api_url = endpoint.to_owned();
    state.moderation_provider_timeout = StdDuration::from_secs(5);
    state
}

async fn holds_bytes(directory: &str, expected: &[u8]) -> bool {
    let Ok(mut entries) = tokio::fs::read_dir(directory).await else {
        return false;
    };
    while let Ok(Some(entry)) = entries.next_entry().await {
        if tokio::fs::read(entry.path())
            .await
            .is_ok_and(|bytes| bytes == expected)
        {
            return true;
        }
    }
    false
}

fn stored_form(png: &[u8]) -> Vec<u8> {
    validate_image_upload("image/png", png.to_vec())
        .unwrap()
        .bytes()
        .to_vec()
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn one_blocked_picture_blocks_the_whole_post_and_stores_nothing() {
    let (provider, requests, _) = scripted_provider(|attempt| {
        if attempt == 1 {
            (StatusCode::OK, openai_flagged())
        } else {
            (StatusCode::OK, openai_allowed())
        }
    })
    .await;
    let state = checked_state(&["author"], &provider.url).await;
    let pictures = vec![
        sized_png(9, 9, 101),
        sized_png(9, 9, 102),
        sized_png(9, 9, 103),
    ];

    let result = post_pictures(&state, "author", "Jedno złe", &pictures).await;

    let Err(error) = result else {
        panic!("a blocked picture must block the post");
    };
    assert!(matches!(
        &error,
        ApiError::MediaItem(1, inner)
            if matches!(**inner, ApiError::ModerationBlocked(Rejection { field: Some(ModeratedField::Media), .. }))
    ));
    let response = error.into_response();
    assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
    let body: Value =
        serde_json::from_slice(&to_bytes(response.into_body(), 4096).await.unwrap()).unwrap();
    assert_eq!(body["code"], "moderation_blocked");
    assert_eq!(body["field"], "media");
    assert_eq!(body["mediaIndex"], 1);

    assert_eq!(hits(&requests), 2, "checking stops at the blocked picture");
    assert_eq!(count(&state.db, "SELECT COUNT(*) FROM spots").await, 0);
    for picture in &pictures {
        assert!(!holds_bytes("uploads", &stored_form(picture)).await);
    }
    let cases: Vec<(String, String)> = sqlx::query_as(
        "SELECT content_hash, field FROM moderation_cases WHERE actor_user_id = 'author'",
    )
    .fetch_all(&state.db)
    .await
    .unwrap();
    assert_eq!(
        cases,
        vec![(
            media_content_hash(&stored_form(&pictures[1])),
            "media".to_owned()
        )]
    );
    assert_eq!(
        count(
            &state.db,
            "SELECT COUNT(*) FROM rate_limit_events WHERE action = 'media_moderation_check'"
        )
        .await,
        1,
        "the post counts once against the daily media limit"
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn every_picture_passing_publishes_the_post() {
    let (provider, requests, _) = scripted_provider(|_| (StatusCode::OK, openai_allowed())).await;
    let state = checked_state(&["author"], &provider.url).await;
    let pictures = vec![sized_png(9, 9, 111), sized_png(9, 9, 112)];
    let (status, Json(spot)) = post_pictures(&state, "author", "Dwa dobre", &pictures)
        .await
        .unwrap();
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(spot.pictures.len(), 2);
    assert_eq!(hits(&requests), 2);
    remove_all(&spot).await;
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn export_and_account_deletion_cover_every_picture_and_copy() {
    let state = spot_state(&["leaver"]).await;
    let pictures = vec![
        sized_png(5, 5, 121),
        sized_png(5, 5, 122),
        sized_png(5, 5, 123),
    ];
    let (_, Json(spot)) = post_pictures(&state, "leaver", "Na wyjście", &pictures)
        .await
        .unwrap();

    let Json(export) = export_current_user_data(State(state.clone()), as_user("leaver"))
        .await
        .unwrap();
    let exported = &export["spots"][0];
    assert_eq!(
        upload_key(exported["image_url"].as_str().unwrap()),
        upload_key(&spot.pictures[0].url)
    );
    let extras: Vec<String> = exported["extra_pictures"]
        .as_array()
        .unwrap()
        .iter()
        .map(|picture| upload_key(picture["url"].as_str().unwrap()))
        .collect();
    assert_eq!(
        extras,
        vec![
            upload_key(&spot.pictures[1].url),
            upload_key(&spot.pictures[2].url)
        ]
    );

    let keys: Vec<String> = spot
        .pictures
        .iter()
        .flat_map(|picture| picture_keys(&picture.url))
        .collect();
    assert_eq!(keys.len(), 15);
    let Json(deleted) = delete_current_user_data(State(state.clone()), as_user("leaver"))
        .await
        .unwrap();
    assert_eq!(deleted["dataDeleted"].as_bool(), Some(true));
    for key in keys {
        assert!(!stored(&key).await, "{key} must go with the account");
    }
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn the_orphan_sweep_keeps_every_picture_of_a_post() {
    let db = setup_test_db().await;
    let root = std::env::temp_dir().join(format!("bespotted-pictures-{}", Uuid::new_v4()));
    tokio::fs::create_dir_all(&root).await.unwrap();
    let mut kept = Vec::new();
    for name in ["first", "second", "third", "scheduled"] {
        kept.push(format!("{name}.jpg"));
        kept.extend(image_variant_keys(&format!("{name}.jpg")));
    }
    for key in kept.iter().chain(["orphan.jpg".to_owned()].iter()) {
        tokio::fs::write(root.join(key), b"x").await.unwrap();
    }
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, image_url, media_kind,
             media_url, media_mime, author_id, author_name, created_at, expires_at,
             extra_pictures)
         VALUES ('post', 52, 21, 'Post', '', FALSE, '/uploads/first.jpg', 'image',
                 '/uploads/first.jpg', 'image/jpeg', 'owner', 'Owner', NOW(),
                 NOW() + INTERVAL '1 day',
                 '[{\"url\":\"/uploads/second.jpg\",\"width\":1,\"height\":1},
                   {\"url\":\"/uploads/third.jpg\",\"width\":1,\"height\":1}]')",
    )
    .execute(&db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO scheduled_spots
            (id, author_id, latitude, longitude, caption, topics, is_meetup, visibility,
             ttl_hours, submit_fingerprint, publish_at, extra_pictures)
         VALUES ('later', 'owner', 52, 21, 'Later', '', FALSE, 'public', 6, 'f',
                 NOW() + INTERVAL '1 hour',
                 '[{\"url\":\"/uploads/scheduled.jpg\",\"width\":1,\"height\":1}]')",
    )
    .execute(&db)
    .await
    .unwrap();

    let stats = sweep_media_lifecycle(&db, &root, StdDuration::ZERO)
        .await
        .unwrap();

    assert_eq!(stats.orphan_files_removed, 1);
    for key in &kept {
        assert!(
            tokio::fs::try_exists(root.join(key)).await.unwrap(),
            "{key}"
        );
    }
    tokio::fs::remove_dir_all(root).await.unwrap();
}

async fn schedule_pictures(state: &AppState, caption: &str, pictures: &[Vec<u8>]) -> ScheduledSpot {
    let publish_at = (Utc::now() + ChronoDuration::minutes(30)).to_rfc3339();
    let mut fields = spot_fields(caption, "52.2297");
    fields.push(("publish_at", &publish_at));
    let files: Vec<(&str, &[u8])> = pictures
        .iter()
        .map(|bytes| ("image/png", bytes.as_slice()))
        .collect();
    let form = picture_form(state, &fields, &files).await;
    schedule_spot(State(state.clone()), as_user("author"), form)
        .await
        .unwrap()
        .1
        .0
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_scheduled_post_publishes_with_its_pictures_and_cancelling_removes_them() {
    let state = spot_state(&["author"]).await;
    let planned = schedule_pictures(
        &state,
        "Później",
        &[sized_png(7, 5, 131), sized_png(5, 7, 132)],
    )
    .await;
    assert_eq!(planned.pictures.len(), 2);
    sqlx::query("UPDATE scheduled_spots SET publish_at = NOW() - INTERVAL '1 second'")
        .execute(&state.db)
        .await
        .unwrap();
    crate::routes::scheduled_spot_publisher::publish_due_scheduled_spots(&state)
        .await
        .unwrap();
    let Json(published) = get_spot(
        State(state.clone()),
        as_user("author"),
        Path(planned.id.clone()),
    )
    .await
    .unwrap();
    assert_eq!(published.pictures.len(), 2);
    assert_eq!(published.pictures[1].width, Some(5));
    remove_all(&published).await;

    let cancelled = schedule_pictures(
        &state,
        "Jednak nie",
        &[sized_png(4, 4, 133), sized_png(4, 4, 134)],
    )
    .await;
    let keys: Vec<String> = cancelled
        .pictures
        .iter()
        .flat_map(|picture| picture_keys(&picture.url))
        .collect();
    for key in &keys {
        assert!(stored(key).await, "{key}");
    }
    cancel_scheduled_spot(
        State(state.clone()),
        as_user("author"),
        Path(cancelled.id.clone()),
    )
    .await
    .unwrap();
    for key in &keys {
        assert!(!stored(key).await, "{key} must go with the cancelled post");
    }
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn the_operator_sees_every_picture_of_a_post_as_thumbs() {
    let mut state = spot_state(&["author"]).await;
    state.admin_user_ids = Arc::new(HashSet::from(["operator".to_owned()]));
    let (_, Json(spot)) = post_pictures(
        &state,
        "author",
        "Do sprawdzenia",
        &[sized_png(6, 6, 141), sized_png(6, 6, 142)],
    )
    .await
    .unwrap();
    let response = crate::routes::admin_content::get_admin_spot(
        State(state.clone()),
        as_user("operator"),
        Path(spot.id.clone()),
    )
    .await
    .unwrap();
    let body: Value =
        serde_json::from_slice(&to_bytes(response.into_body(), 1 << 16).await.unwrap()).unwrap();
    let thumbs: Vec<String> = body["pictures"]
        .as_array()
        .unwrap()
        .iter()
        .map(|picture| upload_key(picture["thumbUrl"].as_str().unwrap()))
        .collect();
    let expected: Vec<String> = spot
        .pictures
        .iter()
        .map(|picture| upload_key(&picture.thumb_url))
        .collect();
    assert_eq!(thumbs, expected);
    assert!(thumbs.iter().all(|key| key.ends_with(".thumb.jpg")));
    remove_all(&spot).await;
}
