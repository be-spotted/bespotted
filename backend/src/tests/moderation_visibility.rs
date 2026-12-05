use super::*;

pub(super) fn all_spots_query() -> Query<SpotQuery> {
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
        sort: None,
        min_distance_km: None,
        radius_km: None,
        limit: Some(20),
    })
}

pub(super) async fn seed_spot_report_fixture(db: &PgPool) {
    seed_user_profile(db, "author", "Author").await;
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup,
             image_url, media_kind, media_url, media_mime,
             author_id, author_name, created_at)
         VALUES ('hidden-spot', 52, 21, 'Hidden target', 'safety', FALSE,
                 '/uploads/media/hidden.jpg', 'video',
                 '/uploads/media/hidden.mp4', 'video/mp4',
                 'author', 'Author', NOW())",
    )
    .execute(db)
    .await
    .unwrap();
    sqlx::query("INSERT INTO spot_topics (spot_id, topic) VALUES ('hidden-spot', 'safety')")
        .execute(db)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO replies
            (id, spot_id, parent_reply_id, author_id, author_name, body, created_at)
         VALUES
            ('hidden-root', 'hidden-spot', NULL, 'one', 'One', 'Root', NOW()),
            ('hidden-child', 'hidden-spot', 'hidden-root', 'two', 'Two', 'Child', NOW())",
    )
    .execute(db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO notifications (id, user_id, actor_id, spot_id, kind, created_at)
         VALUES ('hidden-notification', 'viewer', 'author', 'hidden-spot', 'followed_spot', NOW())",
    )
    .execute(db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO reports
            (id, reporter_user_id, target_type, target_id, reason, status, created_at)
         VALUES ('spot-report', 'reporter', 'spot', 'hidden-spot', 'reason', 'reviewing', NOW())",
    )
    .execute(db)
    .await
    .unwrap();
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn hiding_spot_removes_it_everywhere_stops_media_issuance_and_keeps_owner_rights() {
    let db = setup_test_db().await;
    seed_spot_report_fixture(&db).await;
    let state = test_state(db);
    seed_current_legal_acceptance(&state.db, "viewer").await;

    let before = list_spots(
        State(state.clone()),
        Extension(UserId("viewer".into())),
        all_spots_query(),
    )
    .await
    .unwrap()
    .0;
    assert_eq!(before.len(), 1);
    assert!(
        before[0]
            .media_url
            .as_deref()
            .is_some_and(|url| url.contains("signature="))
    );

    review_admin_report(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Path("spot-report".into()),
        Json(ReviewReportInput {
            status: "actioned".into(),
            note: Some("confirmed policy violation".into()),
            action: Some("hide_target".into()),
            notify_author: None,
            rule: Some("spam".into()),
            legal_basis: None,
        }),
    )
    .await
    .unwrap();

    let hidden_state: (bool, i64, i64) = sqlx::query_as(
        "SELECT
            moderation_hidden_at IS NOT NULL,
            (SELECT COUNT(*) FROM replies
             WHERE spot_id = 'hidden-spot' AND moderation_hidden_at IS NOT NULL),
            (SELECT COUNT(*) FROM moderation_actions
             WHERE target_type = 'spot' AND target_id = 'hidden-spot')
         FROM spots WHERE id = 'hidden-spot'",
    )
    .fetch_one(&state.db)
    .await
    .unwrap();
    assert_eq!(hidden_state, (true, 2, 1));

    let feed = list_spots(
        State(state.clone()),
        Extension(UserId("viewer".into())),
        all_spots_query(),
    )
    .await
    .unwrap()
    .0;
    assert!(
        feed.is_empty(),
        "warmed cache must not issue a new media URL"
    );
    let profile_spots = list_user_spots(
        State(state.clone()),
        Extension(UserId("viewer".into())),
        Path("author".into()),
        all_spots_query(),
    )
    .await
    .unwrap()
    .0;
    assert!(profile_spots.is_empty());
    let profile = get_user_profile(
        State(state.clone()),
        Extension(UserId("viewer".into())),
        Path("author".into()),
    )
    .await
    .unwrap()
    .0;
    assert_eq!(profile.spots_count, 0);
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
    assert!(hubs.is_empty());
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
    assert!(notifications.is_empty());
    assert!(matches!(
        list_replies(
            State(state.clone()),
            Extension(UserId("viewer".into())),
            Path("hidden-spot".into()),
            Query(ReplyQuery {
                limit: None,
                cursor_after: None,
                cursor_id: None,
            }),
        )
        .await,
        Err(ApiError::NotFound(_))
    ));
    assert!(matches!(
        toggle_like(
            State(state.clone()),
            Extension(UserId("viewer".into())),
            Path("hidden-spot".into()),
        )
        .await,
        Err(ApiError::NotFound(_))
    ));

    let export = export_current_user_data(State(state.clone()), Extension(UserId("author".into())))
        .await
        .unwrap()
        .0;
    assert_eq!(export["spots"].as_array().unwrap().len(), 1);
    delete_spot(
        State(state.clone()),
        Extension(UserId("author".into())),
        Path("hidden-spot".into()),
    )
    .await
    .unwrap();
    let remaining: (i64, i64, i64) = sqlx::query_as(
        "SELECT
            (SELECT COUNT(*) FROM spots WHERE id = 'hidden-spot'),
            (SELECT COUNT(*) FROM replies WHERE spot_id = 'hidden-spot'),
            (SELECT COUNT(*) FROM moderation_actions WHERE report_id = 'spot-report')",
    )
    .fetch_one(&state.db)
    .await
    .unwrap();
    assert_eq!(remaining, (0, 0, 1));
}
