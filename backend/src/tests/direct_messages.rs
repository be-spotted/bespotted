use super::*;
use crate::routes::direct_conversations::*;
use crate::routes::direct_message_send::*;
use crate::routes::direct_messages::*;

pub(super) async fn chat_state() -> AppState {
    let db = setup_test_db().await;
    for user in ["ala", "bob", "cid"] {
        register_authenticated_account(&db, user).await.unwrap();
        seed_user_profile(&db, user, &format!("Name {user}")).await;
        seed_current_legal_acceptance(&db, user).await;
    }
    let mut state = test_state(db);
    state.runtime_features.direct_messages_enabled = true;
    state.account_restrictions_solo_operator = true;
    state
}

pub(super) fn as_user(user: &str) -> Extension<UserId> {
    Extension(UserId(user.into()))
}

pub(super) async fn send_quoting(
    state: &AppState,
    from: &str,
    to: &str,
    body: &str,
    spot_id: Option<&str>,
) -> Result<(StatusCode, SentMessage), ApiError> {
    send_message(
        State(state.clone()),
        as_user(from),
        Json(NewDirectMessage {
            recipient_id: to.into(),
            body: body.into(),
            spot_id: spot_id.map(str::to_owned),
        }),
    )
    .await
    .map(|(status, Json(sent))| (status, sent))
}

pub(super) async fn send(
    state: &AppState,
    from: &str,
    to: &str,
    body: &str,
) -> Result<SentMessage, ApiError> {
    send_quoting(state, from, to, body, None)
        .await
        .map(|(_, sent)| sent)
}

pub(super) async fn conversations(
    state: &AppState,
    user: &str,
    requests: bool,
) -> Vec<ConversationSummary> {
    list_conversations(
        State(state.clone()),
        as_user(user),
        Query(ConversationListQuery {
            requests: Some(requests),
            limit: None,
            before: None,
            before_id: None,
        }),
    )
    .await
    .unwrap()
    .0
}

pub(super) async fn thread(
    state: &AppState,
    user: &str,
    conversation_id: &str,
) -> Result<Vec<String>, ApiError> {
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
    .map(|Json(rows)| rows.into_iter().map(|row| row.body).collect())
}

pub(super) async fn badge(state: &AppState, user: &str) -> (i64, i64) {
    let Json(counts) = count_unread_conversations(State(state.clone()), as_user(user))
        .await
        .unwrap();
    (
        counts["unread"].as_i64().unwrap(),
        counts["requests"].as_i64().unwrap(),
    )
}

pub(super) async fn with(state: &AppState, user: &str, other: &str) -> (Option<String>, bool) {
    let Json(value) =
        get_conversation_with(State(state.clone()), as_user(user), Path(other.into()))
            .await
            .unwrap();
    (
        value["conversation"]["state"].as_str().map(str::to_owned),
        value["canMessage"].as_bool().unwrap(),
    )
}

async fn set_policy(state: &AppState, user: &str, policy: &str) -> Result<(), ApiError> {
    update_message_settings(
        State(state.clone()),
        as_user(user),
        Json(MessageSettings {
            message_policy: policy.into(),
        }),
    )
    .await
    .map(|_| ())
}

pub(super) async fn relate(db: &PgPool, table: &str, first: &str, second: &str) {
    sqlx::query(&format!("INSERT INTO {table} VALUES ($1, $2, NOW())"))
        .bind(first)
        .bind(second)
        .execute(db)
        .await
        .unwrap();
}

pub(super) async fn seed_spot(db: &PgPool, id: &str, author: &str, anonymous: bool) {
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, is_anonymous,
             author_id, author_name, created_at)
         VALUES ($1, 51.1, 17.03, $2, '', FALSE, $3, $4, 'Author', NOW())",
    )
    .bind(id)
    .bind(format!("caption of {id}"))
    .bind(anonymous)
    .bind(author)
    .execute(db)
    .await
    .unwrap();
}

pub(super) async fn restrict(state: &AppState, target: &str, kind: Option<&str>) {
    let spot_id = format!("{target}-evidence-spot");
    seed_spot(&state.db, &spot_id, target, false).await;
    ban_content_author(
        State(state.clone()),
        as_user("admin"),
        Json(DirectBanInput {
            target_type: "spot".into(),
            target_id: spot_id,
            reason: "spam".into(),
            note: "same link in every message".into(),
            kind: kind.map(str::to_owned),
            rule: kind.is_none().then(|| "threats_harassment".into()),
            legal_basis: None,
        }),
    )
    .await
    .unwrap();
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn messages_stay_off_until_the_operator_turns_them_on() {
    let mut state = chat_state().await;
    state.runtime_features = RuntimeFeatureConfig::default();

    let sent = send(&state, "ala", "bob", "Cześć").await;
    assert!(matches!(sent, Err(ApiError::FeatureDisabled(_))));
    let counts = count_unread_conversations(State(state.clone()), as_user("bob")).await;
    assert!(matches!(counts, Err(ApiError::FeatureDisabled(_))));
    let stored: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM direct_conversations")
        .fetch_one(&state.db)
        .await
        .unwrap();
    assert_eq!(stored, 0);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_first_message_is_a_request_until_the_other_person_answers() {
    let state = chat_state().await;

    let first = send(&state, "ala", "bob", "  Cześć, widziałam Twój wpis  ")
        .await
        .unwrap();
    assert_eq!(first.message.body, "Cześć, widziałam Twój wpis");
    assert_eq!(first.conversation.state, "pending");
    assert_eq!(first.conversation.other_user_id, "bob");
    assert_eq!(first.conversation.other_display_name, "Name bob");
    let id = first.conversation.id.clone();

    // One message, then the writer waits.
    let second = send(&state, "ala", "bob", "Halo?").await;
    assert!(matches!(second, Err(ApiError::Conflict(_))));
    assert!(conversations(&state, "bob", false).await.is_empty());
    let requests = conversations(&state, "bob", true).await;
    assert_eq!(requests.len(), 1);
    assert_eq!(requests[0].state, "request");
    assert_eq!(requests[0].unread_count, 1);
    assert_eq!(badge(&state, "bob").await, (0, 1));
    assert_eq!(badge(&state, "ala").await, (0, 0));
    assert_eq!(
        conversations(&state, "ala", false).await[0].state,
        "pending"
    );
    assert_eq!(
        with(&state, "ala", "bob").await,
        (Some("pending".into()), false)
    );
    assert_eq!(
        with(&state, "bob", "ala").await,
        (Some("request".into()), true)
    );

    // Answering accepts.
    let answer = send(&state, "bob", "ala", "Hej!").await.unwrap();
    assert_eq!(answer.conversation.id, id);
    assert_eq!(answer.conversation.state, "accepted");
    assert!(conversations(&state, "bob", true).await.is_empty());
    assert_eq!(badge(&state, "bob").await, (0, 0));
    assert_eq!(badge(&state, "ala").await, (1, 0));
    send(&state, "ala", "bob", "Kawa jutro?").await.unwrap();
    assert_eq!(
        thread(&state, "bob", &id).await.unwrap(),
        vec!["Cześć, widziałam Twój wpis", "Hej!", "Kawa jutro?"]
    );
    assert_eq!(badge(&state, "bob").await, (1, 0));

    let read = mark_conversation_read(State(state.clone()), as_user("bob"), Path(id.clone())).await;
    assert_eq!(read.unwrap(), StatusCode::NO_CONTENT);
    assert_eq!(badge(&state, "bob").await, (0, 0));
    let outsider = thread(&state, "cid", &id).await;
    assert!(matches!(outsider, Err(ApiError::NotFound(_))));
    let outsider =
        mark_conversation_read(State(state.clone()), as_user("cid"), Path(id.clone())).await;
    assert!(matches!(outsider, Err(ApiError::NotFound(_))));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_request_can_be_accepted_without_answering_and_a_follower_skips_it() {
    let state = chat_state().await;
    let request = send(&state, "ala", "bob", "Cześć").await.unwrap();
    let id = request.conversation.id;

    let by_writer =
        accept_conversation(State(state.clone()), as_user("ala"), Path(id.clone())).await;
    assert!(matches!(by_writer, Err(ApiError::NotFound(_))));
    let Json(accepted) =
        accept_conversation(State(state.clone()), as_user("bob"), Path(id.clone()))
            .await
            .unwrap();
    assert_eq!(accepted.state, "accepted");
    send(&state, "ala", "bob", "Dzięki!").await.unwrap();

    // Cid follows Ala, so Ala's first message to Cid is no request.
    relate(&state.db, "follows", "cid", "ala").await;
    let direct = send(&state, "ala", "cid", "Hej Cid").await.unwrap();
    assert_eq!(direct.conversation.state, "accepted");
    assert_eq!(badge(&state, "cid").await, (1, 0));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn declining_is_quiet_and_lasts() {
    let state = chat_state().await;
    let request = send(&state, "ala", "bob", "Cześć").await.unwrap();
    let id = request.conversation.id.clone();

    let by_writer =
        decline_conversation(State(state.clone()), as_user("ala"), Path(id.clone())).await;
    assert!(matches!(by_writer, Err(ApiError::NotFound(_))));
    let declined =
        decline_conversation(State(state.clone()), as_user("bob"), Path(id.clone())).await;
    assert_eq!(declined.unwrap(), StatusCode::NO_CONTENT);

    assert!(conversations(&state, "bob", true).await.is_empty());
    assert!(conversations(&state, "bob", false).await.is_empty());
    assert_eq!(badge(&state, "bob").await, (0, 0));
    assert!(matches!(
        thread(&state, "bob", &id).await,
        Err(ApiError::NotFound(_))
    ));
    // The writer learns nothing and cannot add a second message.
    assert_eq!(
        conversations(&state, "ala", false).await[0].state,
        "pending"
    );
    assert!(matches!(
        send(&state, "ala", "bob", "Halo?").await,
        Err(ApiError::Conflict(_))
    ));

    // The person who declined may still write first.
    let reopened = send(&state, "bob", "ala", "Jednak napiszę").await.unwrap();
    assert_eq!(reopened.conversation.state, "accepted");
    send(&state, "ala", "bob", "Super").await.unwrap();
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn taking_a_request_back_looks_the_same_whether_or_not_it_was_declined() {
    let state = chat_state().await;
    let to_bob = send(&state, "ala", "bob", "Cześć Bob").await.unwrap();
    let to_cid = send(&state, "ala", "cid", "Cześć Cid").await.unwrap();
    decline_conversation(
        State(state.clone()),
        as_user("bob"),
        Path(to_bob.conversation.id.clone()),
    )
    .await
    .unwrap();

    for (other, first) in [("bob", to_bob), ("cid", to_cid)] {
        let removed =
            delete_message(State(state.clone()), as_user("ala"), Path(first.message.id)).await;
        assert_eq!(removed.unwrap(), StatusCode::NO_CONTENT, "{other}");
        assert_eq!(with(&state, "ala", other).await, (None, true), "{other}");
        let again = send(&state, "ala", other, "Jeszcze raz").await.unwrap();
        assert_eq!(again.conversation.id, first.conversation.id, "{other}");
        assert_eq!(again.conversation.state, "pending", "{other}");
        let third = send(&state, "ala", other, "I jeszcze").await;
        assert!(matches!(third, Err(ApiError::Conflict(_))), "{other}");
    }
    // Only the person who did not decline hears from the writer again.
    assert_eq!(badge(&state, "bob").await, (0, 0));
    assert_eq!(badge(&state, "cid").await, (0, 1));

    // Writing again is a new request, so it obeys the setting like a first one.
    for other in ["bob", "cid"] {
        set_policy(&state, other, "nobody").await.unwrap();
        let newest: String = sqlx::query_scalar(
            "SELECT m.id FROM direct_messages m
             JOIN direct_conversations c ON c.id = m.conversation_id
             WHERE c.recipient_id = $1",
        )
        .bind(other)
        .fetch_one(&state.db)
        .await
        .unwrap();
        delete_message(State(state.clone()), as_user("ala"), Path(newest))
            .await
            .unwrap();
        assert_eq!(with(&state, "ala", other).await, (None, false), "{other}");
        let refused = send(&state, "ala", other, "I znowu").await;
        assert!(matches!(refused, Err(ApiError::Forbidden(_))), "{other}");
    }
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn the_message_setting_gates_first_messages_only() {
    let state = chat_state().await;
    send(&state, "ala", "bob", "Cześć").await.unwrap();
    send(&state, "bob", "ala", "Hej").await.unwrap();

    assert!(matches!(
        set_policy(&state, "bob", "friends").await,
        Err(ApiError::BadRequest(_))
    ));
    set_policy(&state, "bob", "nobody").await.unwrap();
    let Json(settings) = get_message_settings(State(state.clone()), as_user("bob"))
        .await
        .unwrap();
    assert_eq!(settings.message_policy, "nobody");
    assert!(matches!(
        send(&state, "cid", "bob", "Hej").await,
        Err(ApiError::Forbidden(_))
    ));
    assert_eq!(with(&state, "cid", "bob").await, (None, false));
    // A conversation that already runs goes on.
    send(&state, "ala", "bob", "Dalej piszemy").await.unwrap();

    set_policy(&state, "bob", "following").await.unwrap();
    assert!(matches!(
        send(&state, "cid", "bob", "Hej").await,
        Err(ApiError::Forbidden(_))
    ));
    relate(&state.db, "follows", "bob", "cid").await;
    assert_eq!(with(&state, "cid", "bob").await, (None, true));
    let allowed = send(&state, "cid", "bob", "Hej").await.unwrap();
    assert_eq!(allowed.conversation.state, "accepted");
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_message_needs_a_real_body_and_another_person_and_is_stored_once() {
    let state = chat_state().await;
    for body in ["   ", &"a".repeat(1001), "zero\u{0}bajt"] {
        let invalid = send(&state, "ala", "bob", body).await;
        assert!(matches!(invalid, Err(ApiError::BadRequest(_))));
    }
    assert!(matches!(
        send(&state, "ala", "ala", "Do siebie").await,
        Err(ApiError::BadRequest(_))
    ));
    assert!(matches!(
        send(&state, "ala", "ghost", "Halo").await,
        Err(ApiError::NotFound(_))
    ));

    let (first_status, first) = send_quoting(&state, "ala", "bob", "Dwa\nwiersze", None)
        .await
        .unwrap();
    let (repeat_status, repeat) = send_quoting(&state, "ala", "bob", "Dwa\nwiersze", None)
        .await
        .unwrap();
    assert_eq!(
        (first_status, repeat_status),
        (StatusCode::CREATED, StatusCode::OK)
    );
    assert_eq!(first.message.id, repeat.message.id);
    assert_eq!(
        thread(&state, "ala", &first.conversation.id)
            .await
            .unwrap()
            .len(),
        1
    );
}
