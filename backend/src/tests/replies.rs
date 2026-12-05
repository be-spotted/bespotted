use super::*;

// tests/mod.rs is at the file size limit, so this module hangs off replies.
#[path = "reply_notifications.rs"]
mod reply_notifications;
#[path = "top_replies.rs"]
mod top_replies;

async fn seed_spot_and_reply(db: &PgPool) {
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, meetup_at,
             image_url, author_id, author_name, author_avatar, created_at)
         VALUES
            ('spot-visible', 52.0, 21.0, 'Sasiedzki spacer', '', FALSE, NULL,
             NULL, 'creator', 'Creator', NULL, '2026-07-01T00:00:00Z'),
            ('spot-other', 52.1, 21.1, 'Inny spot', '', FALSE, NULL,
             NULL, 'creator', 'Creator', NULL, '2026-07-01T00:00:00Z')",
    )
    .execute(db)
    .await
    .expect("Could not seed visible spot");

    sqlx::query(
        "INSERT INTO replies
            (id, spot_id, parent_reply_id, author_id, author_name, body, created_at)
         VALUES
            ('reply-alice', 'spot-visible', NULL, 'alice', 'Alice', 'Od Alice', '2026-07-01T01:00:00Z'),
            ('reply-bob', 'spot-visible', NULL, 'bob', 'Bob', 'Od Boba', '2026-07-01T02:00:00Z')",
    )
    .execute(db)
    .await
    .expect("Could not seed replies");
}

fn reply_page(
    limit: Option<i64>,
    cursor_after: Option<String>,
    cursor_id: Option<String>,
) -> Query<ReplyQuery> {
    Query(ReplyQuery {
        limit,
        cursor_after,
        cursor_id,
    })
}

#[test]
fn reply_page_limit_defaults_and_clamps_to_root_bounds() {
    let (default_limit, default_cursor) = parse_reply_page(ReplyQuery {
        limit: None,
        cursor_after: None,
        cursor_id: None,
    })
    .unwrap();
    assert_eq!(default_limit, 40);
    assert!(default_cursor.is_none());

    for (requested, expected) in [(0, 1), (1, 1), (50, 50), (500, 50)] {
        let (limit, cursor) = parse_reply_page(ReplyQuery {
            limit: Some(requested),
            cursor_after: None,
            cursor_id: None,
        })
        .unwrap();
        assert_eq!(limit, expected);
        assert!(cursor.is_none());
    }
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn list_replies_hides_blocked_roots_and_children_without_orphans() {
    let db = setup_test_db().await;
    let state = test_state(db);
    seed_spot_and_reply(&state.db).await;
    sqlx::query(
        "INSERT INTO replies
            (id, spot_id, parent_reply_id, author_id, author_name, body, created_at)
         VALUES
            ('child-alice', 'spot-visible', 'reply-alice', 'safe-child', 'Safe', 'Nie może zostać sierotą', '2026-07-01T01:10:00Z'),
            ('child-blocked', 'spot-visible', 'reply-bob', 'blocked-child', 'Blocked', 'Ukryte dziecko', '2026-07-01T02:10:00Z'),
            ('child-visible', 'spot-visible', 'reply-bob', 'safe-child', 'Safe', 'Widoczne dziecko', '2026-07-01T02:20:00Z'),
            ('cross-spot-child', 'spot-other', 'reply-bob', 'safe-child', 'Safe', 'Nie może wyciec', '2026-07-01T02:30:00Z')",
    )
    .execute(&state.db)
    .await
    .expect("Could not seed child replies");
    sqlx::query(
        "INSERT INTO blocks (blocker_id, blocked_id, created_at)
         VALUES
            ('viewer', 'alice', '2026-07-01T03:00:00Z'),
            ('viewer', 'blocked-child', '2026-07-01T03:01:00Z')",
    )
    .execute(&state.db)
    .await
    .expect("Could not seed block");

    let replies = list_replies(
        State(state),
        Extension(UserId("viewer".to_string())),
        Path("spot-visible".to_string()),
        reply_page(None, None, None),
    )
    .await
    .expect("Visible replies should load");

    let ids: Vec<_> = replies.0.iter().map(|reply| reply.id.as_str()).collect();
    assert_eq!(ids, vec!["reply-bob", "child-visible"]);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn reply_root_cursor_keeps_complete_threads_with_identical_timestamps() {
    let db = setup_test_db().await;
    let state = test_state(db);
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup,
             author_id, author_name, created_at)
         VALUES ('cursor-spot', 52, 21, 'Cursor', '', FALSE,
                 'creator', 'Creator', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO replies
            (id, spot_id, parent_reply_id, author_id, author_name, body, created_at)
         VALUES
            ('root-a', 'cursor-spot', NULL, 'a', 'A', 'A', '2026-07-01T10:00:00Z'),
            ('child-a1', 'cursor-spot', 'root-a', 'a1', 'A1', 'A1', '2026-07-01T10:01:00Z'),
            ('child-a2', 'cursor-spot', 'root-a', 'a2', 'A2', 'A2', '2026-07-01T10:02:00Z'),
            ('root-b', 'cursor-spot', NULL, 'b', 'B', 'B', '2026-07-01T10:00:00Z'),
            ('child-b1', 'cursor-spot', 'root-b', 'b1', 'B1', 'B1', '2026-07-01T10:03:00Z'),
            ('root-c', 'cursor-spot', NULL, 'c', 'C', 'C', '2026-07-01T10:00:00Z'),
            ('child-c1', 'cursor-spot', 'root-c', 'c1', 'C1', 'C1', '2026-07-01T10:04:00Z')",
    )
    .execute(&state.db)
    .await
    .unwrap();

    let first = list_replies(
        State(state.clone()),
        Extension(UserId("viewer".into())),
        Path("cursor-spot".into()),
        reply_page(Some(2), None, None),
    )
    .await
    .unwrap()
    .0;
    let first_ids: Vec<_> = first.iter().map(|reply| reply.id.as_str()).collect();
    assert_eq!(
        first_ids,
        vec!["root-a", "child-a1", "child-a2", "root-b", "child-b1"]
    );
    let last_root = first
        .iter()
        .rfind(|reply| reply.parent_reply_id.is_none())
        .unwrap();

    let second = list_replies(
        State(state),
        Extension(UserId("viewer".into())),
        Path("cursor-spot".into()),
        reply_page(
            Some(2),
            Some(last_root.created_at.to_rfc3339()),
            Some(last_root.id.clone()),
        ),
    )
    .await
    .unwrap()
    .0;
    let second_ids: Vec<_> = second.iter().map(|reply| reply.id.as_str()).collect();
    assert_eq!(second_ids, vec!["root-c", "child-c1"]);

    let all_roots: Vec<_> = first
        .iter()
        .chain(second.iter())
        .filter(|reply| reply.parent_reply_id.is_none())
        .map(|reply| reply.id.as_str())
        .collect();
    assert_eq!(all_roots, vec!["root-a", "root-b", "root-c"]);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn reply_cursor_requires_valid_timestamp_and_nonempty_id_pair() {
    let db = setup_test_db().await;
    let state = test_state(db);
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup,
             author_id, author_name, created_at)
         VALUES ('cursor-validation', 52, 21, 'Cursor', '', FALSE,
                 'creator', 'Creator', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();

    for query in [
        reply_page(None, Some("2026-07-01T10:00:00Z".into()), None),
        reply_page(None, None, Some("root-a".into())),
        reply_page(None, Some("not-a-date".into()), Some("root-a".into())),
        reply_page(None, Some("2026-07-01T10:00:00Z".into()), Some(" ".into())),
    ] {
        let result = list_replies(
            State(state.clone()),
            Extension(UserId("viewer".into())),
            Path("cursor-validation".into()),
            query,
        )
        .await;
        assert!(matches!(result, Err(ApiError::BadRequest(_))));
    }
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn toggle_reply_like_updates_reply_state() {
    let db = setup_test_db().await;
    let state = test_state(db);
    seed_spot_and_reply(&state.db).await;

    let liked_on = toggle_reply_like(
        State(state.clone()),
        Extension(UserId("viewer".to_string())),
        Path("reply-alice".to_string()),
    )
    .await
    .expect("Reply like should toggle on")
    .0;

    assert_eq!(liked_on["liked"].as_bool(), Some(true));
    assert_eq!(liked_on["likesCount"].as_i64(), Some(1));

    let replies = list_replies(
        State(state.clone()),
        Extension(UserId("viewer".to_string())),
        Path("spot-visible".to_string()),
        reply_page(None, None, None),
    )
    .await
    .expect("Liked reply should remain visible")
    .0;
    let alice = replies
        .iter()
        .find(|reply| reply.id == "reply-alice")
        .expect("Alice reply should be listed");
    assert!(alice.liked);
    assert_eq!(alice.likes_count, 1);

    let liked_off = toggle_reply_like(
        State(state),
        Extension(UserId("viewer".to_string())),
        Path("reply-alice".to_string()),
    )
    .await
    .expect("Reply like should toggle off")
    .0;

    assert_eq!(liked_off["liked"].as_bool(), Some(false));
    assert_eq!(liked_off["likesCount"].as_i64(), Some(0));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn toggle_reply_like_rejects_blocked_reply_author() {
    let db = setup_test_db().await;
    let state = test_state(db);
    seed_spot_and_reply(&state.db).await;
    sqlx::query(
        "INSERT INTO blocks (blocker_id, blocked_id, created_at)
         VALUES ('alice', 'viewer', '2026-07-01T03:00:00Z')",
    )
    .execute(&state.db)
    .await
    .expect("Could not seed reverse block");

    let result = toggle_reply_like(
        State(state),
        Extension(UserId("viewer".to_string())),
        Path("reply-alice".to_string()),
    )
    .await;

    assert!(matches!(result, Err(ApiError::NotFound(_))));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn toggle_reply_like_rejects_own_reply() {
    let db = setup_test_db().await;
    let state = test_state(db);
    seed_spot_and_reply(&state.db).await;

    let result = toggle_reply_like(
        State(state.clone()),
        Extension(UserId("alice".to_string())),
        Path("reply-alice".to_string()),
    )
    .await;

    assert!(
        matches!(result, Err(ApiError::Conflict(message)) if message == "Nie możesz podziękować za własny komentarz.")
    );
    let likes: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM reply_likes WHERE reply_id = 'reply-alice'")
            .fetch_one(&state.db)
            .await
            .unwrap();
    assert_eq!(likes, 0);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn list_replies_includes_signed_profile_avatar() {
    let db = setup_test_db().await;
    let state = test_state(db);
    seed_spot_and_reply(&state.db).await;
    seed_user_profile(&state.db, "alice", "Alice").await;
    sqlx::query(
        "UPDATE user_profiles SET avatar_url = '/uploads/avatars/alice.jpg' WHERE user_id = 'alice'",
    )
    .execute(&state.db)
    .await
    .unwrap();

    let replies = list_replies(
        State(state),
        Extension(UserId("viewer".to_string())),
        Path("spot-visible".to_string()),
        reply_page(None, None, None),
    )
    .await
    .unwrap()
    .0;
    let alice = replies
        .iter()
        .find(|reply| reply.id == "reply-alice")
        .unwrap();
    assert!(alice.author_avatar.as_deref().is_some_and(|url| {
        url.starts_with("/uploads/avatars/alice.jpg?expires=") && url.contains("&signature=")
    }));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn create_reply_uses_saved_profile_name_instead_of_request_name() {
    let db = setup_test_db().await;
    let state = test_state(db);
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup,
             author_id, author_name, created_at)
         VALUES ('identity-spot', 52.0, 21.0, 'Test', '', FALSE,
                 'creator', 'Creator', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();
    seed_user_profile(&state.db, "responder", "Prawdziwa nazwa").await;
    seed_current_legal_acceptance(&state.db, "responder").await;

    let reply = create_reply(
        State(state),
        Extension(UserId("responder".to_string())),
        Path("identity-spot".to_string()),
        Json(NewReply {
            body: "Normalna odpowiedź".to_string(),
            author_name: "Podszywam się".to_string(),
            parent_reply_id: None,
        }),
    )
    .await
    .expect("Reply should be created")
    .1;

    assert_eq!(reply.0.author_name, "Prawdziwa nazwa");
}
