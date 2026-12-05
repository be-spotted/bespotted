use super::*;
use crate::routes::duplicate_submit::find_recent_duplicate_reply;

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn replies_show_current_profile_name_with_stored_fallback() {
    let db = setup_test_db().await;
    let state = test_state(db);
    let now = Utc::now();
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, author_id, author_name,
             created_at, expires_at)
         VALUES ('spot', 52.0, 21.0, 'Spot', '', FALSE, 'creator', 'Creator', $1,
                 $1 + INTERVAL '1 day')",
    )
    .bind(now)
    .execute(&state.db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO replies (id, spot_id, parent_reply_id, author_id, author_name, body, created_at)
         VALUES
            ('renamed-reply', 'spot', NULL, 'renamed', 'Old Name', 'Hej', $1),
            ('no-profile-reply', 'spot', NULL, 'no-profile', 'Stored Name', 'Czesc', $1 + INTERVAL '1 second')",
    )
    .bind(now)
    .execute(&state.db)
    .await
    .unwrap();
    seed_user_profile(&state.db, "renamed", "New Name").await;

    let Json(replies) = list_replies(
        State(state.clone()),
        Extension(UserId("viewer".to_string())),
        Path("spot".to_string()),
        Query(ReplyQuery {
            limit: None,
            cursor_after: None,
            cursor_id: None,
        }),
    )
    .await
    .unwrap();
    let names: Vec<_> = replies
        .iter()
        .map(|reply| (reply.id.as_str(), reply.author_name.as_str()))
        .collect();
    assert_eq!(
        names,
        vec![
            ("renamed-reply", "New Name"),
            ("no-profile-reply", "Stored Name")
        ]
    );

    let duplicate = find_recent_duplicate_reply(&state.db, "renamed", "spot", None, "Hej", now)
        .await
        .unwrap()
        .expect("recent reply should be found");
    assert_eq!(duplicate.author_name, "New Name");
}
