use super::*;

fn top_query(ids: &str) -> Query<TopReplyQuery> {
    Query(TopReplyQuery {
        ids: Some(ids.to_owned()),
    })
}

#[test]
fn top_reply_ids_are_trimmed_deduplicated_and_bounded() {
    assert_eq!(
        parse_top_reply_ids(Some(" a, b,,a ,c")).unwrap(),
        vec!["a", "b", "c"]
    );
    assert!(parse_top_reply_ids(None).unwrap().is_empty());
    let too_many = (0..=MAX_TOP_REPLY_SPOTS)
        .map(|index| format!("spot-{index}"))
        .collect::<Vec<_>>()
        .join(",");
    assert!(parse_top_reply_ids(Some(&too_many)).is_err());
    assert!(parse_top_reply_ids(Some("ok,bad\u{7}id")).is_err());
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn top_replies_pick_the_most_liked_visible_root_per_spot() {
    let db = setup_test_db().await;
    let state = test_state(db);
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup,
             author_id, author_name, created_at)
         VALUES
            ('spot-liked', 52, 21, 'Liked', '', FALSE, 'creator', 'Creator', NOW()),
            ('spot-early', 52, 21, 'Early', '', FALSE, 'creator', 'Creator', NOW()),
            ('spot-blocked', 52, 21, 'Blocked', '', FALSE, 'creator', 'Creator', NOW()),
            ('spot-empty', 52, 21, 'Empty', '', FALSE, 'creator', 'Creator', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO replies
            (id, spot_id, parent_reply_id, author_id, author_name, body, created_at)
         VALUES
            ('liked-first', 'spot-liked', NULL, 'a', 'A', 'First', '2026-07-01T10:00:00Z'),
            ('liked-top', 'spot-liked', NULL, 'b', 'B', 'Top', '2026-07-01T11:00:00Z'),
            ('liked-child', 'spot-liked', 'liked-first', 'c', 'C', 'Child', '2026-07-01T12:00:00Z'),
            ('early-a', 'spot-early', NULL, 'a', 'A', 'Early A', '2026-07-01T10:00:00Z'),
            ('early-b', 'spot-early', NULL, 'b', 'B', 'Early B', '2026-07-01T11:00:00Z'),
            ('blocked-only', 'spot-blocked', NULL, 'enemy', 'Enemy', 'Hidden', '2026-07-01T10:00:00Z')",
    )
    .execute(&state.db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO reply_likes (reply_id, user_id, created_at)
         VALUES
            ('liked-top', 'x', NOW()),
            ('liked-top', 'viewer', NOW()),
            ('liked-child', 'x', NOW()),
            ('liked-child', 'y', NOW()),
            ('liked-child', 'z', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO blocks (blocker_id, blocked_id, created_at)
         VALUES ('viewer', 'enemy', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();

    let rows = list_top_replies(
        State(state),
        Extension(UserId("viewer".into())),
        top_query("spot-liked,spot-early,spot-blocked,spot-empty,missing"),
    )
    .await
    .unwrap()
    .0;
    let mut picked: Vec<_> = rows
        .iter()
        .map(|reply| {
            (
                reply.spot_id.as_str(),
                reply.id.as_str(),
                reply.likes_count,
                reply.liked,
            )
        })
        .collect();
    picked.sort();
    assert_eq!(
        picked,
        vec![
            ("spot-early", "early-a", 0, false),
            ("spot-liked", "liked-top", 2, true),
        ]
    );
}
