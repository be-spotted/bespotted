use super::*;

async fn reply_as(state: &AppState, author: &str, spot_id: &str, body: &str) {
    let _created = create_reply(
        State(state.clone()),
        Extension(UserId(author.into())),
        Path(spot_id.to_owned()),
        Json(NewReply {
            body: body.into(),
            author_name: format!("Name {author}"),
            parent_reply_id: None,
        }),
    )
    .await
    .unwrap();
}

async fn block(db: &PgPool, blocker: &str, blocked: &str) {
    sqlx::query("INSERT INTO blocks VALUES ($1, $2, NOW())")
        .bind(blocker)
        .bind(blocked)
        .execute(db)
        .await
        .unwrap();
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn an_anonymous_caption_mentions_nobody() {
    let state = mention_state().await;
    seed_people(&state.db, &[("ala-id", "ala")]).await;

    let spot = post_as(
        &state,
        AUTHOR,
        "Ktoś zgubił klucze, @ala?",
        &[("is_anonymous", "true")],
    )
    .await
    .unwrap();
    assert_eq!(spot.author_id, "");
    assert!(spot.mentions.0.is_empty());
    let stored: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM content_mentions WHERE spot_id = $1")
            .bind(&spot.id)
            .fetch_one(&state.db)
            .await
            .unwrap();
    assert_eq!(stored, 0);
    assert!(mentioned(&state.db, &spot.id).await.is_empty());
    assert!(inbox(&state, "ala-id", true).await.is_empty());
}

// A block against the hidden author must change nothing the mentioned person
// can see, or blocking suspects one by one would name the author.
#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn blocks_against_an_anonymous_author_change_no_reply_mention() {
    let state = mention_state().await;
    seed_people(&state.db, &[("ala-id", "ala"), ("replier", "replier")]).await;
    seed_current_legal_acceptance(&state.db, "replier").await;
    block(&state.db, "ala-id", AUTHOR).await;

    let spot = post_as(&state, AUTHOR, "Kto na kawę?", &[("is_anonymous", "true")])
        .await
        .unwrap();
    reply_as(&state, "replier", &spot.id, "Ja i @ala").await;

    let items = inbox(&state, "ala-id", true).await;
    assert_eq!(items.len(), 1, "the block on the hidden author is ignored");
    assert_eq!(items[0].actor_id, "replier");

    sqlx::query("DELETE FROM blocks")
        .execute(&state.db)
        .await
        .unwrap();
    block(&state.db, AUTHOR, "ala-id").await;
    assert_eq!(inbox(&state, "ala-id", true).await.len(), 1);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_block_against_a_named_author_still_hides_a_reply_mention() {
    let state = mention_state().await;
    seed_people(&state.db, &[("ala-id", "ala"), ("replier", "replier")]).await;
    seed_current_legal_acceptance(&state.db, "replier").await;
    block(&state.db, "ala-id", AUTHOR).await;

    let spot = post(&state, "Kto na kawę?").await;
    reply_as(&state, "replier", &spot.id, "Ja i @ala").await;

    assert!(inbox(&state, "ala-id", true).await.is_empty());
}
