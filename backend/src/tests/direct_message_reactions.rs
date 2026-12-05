use super::direct_messages::{chat_state, relate, restrict, send};
use super::*;
use crate::routes::direct_message_reactions::*;
use crate::routes::direct_messages::*;

fn as_user(user: &str) -> Extension<UserId> {
    Extension(UserId(user.into()))
}

async fn react(
    state: &AppState,
    user: &str,
    message_id: &str,
    emoji: &str,
) -> Result<Vec<MessageReaction>, ApiError> {
    set_reaction(
        State(state.clone()),
        as_user(user),
        Path(message_id.into()),
        Json(ReactionInput {
            emoji: emoji.into(),
        }),
    )
    .await
    .map(|Json(body)| body.reactions)
}

async fn unreact(
    state: &AppState,
    user: &str,
    message_id: &str,
) -> Result<Vec<MessageReaction>, ApiError> {
    remove_reaction(State(state.clone()), as_user(user), Path(message_id.into()))
        .await
        .map(|Json(body)| body.reactions)
}

/// The reactions each message of the conversation shows to `user`.
async fn seen(
    state: &AppState,
    user: &str,
    conversation_id: &str,
) -> Result<Vec<Vec<(String, String)>>, ApiError> {
    list_messages(
        State(state.clone()),
        as_user(user),
        Path(conversation_id.into()),
        Query(MessageListQuery {
            limit: None,
            before: None,
            before_id: None,
        }),
    )
    .await
    .map(|Json(rows)| {
        rows.into_iter()
            .map(|row| {
                row.reactions
                    .into_iter()
                    .map(|reaction| (reaction.user_id, reaction.emoji))
                    .collect()
            })
            .collect()
    })
}

fn pairs(list: &[(&str, &str)]) -> Vec<(String, String)> {
    list.iter()
        .map(|(user, emoji)| ((*user).to_owned(), (*emoji).to_owned()))
        .collect()
}

async fn count(db: &PgPool, sql: &str) -> i64 {
    sqlx::query_scalar(sql).fetch_one(db).await.unwrap()
}

/// Ala writes, Bob answers, so the conversation is accepted.
async fn talking(state: &AppState) -> (String, String, String) {
    let first = send(state, "ala", "bob", "Cześć").await.unwrap();
    let answer = send(state, "bob", "ala", "Hej").await.unwrap();
    (first.conversation.id, first.message.id, answer.message.id)
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn each_participant_has_one_reaction_per_message_that_both_see() {
    let state = chat_state().await;
    let (conversation, first, answer) = talking(&state).await;

    react(&state, "bob", &first, "heart").await.unwrap();
    let both = react(&state, "ala", &first, "heart").await.unwrap();
    assert_eq!(both.len(), 2);
    for user in ["ala", "bob"] {
        assert_eq!(
            seen(&state, user, &conversation).await.unwrap(),
            vec![pairs(&[("bob", "heart"), ("ala", "heart")]), vec![]],
            "{user}"
        );
    }

    // Another emoji replaces the earlier one, removing takes it off.
    react(&state, "bob", &first, "fire").await.unwrap();
    assert_eq!(
        count(
            &state.db,
            "SELECT COUNT(*) FROM direct_message_reactions WHERE user_id = 'bob'"
        )
        .await,
        1
    );
    let left = unreact(&state, "bob", &first).await.unwrap();
    assert_eq!(
        left,
        vec![MessageReaction {
            user_id: "ala".into(),
            emoji: "heart".into(),
        }]
    );
    assert!(unreact(&state, "bob", &first).await.is_ok());
    react(&state, "ala", &answer, "laugh").await.unwrap();
    assert_eq!(
        seen(&state, "bob", &conversation).await.unwrap(),
        vec![pairs(&[("ala", "heart")]), pairs(&[("ala", "laugh")])]
    );

    assert!(matches!(
        react(&state, "ala", &first, "skull").await,
        Err(ApiError::BadRequest(_))
    ));
    for refused in [
        react(&state, "cid", &first, "heart").await,
        unreact(&state, "cid", &first).await,
        react(&state, "ala", "missing", "heart").await,
    ] {
        assert!(matches!(refused, Err(ApiError::NotFound(_))));
    }
    assert!(matches!(
        seen(&state, "cid", &conversation).await,
        Err(ApiError::NotFound(_))
    ));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_request_a_block_or_a_shadowban_keeps_reactions_out() {
    let state = chat_state().await;
    let request = send(&state, "ala", "cid", "Poznamy się?").await.unwrap();
    for user in ["ala", "cid"] {
        assert!(
            matches!(
                react(&state, user, &request.message.id, "wow").await,
                Err(ApiError::Conflict(_))
            ),
            "{user}"
        );
    }

    let (conversation, first, _) = talking(&state).await;
    relate(&state.db, "blocks", "bob", "ala").await;
    for user in ["ala", "bob"] {
        assert!(
            matches!(
                react(&state, user, &first, "heart").await,
                Err(ApiError::NotFound(_))
            ),
            "{user}"
        );
    }
    sqlx::query("DELETE FROM blocks")
        .execute(&state.db)
        .await
        .unwrap();
    react(&state, "bob", &first, "heart").await.unwrap();

    // A shadowbanned person's reaction reaches nobody else, like their messages.
    restrict(&state, "bob", Some("shadow")).await;
    react(&state, "bob", &first, "sad").await.unwrap();
    assert_eq!(
        seen(&state, "ala", &conversation).await.unwrap(),
        vec![Vec::<(String, String)>::new()]
    );
    assert_eq!(
        seen(&state, "bob", &conversation).await.unwrap()[0],
        pairs(&[("bob", "sad")])
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn reactions_go_with_the_message_and_the_account_and_are_exported() {
    let state = chat_state().await;
    let (_, first, answer) = talking(&state).await;
    react(&state, "bob", &first, "heart").await.unwrap();
    react(&state, "ala", &answer, "thumbs_up").await.unwrap();

    delete_message(State(state.clone()), as_user("ala"), Path(first.clone()))
        .await
        .unwrap();
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM direct_message_reactions").await,
        1
    );

    let Json(export) = export_current_user_data(State(state.clone()), as_user("ala"))
        .await
        .unwrap();
    let reactions = export["messages"]["reactions"].as_array().unwrap();
    assert_eq!(reactions.len(), 1);
    assert_eq!(reactions[0]["message_id"], answer.as_str());
    assert_eq!(reactions[0]["emoji"], "thumbs_up");

    let _ = delete_current_user_data(State(state.clone()), as_user("ala"))
        .await
        .unwrap();
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM direct_message_reactions").await,
        0
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn reacting_is_rate_limited_like_sending() {
    let state = chat_state().await;
    let (_, first, _) = talking(&state).await;
    for turn in 0..60 {
        let emoji = if turn % 2 == 0 { "heart" } else { "fire" };
        react(&state, "bob", &first, emoji).await.unwrap();
    }
    assert!(matches!(
        unreact(&state, "bob", &first).await,
        Err(ApiError::TooManyRequests(_))
    ));
    // The limit has its own count: Bob can still write.
    send(&state, "bob", "ala", "Dalej mogę pisać")
        .await
        .unwrap();
}
