use super::duplicate_submit::*;
use super::*;
use crate::routes::duplicate_submit::*;

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn concurrent_replies_store_one_row() {
    let state = spot_state(&["responder"]).await;
    seed_reply_spot(&state.db).await;

    let mut handles = Vec::new();
    for _ in 0..6 {
        let state = state.clone();
        handles.push(tokio::spawn(async move {
            submit_reply(&state, "responder", "reply-spot", "Rownolegle", None)
                .await
                .map(|(status, Json(reply))| (status, reply.id))
        }));
    }
    let mut results = Vec::new();
    for handle in handles {
        results.push(handle.await.unwrap().unwrap());
    }

    let created = results
        .iter()
        .filter(|(status, _)| *status == StatusCode::CREATED)
        .count();
    assert_eq!(created, 1);
    assert!(results.iter().all(|(_, id)| *id == results[0].1));
    assert_eq!(count(&state.db, "SELECT COUNT(*) FROM replies").await, 1);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn repeated_reply_returns_existing_row_and_spends_one_rate_slot() {
    let state = spot_state(&["responder"]).await;
    seed_reply_spot(&state.db).await;

    let (first_status, Json(first)) =
        submit_reply(&state, "responder", "reply-spot", "Dobra kawa", None)
            .await
            .unwrap();
    let (second_status, Json(second)) =
        submit_reply(&state, "responder", "reply-spot", "  Dobra kawa  ", None)
            .await
            .unwrap();

    assert_eq!(first_status, StatusCode::CREATED);
    assert_eq!(second_status, StatusCode::OK);
    assert_eq!(first.id, second.id);
    assert_eq!(count(&state.db, "SELECT COUNT(*) FROM replies").await, 1);
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM rate_limit_events").await,
        1
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn reply_outside_window_or_with_other_identity_creates_a_new_row() {
    let state = spot_state(&["responder", "other"]).await;
    seed_reply_spot(&state.db).await;
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup,
             author_id, author_name, created_at)
         VALUES ('reply-spot-2', 52.0, 21.0, 'Drugi', '', FALSE, 'creator', 'Creator', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();

    let (_, Json(root)) = submit_reply(&state, "responder", "reply-spot", "Ta sama tresc", None)
        .await
        .unwrap();

    let (status, Json(other_text)) =
        submit_reply(&state, "responder", "reply-spot", "Inna tresc", None)
            .await
            .unwrap();
    assert_eq!(status, StatusCode::CREATED);
    assert_ne!(other_text.id, root.id);

    let (status, Json(other_spot)) =
        submit_reply(&state, "responder", "reply-spot-2", "Ta sama tresc", None)
            .await
            .unwrap();
    assert_eq!(status, StatusCode::CREATED);
    assert_ne!(other_spot.id, root.id);

    let (status, Json(other_author)) =
        submit_reply(&state, "other", "reply-spot", "Ta sama tresc", None)
            .await
            .unwrap();
    assert_eq!(status, StatusCode::CREATED);
    assert_ne!(other_author.id, root.id);
    assert_eq!(count(&state.db, "SELECT COUNT(*) FROM replies").await, 4);

    backdate(&state.db, "replies", "61 seconds").await;
    let blocked = submit_reply(&state, "responder", "reply-spot", "Ta sama tresc", None).await;
    assert!(matches!(blocked, Err(ApiError::BadRequest(_))));

    backdate(&state.db, "replies", "2 hours").await;
    let (status, Json(later)) =
        submit_reply(&state, "responder", "reply-spot", "Ta sama tresc", None)
            .await
            .unwrap();
    assert_eq!(status, StatusCode::CREATED);
    assert_ne!(later.id, root.id);
    assert_eq!(count(&state.db, "SELECT COUNT(*) FROM replies").await, 5);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn hidden_reply_is_not_returned_as_a_duplicate() {
    let state = spot_state(&["responder"]).await;
    seed_reply_spot(&state.db).await;
    let (_, Json(first)) = submit_reply(&state, "responder", "reply-spot", "Zgloszona", None)
        .await
        .unwrap();
    sqlx::query(
        "UPDATE replies SET moderation_hidden_at = NOW(), moderation_hidden_by_action_id = 'action'
         WHERE id = $1",
    )
    .bind(&first.id)
    .execute(&state.db)
    .await
    .unwrap();

    let second = submit_reply(&state, "responder", "reply-spot", "Zgloszona", None).await;
    assert!(second.is_err());
    assert_eq!(count(&state.db, "SELECT COUNT(*) FROM replies").await, 1);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn reply_duplicate_lookup_distinguishes_the_parent_reply() {
    let state = spot_state(&["responder"]).await;
    seed_reply_spot(&state.db).await;
    sqlx::query(
        "INSERT INTO replies
            (id, spot_id, parent_reply_id, author_id, author_name, body, created_at)
         VALUES
            ('root-a', 'reply-spot', NULL, 'responder', 'R', 'Korzen A', NOW() - INTERVAL '1 hour'),
            ('root-b', 'reply-spot', NULL, 'responder', 'R', 'Korzen B', NOW() - INTERVAL '1 hour'),
            ('child-a', 'reply-spot', 'root-a', 'responder', 'R', 'Ta sama', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();

    let find = |parent: Option<&'static str>| {
        let db = state.db.clone();
        async move {
            find_recent_duplicate_reply(
                &db,
                "responder",
                "reply-spot",
                parent,
                "Ta sama",
                Utc::now(),
            )
            .await
            .unwrap()
        }
    };
    assert_eq!(find(Some("root-a")).await.unwrap().id, "child-a");
    assert!(find(Some("root-b")).await.is_none());
    assert!(find(None).await.is_none());
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn reply_waits_for_the_submit_lock_and_returns_the_row_that_won() {
    let state = spot_state(&["responder"]).await;
    seed_reply_spot(&state.db).await;

    let mut winner = state.db.begin().await.unwrap();
    lock_duplicate_submit(
        &mut winner,
        "responder",
        &reply_submit_scope("reply-spot", None, "Wyscig"),
    )
    .await
    .unwrap();

    let mut loser = tokio::spawn({
        let state = state.clone();
        async move { submit_reply(&state, "responder", "reply-spot", "Wyscig", None).await }
    });
    let early = tokio::time::timeout(StdDuration::from_millis(500), &mut loser).await;
    assert!(
        early.is_err(),
        "the second request should wait for the lock"
    );

    sqlx::query(
        "INSERT INTO replies (id, spot_id, author_id, author_name, body, created_at)
         VALUES ('winner', 'reply-spot', 'responder', 'responder', 'Wyscig', NOW())",
    )
    .execute(&mut *winner)
    .await
    .unwrap();
    winner.commit().await.unwrap();

    let (status, Json(reply)) = loser.await.unwrap().unwrap();
    assert_eq!(status, StatusCode::OK);
    assert_eq!(reply.id, "winner");
    assert_eq!(count(&state.db, "SELECT COUNT(*) FROM replies").await, 1);
}
