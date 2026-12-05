use super::*;

fn spot_query(sort: Option<&str>) -> Query<SpotQuery> {
    Query(SpotQuery {
        lat: None,
        lng: None,
        id: None,
        following_only: None,
        hide_official: None,
        saved_only: None,
        topic: None,
        meetup_only: None,
        cursor_before: None,
        cursor_distance: None,
        cursor_id: None,
        sort: sort.map(str::to_owned),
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

async fn activate_target(state: &AppState, target: &str) {
    register_authenticated_account(&state.db, target)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO reports
            (id, reporter_user_id, target_type, target_id, reason, status,
             reviewer_user_id, created_at, updated_at)
         VALUES ('visibility-report', 'reporter', 'user', $1, 'reason',
                 'reviewing', 'admin', NOW(), NOW())",
    )
    .bind(target)
    .execute(&state.db)
    .await
    .unwrap();
    let proposal = propose_restriction(
        &state.db,
        "visibility-report",
        "admin",
        "coordinated abuse",
        "first reviewer evidence summary",
        &test_ban_ground(),
    )
    .await
    .unwrap();
    resolve_restriction_proposal(
        &state.db,
        &proposal.id,
        "admin2",
        "independent second reviewer approval",
        true,
    )
    .await
    .unwrap();
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn restricted_contributions_disappear_everywhere_and_restore_without_data_loss() {
    let db = setup_test_db().await;
    for (id, name) in [
        ("owner", "Owner"),
        ("restricted-user", "Restricted"),
        ("viewer", "Viewer"),
    ] {
        register_authenticated_account(&db, id).await.unwrap();
        seed_user_profile(&db, id, name).await;
    }
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup,
             author_id, author_name, created_at)
         VALUES
            ('main-spot', 52, 21, 'Main', 'local', FALSE, 'owner', 'Owner', NOW()),
            ('restricted-spot', 52, 21, 'Hidden', 'local', FALSE,
             'restricted-user', 'Restricted', NOW())",
    )
    .execute(&db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO spot_topics (spot_id, topic) VALUES
            ('main-spot', 'local'), ('restricted-spot', 'local')",
    )
    .execute(&db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO replies
            (id, spot_id, author_id, author_name, body, created_at)
         VALUES
            ('visible-reply', 'main-spot', 'owner', 'Owner', 'Visible', NOW()),
            ('restricted-reply', 'main-spot', 'restricted-user', 'Restricted', 'Hidden', NOW())",
    )
    .execute(&db)
    .await
    .unwrap();
    sqlx::raw_sql(
        "INSERT INTO likes VALUES ('main-spot', 'restricted-user', NOW());
         INSERT INTO spot_saves VALUES ('main-spot', 'restricted-user', NOW());
         INSERT INTO reply_likes VALUES ('visible-reply', 'restricted-user', NOW());
         INSERT INTO follows VALUES ('restricted-user', 'owner', NOW());
         INSERT INTO follows VALUES ('viewer', 'restricted-user', NOW());",
    )
    .execute(&db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO notifications
            (id, user_id, actor_id, spot_id, kind, created_at)
         VALUES
            ('hidden-notification', 'viewer', 'restricted-user', 'main-spot', 'reply', NOW()),
            ('visible-notification', 'viewer', 'owner', 'main-spot', 'followed_spot', NOW()),
            ('hidden-spot-notification', 'viewer', 'restricted-user', 'restricted-spot', 'followed_spot', NOW())",
    )
    .execute(&db)
    .await
    .unwrap();
    let state = test_state(db);
    seed_current_legal_acceptance(&state.db, "viewer").await;
    activate_target(&state, "restricted-user").await;

    let feed = list_spots(
        State(state.clone()),
        Extension(UserId("viewer".into())),
        spot_query(Some("rising")),
    )
    .await
    .unwrap()
    .0;
    assert_eq!(feed.len(), 1);
    assert_eq!(feed[0].id, "main-spot");
    assert_eq!(feed[0].likes_count, 0);
    assert_eq!(feed[0].saves_count, 0);
    assert_eq!(feed[0].replies_count, 1);

    let replies = list_replies(
        State(state.clone()),
        Extension(UserId("viewer".into())),
        Path("main-spot".into()),
        reply_query(),
    )
    .await
    .unwrap()
    .0;
    assert_eq!(replies.len(), 1);
    assert_eq!(replies[0].id, "visible-reply");
    assert_eq!(replies[0].likes_count, 0);

    let hubs = list_hubs(
        State(state.clone()),
        Extension(UserId("viewer".into())),
        Query(HubQuery {
            lat: None,
            lng: None,
            radius_km: None,
            limit: None,
        }),
    )
    .await
    .unwrap()
    .0;
    assert_eq!(hubs.len(), 1);
    assert_eq!(hubs[0].posts_count, 1);
    assert_eq!(hubs[0].active_people_count, 1);
    assert_eq!(hubs[0].likes_count, 0);
    assert_eq!(hubs[0].replies_count, 1);

    let notifications = list_notifications(
        State(state.clone()),
        Extension(UserId("viewer".into())),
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
    .unwrap()
    .0;
    assert_eq!(notifications.len(), 1);
    assert_eq!(notifications[0].id, "visible-notification");

    let hidden_profile = get_user_profile(
        State(state.clone()),
        Extension(UserId("viewer".into())),
        Path("restricted-user".into()),
    )
    .await;
    assert!(matches!(hidden_profile, Err(ApiError::NotFound(_))));
    let follow_hidden = follow_user(
        State(state.clone()),
        Extension(UserId("viewer".into())),
        Path("restricted-user".into()),
    )
    .await;
    assert!(matches!(follow_hidden, Err(ApiError::NotFound(_))));
    let hidden_spot_list = list_user_spots(
        State(state.clone()),
        Extension(UserId("viewer".into())),
        Path("restricted-user".into()),
        spot_query(None),
    )
    .await;
    assert!(matches!(hidden_spot_list, Err(ApiError::NotFound(_))));
    let own_profile = get_current_user_profile(
        State(state.clone()),
        Extension(UserId("restricted-user".into())),
    )
    .await
    .unwrap()
    .0;
    assert_eq!(own_profile.spots_count, 0);

    let owner_profile = get_user_profile(
        State(state.clone()),
        Extension(UserId("viewer".into())),
        Path("owner".into()),
    )
    .await
    .unwrap()
    .0;
    assert_eq!(owner_profile.followers_count, 0);
    let followers = list_user_followers(
        State(state.clone()),
        Extension(UserId("viewer".into())),
        Path("owner".into()),
        Query(UserListQuery {
            cursor_after: None,
            limit: None,
        }),
    )
    .await
    .unwrap()
    .0;
    assert!(followers.is_empty());

    restore_restriction(
        &state.db,
        "restricted-user",
        "admin3",
        "appeal upheld",
        "account restored after independent appeal",
        true,
    )
    .await
    .unwrap();
    clear_all_response_caches(&state).await;
    let restored_feed = list_spots(
        State(state.clone()),
        Extension(UserId("viewer".into())),
        spot_query(None),
    )
    .await
    .unwrap()
    .0;
    assert_eq!(restored_feed.len(), 2);
    assert_eq!(
        restored_feed
            .iter()
            .find(|spot| spot.id == "main-spot")
            .unwrap()
            .likes_count,
        1
    );
    let restored_owner = get_user_profile(
        State(state),
        Extension(UserId("viewer".into())),
        Path("owner".into()),
    )
    .await
    .unwrap()
    .0;
    assert_eq!(restored_owner.followers_count, 1);
}
