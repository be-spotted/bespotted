use super::direct_messages::{
    badge, chat_state, conversations, relate, restrict, seed_spot, send, send_quoting, thread, with,
};
use super::*;

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_block_or_a_ban_takes_the_conversation_from_both_people() {
    let state = chat_state().await;
    let id = send(&state, "ala", "bob", "Cześć")
        .await
        .unwrap()
        .conversation
        .id;
    send(&state, "bob", "ala", "Hej").await.unwrap();

    relate(&state.db, "blocks", "bob", "ala").await;
    for user in ["ala", "bob"] {
        assert!(
            conversations(&state, user, false).await.is_empty(),
            "{user}"
        );
        assert_eq!(badge(&state, user).await, (0, 0), "{user}");
        assert!(
            matches!(thread(&state, user, &id).await, Err(ApiError::NotFound(_))),
            "{user}"
        );
    }
    assert!(send(&state, "ala", "bob", "Halo?").await.is_err());
    assert!(send(&state, "bob", "ala", "Halo?").await.is_err());

    sqlx::query("DELETE FROM blocks")
        .execute(&state.db)
        .await
        .unwrap();
    assert_eq!(thread(&state, "ala", &id).await.unwrap().len(), 2);

    restrict(&state, "bob", None).await;
    assert!(conversations(&state, "ala", false).await.is_empty());
    assert!(send(&state, "ala", "bob", "Halo?").await.is_err());
    assert!(matches!(
        send(&state, "bob", "ala", "Halo?").await,
        Err(ApiError::AccountRestricted(_))
    ));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_shadowbanned_sender_reaches_nobody() {
    let state = chat_state().await;
    let earlier = send(&state, "ala", "bob", "Zwykła wiadomość")
        .await
        .unwrap();
    send(&state, "bob", "ala", "Hej").await.unwrap();
    restrict(&state, "ala", Some("shadow")).await;

    send(&state, "ala", "bob", "Tanie kredyty").await.unwrap();
    let spam = send(&state, "ala", "cid", "Tanie kredyty").await.unwrap();
    assert_eq!(spam.conversation.state, "pending");

    // The writer sees everything they sent; nobody else sees any of it.
    assert_eq!(
        thread(&state, "ala", &earlier.conversation.id)
            .await
            .unwrap()
            .len(),
        3
    );
    assert_eq!(
        thread(&state, "bob", &earlier.conversation.id)
            .await
            .unwrap(),
        vec!["Hej"]
    );
    assert_eq!(badge(&state, "bob").await, (0, 0));
    assert_eq!(
        conversations(&state, "bob", false).await[0].last_message_body,
        "Hej"
    );
    assert!(conversations(&state, "cid", true).await.is_empty());
    assert_eq!(badge(&state, "cid").await, (0, 0));
    assert_eq!(with(&state, "cid", "ala").await.0, None);
    let Json(export) =
        export_current_user_data(State(state.clone()), Extension(UserId("cid".into())))
            .await
            .unwrap();
    assert_eq!(
        export["messages"]["conversations"]
            .as_array()
            .unwrap()
            .len(),
        0
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_message_quotes_only_a_signed_post_of_the_recipient() {
    let state = chat_state().await;
    seed_spot(&state.db, "bob-spot", "bob", false).await;
    seed_spot(&state.db, "bob-anonymous", "bob", true).await;
    seed_spot(&state.db, "cid-spot", "cid", false).await;

    // An anonymous post must not confirm its author, so it answers like a stranger's post.
    for spot in ["bob-anonymous", "cid-spot", "missing"] {
        let refused = send_quoting(&state, "ala", "bob", "To Ty?", Some(spot)).await;
        assert!(matches!(refused, Err(ApiError::NotFound(_))), "{spot}");
    }
    let (status, sent) = send_quoting(&state, "ala", "bob", "Byłam tam!", Some("bob-spot"))
        .await
        .unwrap();
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(sent.message.spot_id.as_deref(), Some("bob-spot"));
    assert_eq!(
        sent.message.spot_caption.as_deref(),
        Some("caption of bob-spot")
    );

    // The quote goes when the post goes; the message stays.
    sqlx::query("DELETE FROM spots WHERE id = 'bob-spot'")
        .execute(&state.db)
        .await
        .unwrap();
    assert_eq!(
        thread(&state, "bob", &sent.conversation.id).await.unwrap(),
        vec!["Byłam tam!"]
    );
}
