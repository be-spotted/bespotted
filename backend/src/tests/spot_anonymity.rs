use super::*;

fn spot_for_test() -> Spot {
    Spot {
        id: "spot-1".into(),
        latitude: 52.0,
        longitude: 21.0,
        caption: "Kto idzie na spacer?".into(),
        topics: String::new(),
        is_meetup: false,
        meetup_at: None,
        meetup_starts_at: None,
        image_url: None,
        media_kind: None,
        media_url: None,
        media_mime: None,
        is_anonymous: false,
        author_id: "creator".into(),
        author_handle: "creator_handle".into(),
        author_name: "Creator".into(),
        author_avatar: Some("avatar.png".into()),
        created_at: Utc::now(),
        expires_at: Utc::now(),
        visibility: "public".into(),
        mine: true,
        likes_count: 0,
        saves_count: 0,
        replies_count: 0,
        liked: false,
        saved: false,
        author_shadowed: false,
        mentions: Default::default(),
        image: Default::default(),
        extra_pictures: Default::default(),
        pictures: Vec::new(),
    }
}

#[test]
fn spot_unit_anonymize_only_touches_flagged_spots() {
    let mut plain = spot_for_test();
    crate::routes::spot_anonymity::anonymize_spot_author(&mut plain);
    assert_eq!(plain.author_name, "Creator");
    assert_eq!(plain.author_id, "creator");

    let mut anonymous = spot_for_test();
    anonymous.is_anonymous = true;
    crate::routes::spot_anonymity::anonymize_spot_author(&mut anonymous);
    assert_eq!(anonymous.author_name, "Anonimowy wpis");
    assert_eq!(anonymous.author_id, "");
    assert_eq!(anonymous.author_handle, "");
    assert_eq!(anonymous.author_avatar, None);
    assert!(anonymous.is_anonymous);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn feed_masks_anonymous_author_but_keeps_mine_flag() {
    let db = setup_test_db().await;
    let state = test_state(db);

    sqlx::query(
        "INSERT INTO spots (id, latitude, longitude, caption, topics, is_meetup, image_url, author_id, author_name, author_avatar, created_at)
         VALUES ('anon-spot', 52.0, 21.0, 'Uwaga: zamknięte przejście.', '', FALSE, NULL,
                 'creator', 'Creator', 'avatar.png', '2026-07-01T00:00:00Z')",
    )
    .execute(&state.db)
    .await
    .expect("Could not seed spot");
    sqlx::query("UPDATE spots SET is_anonymous = TRUE WHERE id = 'anon-spot'")
        .execute(&state.db)
        .await
        .unwrap();

    let anon = list_spots(
        State(state.clone()),
        Extension(UserId("creator".to_string())),
        Query(SpotQuery {
            lat: None,
            lng: None,
            id: Some("anon-spot".into()),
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
        }),
    )
    .await
    .expect("Anonymous spot should list")
    .0;

    assert_eq!(anon[0].author_id, "");
    assert_eq!(anon[0].author_name, "Anonimowy wpis");
    assert_eq!(anon[0].author_avatar, None);
    assert!(anon[0].is_anonymous);
    assert!(anon[0].mine);

    let stored_author_id: String =
        sqlx::query_scalar("SELECT author_id FROM spots WHERE id = 'anon-spot'")
            .fetch_one(&state.db)
            .await
            .unwrap();
    assert_eq!(stored_author_id, "creator");
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn notifications_hide_anonymous_followed_spot() {
    let db = setup_test_db().await;
    let state = test_state(db);

    sqlx::query(
        "INSERT INTO spots (id, latitude, longitude, caption, topics, is_meetup, image_url, author_id, author_name, created_at)
         VALUES ('anon-spot', 52.0, 21.0, 'Uwaga: zmiana rozkładu.', '', FALSE, NULL,
                 'creator', 'Creator', '2026-07-01T00:00:00Z')",
    )
    .execute(&state.db)
    .await
    .unwrap();
    sqlx::query("UPDATE spots SET is_anonymous = TRUE WHERE id = 'anon-spot'")
        .execute(&state.db)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO notifications (id, user_id, actor_id, spot_id, kind, created_at)
         VALUES ('anon-followed', 'follower', 'creator', 'anon-spot', 'followed_spot', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();

    let notifications = list_notifications(
        State(state),
        Extension(UserId("follower".to_string())),
        Query(NotificationQuery {
            limit: None,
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

    assert!(
        notifications.is_empty(),
        "an anonymous post must not notify the author's followers"
    );
}

fn author_query(following_only: Option<bool>) -> Query<SpotQuery> {
    Query(SpotQuery {
        lat: None,
        lng: None,
        id: None,
        following_only,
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
        limit: Some(20),
    })
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn anonymous_spots_stay_off_the_authors_profile_and_following_feed() {
    let db = setup_test_db().await;
    seed_user_profile(&db, "creator", "Creator").await;
    seed_user_profile(&db, "viewer", "Viewer").await;
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, author_id,
             author_name, created_at, expires_at, visibility, is_anonymous)
         VALUES
            ('named-spot', 52, 21, 'Named', '', FALSE, 'creator', 'Creator',
             NOW(), NOW() + INTERVAL '1 day', 'public', FALSE),
            ('anon-spot', 52, 21, 'Anon', '', FALSE, 'creator', 'Creator',
             NOW(), NOW() + INTERVAL '1 day', 'public', TRUE)",
    )
    .execute(&db)
    .await
    .unwrap();
    sqlx::query("INSERT INTO follows VALUES ('viewer', 'creator', NOW())")
        .execute(&db)
        .await
        .unwrap();
    let state = test_state(db);
    let as_user = |id: &str| Extension(UserId(id.to_string()));

    let viewer_list = list_user_spots(
        State(state.clone()),
        as_user("viewer"),
        Path("creator".into()),
        author_query(None),
    )
    .await
    .unwrap()
    .0;
    assert_eq!(
        viewer_list
            .iter()
            .map(|s| s.id.as_str())
            .collect::<Vec<_>>(),
        vec!["named-spot"]
    );

    let owner_list = list_user_spots(
        State(state.clone()),
        as_user("creator"),
        Path("creator".into()),
        author_query(None),
    )
    .await
    .unwrap()
    .0;
    assert_eq!(owner_list.len(), 2);

    let viewer_profile = get_user_profile(
        State(state.clone()),
        as_user("viewer"),
        Path("creator".into()),
    )
    .await
    .unwrap()
    .0;
    assert_eq!(viewer_profile.spots_count, 1);
    let owner_profile = get_user_profile(
        State(state.clone()),
        as_user("creator"),
        Path("creator".into()),
    )
    .await
    .unwrap()
    .0;
    assert_eq!(owner_profile.spots_count, 2);

    let following = list_spots(State(state), as_user("viewer"), author_query(Some(true)))
        .await
        .unwrap()
        .0;
    assert!(following.iter().all(|s| s.id != "anon-spot"));
    assert!(following.iter().any(|s| s.id == "named-spot"));
}
