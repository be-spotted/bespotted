use super::*;

const SPOT: &str = "edit-spot";

async fn reply_state() -> AppState {
    let db = setup_test_db().await;
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup,
             author_id, author_name, created_at)
         VALUES ($1, 52.0, 21.0, 'Test', '', FALSE, 'creator', 'Creator', NOW())",
    )
    .bind(SPOT)
    .execute(&db)
    .await
    .unwrap();
    for (id, handle) in [("writer", "writer"), ("ala-id", "ala"), ("bob-id", "bob")] {
        seed_user_profile(&db, id, &format!("Name {handle}")).await;
        sqlx::query("UPDATE user_profiles SET handle = $2 WHERE user_id = $1")
            .bind(id)
            .bind(handle)
            .execute(&db)
            .await
            .unwrap();
        seed_current_legal_acceptance(&db, id).await;
    }
    test_state(db)
}

async fn reply_as(state: &AppState, user: &str, body: &str, parent: Option<&str>) -> Reply {
    create_reply(
        State(state.clone()),
        Extension(UserId(user.into())),
        Path(SPOT.to_string()),
        Json(NewReply {
            body: body.into(),
            author_name: "Ignored".into(),
            parent_reply_id: parent.map(str::to_owned),
        }),
    )
    .await
    .expect("Reply should be created")
    .1
    .0
}

async fn edit_as(
    state: &AppState,
    user: &str,
    reply_id: &str,
    body: &str,
) -> Result<Reply, ApiError> {
    update_reply(
        State(state.clone()),
        Extension(UserId(user.into())),
        Path(reply_id.to_string()),
        Json(ReplyUpdate { body: body.into() }),
    )
    .await
    .map(|Json(reply)| reply)
}

async fn delete_as(state: &AppState, user: &str, reply_id: &str) -> Result<StatusCode, ApiError> {
    delete_reply(
        State(state.clone()),
        Extension(UserId(user.into())),
        Path(reply_id.to_string()),
    )
    .await
}

async fn listed(state: &AppState, reader: &str) -> Vec<Reply> {
    list_replies(
        State(state.clone()),
        Extension(UserId(reader.into())),
        Path(SPOT.to_string()),
        Query(ReplyQuery {
            limit: None,
            cursor_after: None,
            cursor_id: None,
        }),
    )
    .await
    .unwrap()
    .0
}

async fn stored_body(db: &PgPool, reply_id: &str) -> (String, bool) {
    sqlx::query_as("SELECT body, edited_at IS NOT NULL FROM replies WHERE id = $1")
        .bind(reply_id)
        .fetch_one(db)
        .await
        .unwrap()
}

async fn mention_notices(db: &PgPool) -> Vec<String> {
    sqlx::query_scalar(
        "SELECT user_id FROM notifications WHERE spot_id = $1 AND kind = 'mention' ORDER BY user_id",
    )
    .bind(SPOT)
    .fetch_all(db)
    .await
    .unwrap()
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn an_edit_changes_the_text_for_every_reader_and_keeps_the_likes() {
    let state = reply_state().await;
    let reply = reply_as(&state, "writer", "Pierwsza wersja", None).await;
    assert!(reply.edited_at.is_none());
    let _ = toggle_reply_like(
        State(state.clone()),
        Extension(UserId("ala-id".into())),
        Path(reply.id.clone()),
    )
    .await
    .unwrap();
    // The reader's page is cached before the edit and must not survive it.
    assert_eq!(listed(&state, "ala-id").await[0].body, "Pierwsza wersja");

    let edited = edit_as(&state, "writer", &reply.id, "  Druga wersja  ")
        .await
        .unwrap();
    assert_eq!(edited.body, "Druga wersja");
    assert!(edited.edited_at.is_some());
    assert_eq!(edited.likes_count, 1);
    assert_eq!(
        edited.created_at.timestamp_micros(),
        reply.created_at.timestamp_micros()
    );

    let seen = listed(&state, "ala-id").await;
    assert_eq!(seen.len(), 1);
    assert_eq!(seen[0].body, "Druga wersja");
    assert!(seen[0].edited_at.is_some());
    assert!(seen[0].liked);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn saving_the_same_text_is_not_an_edit() {
    let state = reply_state().await;
    let reply = reply_as(&state, "writer", "Bez zmian", None).await;

    let same = edit_as(&state, "writer", &reply.id, " Bez zmian ")
        .await
        .unwrap();
    assert!(same.edited_at.is_none());
    assert_eq!(
        stored_body(&state.db, &reply.id).await,
        ("Bez zmian".into(), false)
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn only_the_author_edits_and_never_a_hidden_reply() {
    let state = reply_state().await;
    let reply = reply_as(&state, "writer", "Moje", None).await;

    let stranger = edit_as(&state, "ala-id", &reply.id, "Cudze").await;
    assert!(matches!(stranger, Err(ApiError::NotFound(_))));
    for body in ["   ", &"a".repeat(281)] {
        let invalid = edit_as(&state, "writer", &reply.id, body).await;
        assert!(matches!(invalid, Err(ApiError::BadRequest(_))));
    }

    sqlx::query(
        "UPDATE replies SET moderation_hidden_at = NOW(), moderation_hidden_by_action_id = 'action'
         WHERE id = $1",
    )
    .bind(&reply.id)
    .execute(&state.db)
    .await
    .unwrap();
    let hidden = edit_as(&state, "writer", &reply.id, "Po ukryciu").await;
    assert!(matches!(hidden, Err(ApiError::NotFound(_))));
    assert_eq!(
        stored_body(&state.db, &reply.id).await,
        ("Moje".into(), false)
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_blocked_edit_keeps_the_old_text() {
    let state = reply_state().await;
    let reply = reply_as(&state, "writer", "Spokojny komentarz", None).await;

    let blocked = edit_as(
        &state,
        "writer",
        &reply.id,
        "Podaj kod BLIK i odbierz nagrodę",
    )
    .await;
    assert!(matches!(blocked, Err(ApiError::ModerationBlocked(_))));
    assert_eq!(
        stored_body(&state.db, &reply.id).await,
        ("Spokojny komentarz".into(), false)
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn an_edit_replaces_the_mentions_and_notifies_only_new_people() {
    let state = reply_state().await;
    let reply = reply_as(&state, "writer", "Idę z @ala", None).await;
    assert_eq!(mention_notices(&state.db).await, vec!["ala-id"]);
    sqlx::query("DELETE FROM notifications WHERE spot_id = $1")
        .bind(SPOT)
        .execute(&state.db)
        .await
        .unwrap();

    let edited = edit_as(&state, "writer", &reply.id, "Idę z @ala i @bob")
        .await
        .unwrap();
    let ids: Vec<&str> = edited.mentions.iter().map(|m| m.user_id.as_str()).collect();
    assert_eq!(ids, vec!["ala-id", "bob-id"]);
    assert_eq!(mention_notices(&state.db).await, vec!["bob-id"]);

    let cleared = edit_as(&state, "writer", &reply.id, "Idę sam")
        .await
        .unwrap();
    assert!(cleared.mentions.is_empty());
    let left: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM content_mentions WHERE reply_id = $1")
        .bind(&reply.id)
        .fetch_one(&state.db)
        .await
        .unwrap();
    assert_eq!(left, 0);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_delete_removes_the_reply_with_its_answers_and_only_for_the_author() {
    let state = reply_state().await;
    let root = reply_as(&state, "writer", "Wątek z @ala", None).await;
    let answer = reply_as(&state, "ala-id", "Odpowiedź w wątku", Some(&root.id)).await;
    let other = reply_as(&state, "bob-id", "Osobny komentarz", None).await;
    let _ = toggle_reply_like(
        State(state.clone()),
        Extension(UserId("bob-id".into())),
        Path(root.id.clone()),
    )
    .await
    .unwrap();
    assert_eq!(listed(&state, "bob-id").await.len(), 3);

    let stranger = delete_as(&state, "ala-id", &root.id).await;
    assert!(matches!(stranger, Err(ApiError::NotFound(_))));
    assert_eq!(
        delete_as(&state, "writer", &root.id).await.unwrap(),
        StatusCode::NO_CONTENT
    );

    let left: Vec<String> = listed(&state, "bob-id")
        .await
        .into_iter()
        .map(|r| r.id)
        .collect();
    assert_eq!(left, vec![other.id.clone()]);
    let rows: (i64, i64, i64) = sqlx::query_as(
        "SELECT (SELECT COUNT(*) FROM replies WHERE id = ANY($1)),
                (SELECT COUNT(*) FROM reply_likes WHERE reply_id = ANY($1)),
                (SELECT COUNT(*) FROM content_mentions WHERE reply_id = ANY($1))",
    )
    .bind(vec![root.id.clone(), answer.id.clone()])
    .fetch_one(&state.db)
    .await
    .unwrap();
    assert_eq!(rows, (0, 0, 0));

    let again = delete_as(&state, "writer", &root.id).await;
    assert!(matches!(again, Err(ApiError::NotFound(_))));
}
