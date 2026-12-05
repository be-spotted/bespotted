use super::push_fake::*;
use super::*;
use base64::{Engine as _, engine::general_purpose::URL_SAFE_NO_PAD};

const FOLLOWER_TOKEN: &str = "ExponentPushToken[follower]";

async fn push_state(server: &FakePushServer, configure: impl FnOnce(&mut PushConfig)) -> AppState {
    let db = setup_test_db().await;
    let mut state = test_state(db);
    let mut config = test_push_config(&server.url);
    configure(&mut config);
    state.push = Arc::new(PushService::new(config).unwrap());
    state
}

async fn seed_followed_spot(db: &PgPool, spot_id: &str, anonymous: bool) {
    sqlx::query(
        "INSERT INTO follows (follower_id, following_id, created_at)
         VALUES ('follower', 'author', NOW()) ON CONFLICT DO NOTHING",
    )
    .execute(db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, is_anonymous,
             author_id, author_name, created_at)
         VALUES ($1, 52.0, 21.0, 'Secret caption at Main St 5', '', FALSE, $2,
                 'author', 'Author Name', NOW())",
    )
    .bind(spot_id)
    .bind(anonymous)
    .execute(db)
    .await
    .unwrap();
}

async fn insert_notification(db: &PgPool, spot_id: &str) {
    sqlx::query(
        "INSERT INTO notifications (id, user_id, actor_id, spot_id, kind, created_at)
         VALUES ($1 || ':follower:followed_spot', 'follower', 'author', $1, 'followed_spot', NOW())",
    )
    .bind(spot_id)
    .execute(db)
    .await
    .unwrap();
}

async fn register_expo(state: &AppState, user: &str, token: &str) {
    register_push_subscription(
        State(state.clone()),
        Extension(UserId(user.into())),
        Json(PushRegistrationInput {
            platform: "android".into(),
            token: Some(token.into()),
            endpoint: None,
            keys: None,
            locale: Some("pl-PL".into()),
        }),
    )
    .await
    .unwrap();
}

async fn count(db: &PgPool, sql: &str) -> i64 {
    sqlx::query_scalar(sql).fetch_one(db).await.unwrap()
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn followed_spot_push_carries_no_caption_and_stores_receipt() {
    let server = fake_push_server(StatusCode::OK, ok_ticket(), Value::Null).await;
    let state = push_state(&server, |_| {}).await;
    seed_user_profile(&state.db, "author", "Ala").await;
    register_expo(&state, "follower", FOLLOWER_TOKEN).await;
    seed_followed_spot(&state.db, "spot-1", false).await;
    insert_notification(&state.db, "spot-1").await;
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM push_outbox").await,
        1
    );

    process_push_outbox(&state).await.unwrap();

    let sent = server.bodies("/send").await;
    assert_eq!(sent.len(), 1);
    let message = &sent[0][0];
    assert_eq!(message["to"], FOLLOWER_TOKEN);
    assert_eq!(message["title"], "Ala");
    assert_eq!(message["body"], "Nowy wpis");
    assert_eq!(message["data"]["spotId"], "spot-1");
    assert_eq!(message["data"]["path"], "/spots/spot-1");
    assert_eq!(message["channelId"], PUSH_ANDROID_CHANNEL_ID);
    assert!(!message.to_string().contains("Secret caption"));
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM push_outbox").await,
        0
    );
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM push_receipts").await,
        1
    );

    process_push_outbox(&state).await.unwrap();
    assert_eq!(server.bodies("/send").await.len(), 1, "no duplicate send");
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn ineligible_notifications_never_reach_the_push_service() {
    let server = fake_push_server(StatusCode::OK, ok_ticket(), Value::Null).await;
    let state = push_state(&server, |_| {}).await;
    register_expo(&state, "follower", FOLLOWER_TOKEN).await;

    seed_followed_spot(&state.db, "anon-spot", true).await;
    insert_notification(&state.db, "anon-spot").await;

    seed_followed_spot(&state.db, "hidden-spot", false).await;
    sqlx::query(
        "UPDATE spots SET moderation_hidden_at = NOW(), moderation_hidden_by_action_id = 'a1'
         WHERE id = 'hidden-spot'",
    )
    .execute(&state.db)
    .await
    .unwrap();
    insert_notification(&state.db, "hidden-spot").await;

    seed_followed_spot(&state.db, "read-spot", false).await;
    insert_notification(&state.db, "read-spot").await;
    sqlx::query("UPDATE notifications SET read_at = NOW() WHERE spot_id = 'read-spot'")
        .execute(&state.db)
        .await
        .unwrap();

    seed_followed_spot(&state.db, "stale-spot", false).await;
    insert_notification(&state.db, "stale-spot").await;
    sqlx::query(
        "UPDATE push_outbox SET created_at = NOW() - INTERVAL '2 hours'
         WHERE notification_id LIKE 'stale-spot:%'",
    )
    .execute(&state.db)
    .await
    .unwrap();

    process_push_outbox(&state).await.unwrap();
    assert!(server.bodies("/send").await.is_empty());
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM push_outbox").await,
        0
    );

    seed_followed_spot(&state.db, "blocked-spot", false).await;
    insert_notification(&state.db, "blocked-spot").await;
    sqlx::query(
        "INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES ('author', 'follower', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();
    process_push_outbox(&state).await.unwrap();
    assert!(server.bodies("/send").await.is_empty());

    sqlx::query("DELETE FROM blocks")
        .execute(&state.db)
        .await
        .unwrap();
    seed_followed_spot(&state.db, "unfollowed-spot", false).await;
    insert_notification(&state.db, "unfollowed-spot").await;
    sqlx::query("DELETE FROM follows")
        .execute(&state.db)
        .await
        .unwrap();
    process_push_outbox(&state).await.unwrap();
    assert!(server.bodies("/send").await.is_empty());
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn restricted_accounts_get_no_push_and_moved_tokens_do_not_leak() {
    let server = fake_push_server(StatusCode::OK, ok_ticket(), Value::Null).await;
    let state = push_state(&server, |_| {}).await;
    register_expo(&state, "follower", FOLLOWER_TOKEN).await;
    seed_followed_spot(&state.db, "spot-moved", false).await;
    insert_notification(&state.db, "spot-moved").await;
    register_expo(&state, "someone-else", FOLLOWER_TOKEN).await;
    process_push_outbox(&state).await.unwrap();
    assert!(server.bodies("/send").await.is_empty());

    register_expo(&state, "follower", FOLLOWER_TOKEN).await;
    seed_followed_spot(&state.db, "spot-restricted", false).await;
    insert_notification(&state.db, "spot-restricted").await;
    sqlx::raw_sql(
        "CREATE OR REPLACE FUNCTION bespotted_account_is_restricted(candidate_user_id TEXT)
         RETURNS BOOLEAN LANGUAGE sql STABLE AS $$ SELECT candidate_user_id = 'author' $$;",
    )
    .execute(&state.db)
    .await
    .unwrap();
    process_push_outbox(&state).await.unwrap();
    assert!(server.bodies("/send").await.is_empty());
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM push_outbox").await,
        0
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn per_user_hourly_cap_limits_push_volume() {
    let server = fake_push_server(StatusCode::OK, ok_ticket(), Value::Null).await;
    let state = push_state(&server, |config| config.max_per_user_per_hour = 2).await;
    register_expo(&state, "follower", FOLLOWER_TOKEN).await;
    for index in 0..4 {
        let spot_id = format!("burst-{index}");
        seed_followed_spot(&state.db, &spot_id, false).await;
        sqlx::query(
            "UPDATE spots SET created_at = NOW() + make_interval(secs => $2) WHERE id = $1",
        )
        .bind(&spot_id)
        .bind(index as f64)
        .execute(&state.db)
        .await
        .unwrap();
        sqlx::query(
            "INSERT INTO notifications (id, user_id, actor_id, spot_id, kind, created_at)
             VALUES ($1, 'follower', 'author', $1, 'followed_spot', NOW() + make_interval(secs => $2))",
        )
        .bind(&spot_id)
        .bind(index as f64)
        .execute(&state.db)
        .await
        .unwrap();
    }

    process_push_outbox(&state).await.unwrap();

    let sent: usize = server
        .bodies("/send")
        .await
        .iter()
        .map(|batch| batch.as_array().unwrap().len())
        .sum();
    assert_eq!(sent, 2);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn invalid_tokens_are_pruned_from_tickets_and_receipts() {
    let ticket = serde_json::json!({
        "status": "error", "details": { "error": "DeviceNotRegistered" }
    });
    let server = fake_push_server(StatusCode::OK, ticket, Value::Null).await;
    let state = push_state(&server, |_| {}).await;
    register_expo(&state, "follower", FOLLOWER_TOKEN).await;
    seed_followed_spot(&state.db, "spot-dead", false).await;
    insert_notification(&state.db, "spot-dead").await;
    process_push_outbox(&state).await.unwrap();
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM push_subscriptions").await,
        0
    );

    let receipts = serde_json::json!({
        "old-ticket": { "status": "error", "details": { "error": "DeviceNotRegistered" } },
        "fine-ticket": { "status": "ok" }
    });
    let server = fake_push_server(StatusCode::OK, ok_ticket(), receipts).await;
    let state = push_state(&server, |_| {}).await;
    register_expo(&state, "follower", FOLLOWER_TOKEN).await;
    register_expo(&state, "follower", "ExponentPushToken[second]").await;
    sqlx::query(
        "INSERT INTO push_receipts (ticket_id, subscription_id, created_at)
         SELECT CASE WHEN token = $1 THEN 'old-ticket' ELSE 'fine-ticket' END, id,
                NOW() - INTERVAL '20 minutes'
         FROM push_subscriptions",
    )
    .bind(FOLLOWER_TOKEN)
    .execute(&state.db)
    .await
    .unwrap();

    process_expo_receipts(&state).await.unwrap();

    let remaining: Vec<String> = sqlx::query_scalar("SELECT token FROM push_subscriptions")
        .fetch_all(&state.db)
        .await
        .unwrap();
    assert_eq!(remaining, vec!["ExponentPushToken[second]".to_string()]);
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM push_receipts").await,
        0
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn transient_failures_retry_with_a_bound() {
    let server = fake_push_server(StatusCode::SERVICE_UNAVAILABLE, ok_ticket(), Value::Null).await;
    let state = push_state(&server, |_| {}).await;
    register_expo(&state, "follower", FOLLOWER_TOKEN).await;
    seed_followed_spot(&state.db, "spot-retry", false).await;
    insert_notification(&state.db, "spot-retry").await;

    for attempt in 1..=4 {
        process_push_outbox(&state).await.unwrap();
        assert_eq!(server.bodies("/send").await.len(), attempt);
        sqlx::query("UPDATE push_outbox SET next_attempt_at = NOW()")
            .execute(&state.db)
            .await
            .unwrap();
    }
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM push_outbox").await,
        0
    );
    process_push_outbox(&state).await.unwrap();
    assert_eq!(server.bodies("/send").await.len(), 4);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn disabled_delivery_drains_the_outbox_without_sending() {
    let server = fake_push_server(StatusCode::OK, ok_ticket(), Value::Null).await;
    let state = push_state(&server, |config| config.delivery_enabled = false).await;
    register_expo(&state, "follower", FOLLOWER_TOKEN).await;
    seed_followed_spot(&state.db, "spot-off", false).await;
    insert_notification(&state.db, "spot-off").await;

    process_push_outbox(&state).await.unwrap();

    assert!(server.bodies("/send").await.is_empty());
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM push_outbox").await,
        0
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn web_push_is_encrypted_and_gone_endpoints_are_pruned() {
    let server = fake_push_server(StatusCode::OK, ok_ticket(), Value::Null).await;
    let state = push_state(&server, |config| {
        config.allow_any_web_push_host = true;
        config.vapid = Some(
            VapidKey::from_base64url(
                &super::push::test_vapid_private_key(),
                "mailto:ops@bespotted.app",
            )
            .unwrap(),
        );
    })
    .await;
    let user_agent = TestUserAgent::new();
    let ua_public = URL_SAFE_NO_PAD.encode(&user_agent.public_key);
    let ua_auth = user_agent.auth;
    let register_web = |status: u16| {
        register_push_subscription(
            State(state.clone()),
            Extension(UserId("follower".into())),
            Json(PushRegistrationInput {
                platform: "web".into(),
                token: None,
                endpoint: Some(format!("{}/web/{status}", server.url)),
                keys: Some(WebPushKeysInput {
                    p256dh: ua_public.clone(),
                    auth: URL_SAFE_NO_PAD.encode(ua_auth),
                }),
                locale: Some("en".into()),
            }),
        )
    };
    register_web(201).await.unwrap();
    seed_followed_spot(&state.db, "web-spot", false).await;
    insert_notification(&state.db, "web-spot").await;

    process_push_outbox(&state).await.unwrap();

    let bodies = server.raw("/web").await;
    assert_eq!(bodies.len(), 1);
    let plain = user_agent.decrypt(&bodies[0]);
    let payload: Value = serde_json::from_slice(&plain).unwrap();
    assert_eq!(payload["body"], "New post");
    assert_eq!(payload["path"], "/spots/web-spot");
    assert!(!payload.to_string().contains("Secret caption"));
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM push_subscriptions").await,
        1
    );

    sqlx::query("DELETE FROM push_subscriptions")
        .execute(&state.db)
        .await
        .unwrap();
    register_web(410).await.unwrap();
    seed_followed_spot(&state.db, "web-spot-2", false).await;
    insert_notification(&state.db, "web-spot-2").await;
    process_push_outbox(&state).await.unwrap();
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM push_subscriptions").await,
        0
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn creating_a_spot_enqueues_push_for_followers() {
    let server = fake_push_server(StatusCode::OK, ok_ticket(), Value::Null).await;
    let state = push_state(&server, |_| {}).await;
    register_expo(&state, "follower", FOLLOWER_TOKEN).await;
    register_expo(&state, "follower", "ExponentPushToken[tablet]").await;
    sqlx::query(
        "INSERT INTO follows (follower_id, following_id, created_at) VALUES ('follower', 'author', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();
    let spot: Spot = serde_json::from_value(serde_json::json!({
        "id": "fresh-spot", "latitude": 52.0, "longitude": 21.0, "caption": "Hej",
        "topics": "", "isMeetup": false, "meetupAt": null, "imageUrl": null,
        "mediaKind": null, "mediaUrl": null, "mediaMime": null, "isAnonymous": false,
        "authorId": "author", "authorHandle": "author", "authorName": "Author",
        "authorAvatar": null, "createdAt": Utc::now(),
        "expiresAt": Utc::now() + ChronoDuration::hours(24), "visibility": "public",
        "mine": true, "likesCount": 0, "savesCount": 0, "repliesCount": 0,
        "liked": false, "saved": false
    }))
    .unwrap();

    persist_new_spot_once(&state, &spot, "push-fixture", Utc::now())
        .await
        .unwrap();

    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM push_outbox").await,
        2
    );
    process_push_outbox(&state).await.unwrap();
    let sent = server.bodies("/send").await;
    assert_eq!(sent.len(), 1);
    assert_eq!(sent[0].as_array().unwrap().len(), 2);
}
