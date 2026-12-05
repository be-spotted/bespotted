use super::*;

const FOLLOWER: &str = "follower";

fn spot_query(id: Option<&str>, near: bool) -> Query<SpotQuery> {
    Query(SpotQuery {
        lat: near.then_some(51.1),
        lng: near.then_some(17.03),
        id: id.map(str::to_owned),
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

fn reply_query() -> Query<ReplyQuery> {
    Query(ReplyQuery {
        limit: None,
        cursor_after: None,
        cursor_id: None,
    })
}

fn hub_query() -> Query<HubQuery> {
    Query(HubQuery {
        lat: None,
        lng: None,
        radius_km: None,
        limit: None,
    })
}

async fn feed(state: &AppState, viewer: &str, near: bool) -> Vec<Spot> {
    list_spots(
        State(state.clone()),
        Extension(UserId(viewer.into())),
        spot_query(None, near),
    )
    .await
    .unwrap()
    .0
}

async fn replies(state: &AppState, viewer: &str) -> Vec<Reply> {
    list_replies(
        State(state.clone()),
        Extension(UserId(viewer.into())),
        Path("other-spot".into()),
        reply_query(),
    )
    .await
    .unwrap()
    .0
}

async fn hub_topics(state: &AppState, viewer: &str) -> Vec<String> {
    list_hubs(
        State(state.clone()),
        Extension(UserId(viewer.into())),
        hub_query(),
    )
    .await
    .unwrap()
    .0
    .into_iter()
    .filter_map(|hub| hub.topic)
    .collect()
}

async fn search(state: &AppState, viewer: &str) -> Vec<String> {
    search_user_profiles(
        State(state.clone()),
        Extension(UserId(viewer.into())),
        Query(ProfileSearchQuery {
            q: "tani spam".into(),
            limit: None,
        }),
    )
    .await
    .unwrap()
    .0
    .into_iter()
    .map(|profile| profile.id)
    .collect()
}

async fn share_page(state: &AppState) -> String {
    let response = get_spot_share_preview(State(state.clone()), Path("spam-spot".into()))
        .await
        .unwrap();
    let bytes = to_bytes(response.into_body(), 64 * 1024).await.unwrap();
    String::from_utf8(bytes.to_vec()).unwrap()
}

fn ids(spots: &[Spot]) -> Vec<&str> {
    spots.iter().map(|spot| spot.id.as_str()).collect()
}

fn reply_ids(replies: &[Reply]) -> Vec<&str> {
    replies.iter().map(|reply| reply.id.as_str()).collect()
}

fn replies_count(spots: &[Spot]) -> i64 {
    spots
        .iter()
        .find(|spot| spot.id == "other-spot")
        .unwrap()
        .replies_count
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn shadowbanned_content_is_hidden_from_others_but_not_from_its_author_or_the_operator() {
    let db = setup_test_db().await;
    seed(&db).await;
    let state = solo_state(db);
    assert!(ids(&feed(&state, VIEWER, false).await).contains(&"spam-spot"));
    assert!(
        hub_topics(&state, VIEWER)
            .await
            .contains(&"promocja".into())
    );
    assert!(share_page(&state).await.contains("caption of spam-spot"));

    shadowban_post(&state, "admin", "spot", "spam-spot")
        .await
        .unwrap();

    let own = feed(&state, SPAMMER, false).await;
    assert!(ids(&own).contains(&"spam-spot"));
    assert_eq!(replies_count(&own), 1);
    assert!(own.iter().all(|spot| !spot.author_shadowed));
    let own_json = serde_json::to_string(&own).unwrap();
    assert!(!own_json.contains("hadow"), "{own_json}");
    let own_detail = get_spot(
        State(state.clone()),
        Extension(UserId(SPAMMER.into())),
        Path("spam-spot".into()),
    )
    .await
    .unwrap();
    assert!(!own_detail.0.author_shadowed);
    let own_profile_spots = list_user_spots(
        State(state.clone()),
        Extension(UserId(SPAMMER.into())),
        Path(SPAMMER.into()),
        spot_query(None, false),
    )
    .await
    .unwrap();
    assert_eq!(ids(&own_profile_spots.0), ["spam-spot"]);
    assert_eq!(reply_ids(&replies(&state, SPAMMER).await), ["spam-reply"]);
    assert_eq!(search(&state, SPAMMER).await, [SPAMMER]);

    // The author's own hub request must not fill the shared cache with their spot.
    assert!(
        !hub_topics(&state, SPAMMER)
            .await
            .contains(&"promocja".into())
    );
    for viewer in [VIEWER, OTHER] {
        assert!(!ids(&feed(&state, viewer, false).await).contains(&"spam-spot"));
        let nearby = feed(&state, viewer, true).await;
        assert_eq!(ids(&nearby), ["other-spot"]);
        assert_eq!(replies_count(&nearby), 0);
        let detail = get_spot(
            State(state.clone()),
            Extension(UserId(viewer.into())),
            Path("spam-spot".into()),
        )
        .await;
        assert!(matches!(detail, Err(ApiError::NotFound(_))));
        assert!(replies(&state, viewer).await.is_empty());
        assert!(
            !hub_topics(&state, viewer)
                .await
                .contains(&"promocja".into())
        );
        assert!(search(&state, viewer).await.is_empty());
        let profile = get_profile_view(&state, viewer, SPAMMER).await.unwrap();
        assert_eq!(profile.spots_count, 0);
        let profile_spots = list_user_spots(
            State(state.clone()),
            Extension(UserId(viewer.into())),
            Path(SPAMMER.into()),
            spot_query(None, false),
        )
        .await
        .unwrap();
        assert!(profile_spots.0.is_empty());
    }

    let public_feed = list_public_spots(State(state.clone()), spot_query(None, false))
        .await
        .unwrap();
    assert_eq!(ids(&public_feed.0), ["other-spot"]);
    assert!(matches!(
        get_public_spot(State(state.clone()), Path("spam-spot".into())).await,
        Err(ApiError::NotFound(_))
    ));
    let public_replies = list_public_replies(
        State(state.clone()),
        Path("other-spot".into()),
        reply_query(),
    )
    .await
    .unwrap();
    assert!(public_replies.0.is_empty());
    let public_hubs = list_public_hubs(State(state.clone()), hub_query())
        .await
        .unwrap();
    assert!(
        public_hubs
            .0
            .iter()
            .all(|hub| hub.topic.as_deref() != Some("promocja"))
    );
    assert!(!share_page(&state).await.contains("caption of spam-spot"));

    let operator = feed(&state, "admin", false).await;
    let marked = operator.iter().find(|spot| spot.id == "spam-spot").unwrap();
    assert!(marked.author_shadowed);
    assert!(
        serde_json::to_string(marked)
            .unwrap()
            .contains("\"authorShadowed\":true")
    );
    assert_eq!(replies_count(&operator), 1);
    let operator_replies = replies(&state, "admin").await;
    assert_eq!(reply_ids(&operator_replies), ["spam-reply"]);
    assert!(operator_replies[0].author_shadowed);
    assert_eq!(search(&state, "admin").await, [SPAMMER]);

    lift(&state).await;
    assert!(ids(&feed(&state, VIEWER, false).await).contains(&"spam-spot"));
    assert_eq!(reply_ids(&replies(&state, VIEWER).await), ["spam-reply"]);
    assert!(
        hub_topics(&state, VIEWER)
            .await
            .contains(&"promocja".into())
    );
    assert!(share_page(&state).await.contains("caption of spam-spot"));
    assert!(
        feed(&state, "admin", false)
            .await
            .iter()
            .all(|spot| !spot.author_shadowed)
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn shadowbanned_account_keeps_writing_without_notifying_or_learning_its_state() {
    let db = setup_test_db().await;
    seed(&db).await;
    register_authenticated_account(&db, FOLLOWER).await.unwrap();
    seed_current_legal_acceptance(&db, SPAMMER).await;
    sqlx::query(
        "INSERT INTO follows (follower_id, following_id, created_at) VALUES ($1, $2, NOW())",
    )
    .bind(FOLLOWER)
    .bind(SPAMMER)
    .execute(&db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO notifications (id, user_id, actor_id, spot_id, kind, created_at)
         VALUES ('old-alert', $1, $2, 'spam-spot', 'followed_spot', NOW())",
    )
    .bind(FOLLOWER)
    .bind(SPAMMER)
    .execute(&db)
    .await
    .unwrap();
    let state = solo_state(db);
    shadowban_post(&state, "admin", "spot", "spam-spot")
        .await
        .unwrap();

    let follower_notifications = list_notifications(
        State(state.clone()),
        Extension(UserId(FOLLOWER.into())),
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
    .unwrap();
    assert!(follower_notifications.0.is_empty());

    let mut new_spot = get_spot(
        State(state.clone()),
        Extension(UserId(SPAMMER.into())),
        Path("spam-spot".into()),
    )
    .await
    .unwrap()
    .0;
    new_spot.id = "new-spam".into();
    new_spot.author_id = SPAMMER.into();
    let mut transaction = state.db.begin().await.unwrap();
    create_notifications_for_spot(&mut transaction, &new_spot)
        .await
        .unwrap();
    transaction.commit().await.unwrap();

    let like = toggle_like(
        State(state.clone()),
        Extension(UserId(SPAMMER.into())),
        Path("other-spot".into()),
    )
    .await
    .unwrap();
    assert_eq!(like.0["liked"], true);
    let reply = create_reply(
        State(state.clone()),
        Extension(UserId(SPAMMER.into())),
        Path("other-spot".into()),
        Json(NewReply {
            body: "Zajrzyj do mnie".into(),
            author_name: "Tani Spam".into(),
            parent_reply_id: None,
        }),
    )
    .await
    .unwrap();
    assert!(!reply.1.0.author_shadowed);
    assert_eq!(replies(&state, SPAMMER).await.len(), 2);
    assert!(replies(&state, OTHER).await.is_empty());

    let created: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM notifications WHERE actor_id = $1 AND id <> 'old-alert'",
    )
    .bind(SPAMMER)
    .fetch_one(&state.db)
    .await
    .unwrap();
    assert_eq!(created, 0);

    let me = get_current_user_profile(State(state.clone()), Extension(UserId(SPAMMER.into())))
        .await
        .unwrap();
    assert_eq!(me.0.spots_count, 1);
    let me_json = serde_json::to_string(&me.0).unwrap().to_lowercase();
    assert!(!me_json.contains("shadow") && !me_json.contains("restrict"));
    let admin_status =
        json_of(get_admin_status(State(state.clone()), Extension(UserId(SPAMMER.into()))).await)
            .await;
    assert_eq!(admin_status["isAdmin"], false);
    assert_eq!(admin_status["canBanAccounts"], false);
    mark_notifications_read(
        State(state.clone()),
        Extension(UserId(SPAMMER.into())),
        Query(MarkReadQuery {
            include_moderation: None,
            include_account: None,
            spot_id: None,
            id: None,
        }),
    )
    .await
    .unwrap();
    require_account_unrestricted(&state.db, SPAMMER)
        .await
        .unwrap();
}
