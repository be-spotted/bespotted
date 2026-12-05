use super::direct_messages::{chat_state, send, thread};
use super::*;
use crate::routes::direct_conversations::get_conversation_with;
use crate::routes::direct_messages::*;

fn as_user(user: &str) -> Extension<UserId> {
    Extension(UserId(user.into()))
}

async fn report(
    state: &AppState,
    reporter: &str,
    message_id: &str,
) -> Result<StatusCode, ApiError> {
    create_report(
        State(state.clone()),
        as_user(reporter),
        Json(NewReport {
            target_type: "message".into(),
            target_id: message_id.into(),
            reason: "Treść obraźliwa lub nękanie".into(),
            details: Some("Pisze to od tygodnia".into()),
            illegal: None,
            good_faith: None,
        }),
    )
    .await
    .map(|(status, _)| status)
}

async fn count(db: &PgPool, sql: &str) -> i64 {
    sqlx::query_scalar(sql).fetch_one(db).await.unwrap()
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn the_sender_takes_a_message_back_and_an_empty_conversation_shows_nowhere() {
    let state = chat_state().await;
    let first = send(&state, "ala", "bob", "Cześć").await.unwrap();
    let id = first.conversation.id.clone();
    let answer = send(&state, "bob", "ala", "Hej").await.unwrap();

    let by_other = delete_message(
        State(state.clone()),
        as_user("bob"),
        Path(first.message.id.clone()),
    )
    .await;
    assert!(matches!(by_other, Err(ApiError::NotFound(_))));
    let removed =
        delete_message(State(state.clone()), as_user("ala"), Path(first.message.id)).await;
    assert_eq!(removed.unwrap(), StatusCode::NO_CONTENT);
    assert_eq!(thread(&state, "bob", &id).await.unwrap(), vec!["Hej"]);

    delete_message(
        State(state.clone()),
        as_user("bob"),
        Path(answer.message.id),
    )
    .await
    .unwrap();
    assert!(matches!(
        thread(&state, "ala", &id).await,
        Err(ApiError::NotFound(_))
    ));
    let Json(export) = export_current_user_data(State(state.clone()), as_user("bob"))
        .await
        .unwrap();
    assert_eq!(
        export["messages"]["conversations"]
            .as_array()
            .unwrap()
            .len(),
        0
    );
    // The two already talked, so the next message is no new request, whatever
    // the setting says about new conversations.
    sqlx::query("UPDATE user_profiles SET message_policy = 'nobody' WHERE user_id = 'bob'")
        .execute(&state.db)
        .await
        .unwrap();
    let Json(state_with) =
        get_conversation_with(State(state.clone()), as_user("ala"), Path("bob".into()))
            .await
            .unwrap();
    assert_eq!(state_with["canMessage"], true);
    let next = send(&state, "ala", "bob", "Od nowa").await.unwrap();
    assert_eq!(next.conversation.id, id);
    assert_eq!(next.conversation.state, "accepted");
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_reported_message_is_a_report_about_its_sender_with_a_copy_of_it() {
    let state = chat_state().await;
    let rude = send(&state, "ala", "bob", "Bardzo niemiła wiadomość")
        .await
        .unwrap();

    let own = report(&state, "ala", &rude.message.id).await;
    assert!(matches!(own, Err(ApiError::NotFound(_))));
    let outsider = report(&state, "cid", &rude.message.id).await;
    assert!(matches!(outsider, Err(ApiError::NotFound(_))));
    assert_eq!(
        report(&state, "bob", &rude.message.id).await.unwrap(),
        StatusCode::CREATED
    );

    let stored: (String, String, String, Option<String>) =
        sqlx::query_as("SELECT reporter_user_id, target_type, target_id, evidence FROM reports")
            .fetch_one(&state.db)
            .await
            .unwrap();
    assert_eq!(
        stored,
        (
            "bob".into(),
            "user".into(),
            "ala".into(),
            Some("Bardzo niemiła wiadomość".into())
        )
    );

    // A second reported message joins the open report; neither copy is lost,
    // and reporting the same message again adds nothing.
    let worse = send(&state, "bob", "ala", "Przestań").await.unwrap();
    assert_eq!(worse.conversation.state, "accepted");
    let second = send(&state, "ala", "bob", "Jeszcze gorsza wiadomość")
        .await
        .unwrap();
    for _ in 0..2 {
        assert_eq!(
            report(&state, "bob", &second.message.id).await.unwrap(),
            StatusCode::OK
        );
    }
    let evidence: String = sqlx::query_scalar("SELECT evidence FROM reports")
        .fetch_one(&state.db)
        .await
        .unwrap();
    assert_eq!(
        evidence,
        "Bardzo niemiła wiadomość\n---\nJeszcze gorsza wiadomość"
    );
    // A different message is kept even when an earlier copy contains its text.
    let short = send(&state, "ala", "bob", "niemiła").await.unwrap();
    report(&state, "bob", &short.message.id).await.unwrap();
    let copies: i32 = sqlx::query_scalar(
        "SELECT cardinality(string_to_array(evidence, E'\n---\n')) FROM reports",
    )
    .fetch_one(&state.db)
    .await
    .unwrap();
    assert_eq!(copies, 3);

    // The operator reads the copy in the normal report queue, even after the
    // sender took the message back.
    delete_message(State(state.clone()), as_user("ala"), Path(rude.message.id))
        .await
        .unwrap();
    let response = list_admin_reports(
        State(state.clone()),
        as_user("admin"),
        Query(AdminReportQuery {
            status: None,
            limit: Some(10),
            cursor_priority: None,
            cursor_after: None,
            cursor_id: None,
        }),
    )
    .await
    .unwrap();
    let bytes = axum::body::to_bytes(response.into_body(), 256 * 1024)
        .await
        .unwrap();
    let queue: Value = serde_json::from_slice(&bytes).unwrap();
    assert_eq!(queue.as_array().unwrap().len(), 1);
    let content = queue[0]["targetContent"].as_str().unwrap_or_default();
    assert!(content.contains("Name ala"), "{content}");
    assert!(
        content.contains("Zgłoszona wiadomość prywatna: Bardzo niemiła wiadomość"),
        "{content}"
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn the_export_holds_what_the_person_wrote_and_deletion_removes_the_conversations() {
    let state = chat_state().await;
    let rude = send(&state, "ala", "bob", "Od Ali").await.unwrap();
    send(&state, "bob", "ala", "Od Boba").await.unwrap();
    send(&state, "cid", "bob", "Od Cida").await.unwrap();
    report(&state, "bob", &rude.message.id).await.unwrap();

    let Json(export) = export_current_user_data(State(state.clone()), as_user("ala"))
        .await
        .unwrap();
    let messages = &export["messages"];
    assert_eq!(messages["conversations"].as_array().unwrap().len(), 1);
    assert_eq!(messages["conversations"][0]["other_user_id"], "bob");
    let sent: Vec<&str> = messages["sentMessages"]
        .as_array()
        .unwrap()
        .iter()
        .map(|message| message["body"].as_str().unwrap())
        .collect();
    assert_eq!(sent, vec!["Od Ali"]);

    let _ = delete_current_user_data(State(state.clone()), as_user("ala"))
        .await
        .unwrap();
    let left = count(
        &state.db,
        "SELECT COUNT(*) FROM direct_messages WHERE sender_id = 'ala'
            OR conversation_id IN (SELECT id FROM direct_conversations
                                   WHERE 'ala' IN (requester_id, recipient_id))",
    )
    .await;
    assert_eq!(left, 0);
    // Bob's other conversation is untouched, and the open report keeps no copy.
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM direct_messages").await,
        1
    );
    assert_eq!(
        count(
            &state.db,
            "SELECT COUNT(*) FROM reports WHERE evidence IS NOT NULL"
        )
        .await,
        0
    );
}
