use super::*;

async fn seed_spot(state: &AppState, id: &str, author: &str, anonymous: bool) {
    sqlx::query(
        "INSERT INTO spots (id, latitude, longitude, caption, topics, is_meetup, meetup_at, image_url, author_id, author_name, author_avatar, is_anonymous, created_at)
         VALUES ($1, 52.0, 21.0, 'Kawa na ulicy', '', FALSE, NULL, NULL, $2, 'Autor', NULL, $3, NOW())",
    )
    .bind(id)
    .bind(author)
    .bind(anonymous)
    .execute(&state.db)
    .await
    .expect("Could not seed spot");
}

fn viewer(id: &str) -> Extension<UserId> {
    Extension(UserId(id.to_string()))
}

async fn read_spot(state: &AppState, user: &str, id: &str) -> Spot {
    get_spot(State(state.clone()), viewer(user), Path(id.into()))
        .await
        .expect("Spot read should work")
        .0
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_shared_card_keeps_personal_fields_per_viewer() {
    let state = test_state(setup_test_db().await);
    seed_current_legal_acceptance(&state.db, "liker").await;
    seed_spot(&state, "spot-1", "author", false).await;

    assert!(read_spot(&state, "author", "spot-1").await.mine);
    let other = read_spot(&state, "other", "spot-1").await;
    assert!(!other.mine && !other.liked && !other.saved);

    let _ = toggle_like(State(state.clone()), viewer("liker"), Path("spot-1".into()))
        .await
        .expect("Like should work");
    let _ = toggle_save(State(state.clone()), viewer("liker"), Path("spot-1".into()))
        .await
        .expect("Save should work");

    let liker = read_spot(&state, "liker", "spot-1").await;
    assert!(liker.liked && liker.saved && !liker.mine);
    assert_eq!((liker.likes_count, liker.saves_count), (1, 1));

    let stranger = read_spot(&state, "stranger", "spot-1").await;
    assert!(!stranger.liked && !stranger.saved);
    assert_eq!((stranger.likes_count, stranger.saves_count), (1, 1));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_cached_card_does_not_reveal_an_anonymous_author() {
    let state = test_state(setup_test_db().await);
    seed_spot(&state, "spot-anon", "author", true).await;

    let author = read_spot(&state, "author", "spot-anon").await;
    assert!(author.mine);
    let other = read_spot(&state, "other", "spot-anon").await;
    assert!(!other.mine);
    assert_eq!(other.author_id, "");
    assert_eq!(other.author_name, "Anonimowy wpis");
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_cached_card_never_shows_a_hidden_or_expired_spot() {
    let state = test_state(setup_test_db().await);
    seed_spot(&state, "spot-hidden", "author", false).await;
    seed_spot(&state, "spot-expired", "author", false).await;
    read_spot(&state, "first", "spot-hidden").await;
    read_spot(&state, "first", "spot-expired").await;

    sqlx::query("UPDATE spots SET moderation_hidden_at = NOW(), moderation_hidden_by_action_id = 'a1' WHERE id = 'spot-hidden'")
        .execute(&state.db)
        .await
        .expect("Could not hide spot");
    sqlx::query(
        "UPDATE spots SET expires_at = NOW() - INTERVAL '1 minute' WHERE id = 'spot-expired'",
    )
    .execute(&state.db)
    .await
    .expect("Could not expire spot");

    for id in ["spot-hidden", "spot-expired"] {
        let result = get_spot(State(state.clone()), viewer("second"), Path(id.into())).await;
        assert!(
            matches!(result, Err(ApiError::NotFound(_))),
            "{id} is still visible"
        );
    }
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_blocked_author_stays_out_while_the_card_is_cached() {
    let state = test_state(setup_test_db().await);
    seed_spot(&state, "spot-1", "author", false).await;
    read_spot(&state, "first", "spot-1").await;

    sqlx::query("INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES ('second', 'author', NOW())")
        .execute(&state.db)
        .await
        .expect("Could not seed block");

    let result = get_spot(
        State(state.clone()),
        viewer("second"),
        Path("spot-1".into()),
    )
    .await;
    assert!(matches!(result, Err(ApiError::NotFound(_))));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn notifications_use_the_card_with_the_viewers_own_flags() {
    let state = test_state(setup_test_db().await);
    seed_current_legal_acceptance(&state.db, "reader").await;
    seed_spot(&state, "spot-1", "author", false).await;
    sqlx::query(
        "INSERT INTO notifications (id, user_id, actor_id, spot_id, kind, created_at)
         VALUES ('n-1', 'reader', 'author', 'spot-1', 'followed_spot', NOW())",
    )
    .execute(&state.db)
    .await
    .expect("Could not seed notification");
    let _ = toggle_like(
        State(state.clone()),
        viewer("reader"),
        Path("spot-1".into()),
    )
    .await
    .expect("Like should work");

    let items = list_notifications(
        State(state.clone()),
        viewer("reader"),
        Query(NotificationQuery {
            limit: Some(10),
            unread_only: None,
            include_operator: None,
            include_moderation: None,
            include_account: None,
            include_mentions: None,
            include_replies: None,
            include_likes: None,
            include_event_reminders: None,
        }),
    )
    .await
    .expect("Notifications should load")
    .0;
    assert_eq!(items.len(), 1);
    assert_eq!(items[0].actor_name, "Autor");
    let spot = items[0].spot.as_ref().expect("Spot should be attached");
    assert!(spot.liked && !spot.mine);
    assert_eq!(spot.likes_count, 1);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn forgetting_a_card_refreshes_it_for_everyone() {
    let state = test_state(setup_test_db().await);
    seed_spot(&state, "spot-1", "author", false).await;
    assert_eq!(read_spot(&state, "first", "spot-1").await.replies_count, 0);

    sqlx::query(
        "INSERT INTO replies (id, spot_id, author_id, author_name, body, created_at)
         VALUES ('reply-1', 'spot-1', 'author', 'Autor', 'Dzien dobry', NOW())",
    )
    .execute(&state.db)
    .await
    .expect("Could not seed reply");
    forget_spot_card(&state, "spot-1").await;

    assert_eq!(read_spot(&state, "second", "spot-1").await.replies_count, 1);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn forgetting_an_author_keeps_anonymous_cards_and_other_authors() {
    let state = test_state(setup_test_db().await);
    seed_spot(&state, "own", "author", false).await;
    seed_spot(&state, "anon", "author", true).await;
    seed_spot(&state, "other", "someone", false).await;
    for id in ["own", "anon", "other"] {
        read_spot(&state, "first", id).await;
    }

    sqlx::query("UPDATE spots SET caption = 'Nowy opis'")
        .execute(&state.db)
        .await
        .expect("Could not edit captions");
    forget_spot_cards_by_author(&state, "author").await;

    assert_eq!(
        read_spot(&state, "second", "own").await.caption,
        "Nowy opis"
    );
    assert_eq!(
        read_spot(&state, "second", "anon").await.caption,
        "Kawa na ulicy"
    );
    assert_eq!(
        read_spot(&state, "second", "other").await.caption,
        "Kawa na ulicy"
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_write_only_rejects_the_in_flight_load_of_its_own_spot() {
    let state = test_state(setup_test_db().await);
    for id in ["written", "other"] {
        seed_spot(&state, id, "author", false).await;
    }
    let generation = state.spot_cards.read().await.generation;
    let loaded = vec![
        read_spot(&state, "first", "written").await,
        read_spot(&state, "first", "other").await,
    ];
    clear_spot_cards(&state).await;
    let generation_after_clear = state.spot_cards.read().await.generation;
    assert!(generation < generation_after_clear);

    forget_spot_card(&state, "written").await;
    remember_spot_cards(&state, generation_after_clear, &loaded).await;

    let store = state.spot_cards.read().await;
    assert!(!store.entries.contains_key("written"));
    assert!(store.entries.contains_key("other"));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_new_or_read_notification_shows_at_the_next_poll() {
    let state = test_state(setup_test_db().await);
    seed_spot(&state, "spot-1", "author", false).await;
    seed_spot(&state, "spot-2", "author", false).await;
    let insert = |id: &'static str, spot: &'static str| {
        sqlx::query(
            "INSERT INTO notifications (id, user_id, actor_id, spot_id, kind, created_at)
             VALUES ($1, 'reader', 'author', $2, 'followed_spot', NOW())",
        )
        .bind(id)
        .bind(spot)
    };
    let poll = || async {
        list_notifications(
            State(state.clone()),
            viewer("reader"),
            Query(NotificationQuery {
                limit: Some(10),
                unread_only: None,
                include_operator: None,
                include_moderation: None,
                include_account: None,
                include_mentions: None,
                include_replies: None,
                include_likes: None,
                include_event_reminders: None,
            }),
        )
        .await
        .expect("Notifications should load")
        .0
    };

    insert("n-1", "spot-1")
        .execute(&state.db)
        .await
        .expect("Could not seed notification");
    assert_eq!(poll().await.len(), 1);

    insert("n-2", "spot-2")
        .execute(&state.db)
        .await
        .expect("Could not seed notification");
    assert_eq!(poll().await.len(), 2);

    sqlx::query("UPDATE notifications SET read_at = NOW() WHERE id = 'n-1'")
        .execute(&state.db)
        .await
        .expect("Could not mark read");
    assert!(poll().await.iter().any(|item| item.read_at.is_some()));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn an_expired_spot_leaves_a_cached_inbox() {
    let state = test_state(setup_test_db().await);
    seed_spot(&state, "spot-1", "author", false).await;
    sqlx::query(
        "INSERT INTO notifications (id, user_id, actor_id, spot_id, kind, created_at)
         VALUES ('n-1', 'reader', 'author', 'spot-1', 'followed_spot', NOW())",
    )
    .execute(&state.db)
    .await
    .expect("Could not seed notification");
    let poll = || async {
        list_notifications(
            State(state.clone()),
            viewer("reader"),
            Query(NotificationQuery {
                limit: Some(10),
                unread_only: None,
                include_operator: None,
                include_moderation: None,
                include_account: None,
                include_mentions: None,
                include_replies: None,
                include_likes: None,
                include_event_reminders: None,
            }),
        )
        .await
        .expect("Notifications should load")
        .0
    };
    assert_eq!(poll().await.len(), 1);

    let response_key = {
        let cache = state.response_cache.read().await;
        cache
            .keys()
            .find(|key| key.starts_with("notifications:"))
            .cloned()
    }
    .expect("The inbox should be cached");
    let bytes = {
        let cache = state.response_cache.read().await;
        cache[&response_key].bytes.clone()
    };
    let mut cached: Vec<NotificationItem> = serde_json::from_slice(&bytes).unwrap();
    cached[0].spot.as_mut().unwrap().expires_at = Utc::now() - chrono::Duration::seconds(1);
    state
        .response_cache
        .write()
        .await
        .get_mut(&response_key)
        .unwrap()
        .bytes = serde_json::to_vec(&cached).unwrap();

    assert!(poll().await.is_empty());
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_spot_edit_reaches_another_viewers_cached_inbox() {
    let state = test_state(setup_test_db().await);
    register_authenticated_account(&state.db, "author")
        .await
        .unwrap();
    seed_current_legal_acceptance(&state.db, "author").await;
    seed_user_profile(&state.db, "author", "Autor").await;
    seed_spot(&state, "spot-1", "author", false).await;
    sqlx::query(
        "INSERT INTO notifications (id, user_id, actor_id, spot_id, kind, created_at)
         VALUES ('n-1', 'reader', 'author', 'spot-1', 'followed_spot', NOW())",
    )
    .execute(&state.db)
    .await
    .expect("Could not seed notification");
    let inbox_caption = || async {
        let items = list_notifications(
            State(state.clone()),
            viewer("reader"),
            Query(NotificationQuery {
                limit: Some(10),
                unread_only: None,
                include_operator: None,
                include_moderation: None,
                include_account: None,
                include_mentions: None,
                include_replies: None,
                include_likes: None,
                include_event_reminders: None,
            }),
        )
        .await
        .expect("Notifications should load")
        .0;
        items[0]
            .spot
            .as_ref()
            .expect("Spot should be attached")
            .caption
            .clone()
    };
    assert_eq!(inbox_caption().await, "Kawa na ulicy");

    let _ = update_spot(
        State(state.clone()),
        viewer("author"),
        Path("spot-1".into()),
        Json(SpotUpdate {
            caption: "Nowy opis".into(),
            topics: "".into(),
            is_meetup: false,
            meetup_at: None,
            meetup_starts_at: None,
            ttl_hours: Some(12),
            visibility: "public".into(),
        }),
    )
    .await
    .expect("Edit should work");

    assert_eq!(inbox_caption().await, "Nowy opis");
}
