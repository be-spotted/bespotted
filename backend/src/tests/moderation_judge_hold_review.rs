use super::moderation_judge_holds::*;
use super::scheduled_spot_publisher::restrict;
use super::*;
use crate::routes::scheduled_spot_publisher::publish_due_scheduled_spots;
use crate::routes::scheduled_spots::cancel_scheduled_spot;
use crate::tests::moderation_judge::configure_judge;

const SECOND: &str = "Drugi anonimowy wpis o kimś z roku, który ciągle się spóźnia";

async fn review(state: &AppState, case_id: &str, status: &str) -> Result<Response, ApiError> {
    review_moderation_case(
        State(state.clone()),
        Extension(UserId("operator".into())),
        Path(case_id.to_owned()),
        Json(ReviewModerationCaseInput {
            status: status.into(),
            note: Some("Sprawdzone ręcznie".into()),
        }),
    )
    .await
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn an_overdue_post_reaches_the_operator_who_publishes_or_discards_it() {
    let (state, _bielik) = judge_away_state().await;
    send(&state, HELD, true).await.unwrap_err();
    send(&state, SECOND, true).await.unwrap_err();
    let held = held_ids(&state.db).await;

    assert_eq!(
        escalate_overdue_holds(&state, HELD_ALERT_AFTER_SECONDS)
            .await
            .unwrap(),
        0,
        "a fresh post does not alert"
    );
    sqlx::query(
        "UPDATE scheduled_spots SET held_since = held_since - INTERVAL '3 hours',
                                    publish_at = publish_at - INTERVAL '3 hours'",
    )
    .execute(&state.db)
    .await
    .unwrap();
    assert_eq!(
        escalate_overdue_holds(&state, HELD_ALERT_AFTER_SECONDS)
            .await
            .unwrap(),
        2
    );
    assert_eq!(
        count(
            &state.db,
            "SELECT COUNT(*) FROM notifications WHERE user_id = 'operator' AND kind = 'operator_held'"
        )
        .await,
        1,
        "one alert for the batch"
    );
    let cases: Vec<(String, String)> = sqlx::query_as(
        "SELECT c.id, s.id FROM moderation_cases c JOIN scheduled_spots s
           ON s.review_case_id = c.id
         WHERE c.source = 'held_for_review' AND c.status = 'pending'
         ORDER BY s.held_since, s.id",
    )
    .fetch_all(&state.db)
    .await
    .unwrap();
    assert_eq!(cases.len(), 2);
    assert_eq!(cases[0].1, held[0].0);

    let inbox = list_moderation_cases(
        State(state.clone()),
        Extension(UserId("operator".into())),
        Query(ModerationCaseQuery {
            status: None,
            limit: None,
        }),
    )
    .await
    .unwrap();
    let inbox: Value = serde_json::from_slice(
        &axum::body::to_bytes(inbox.into_body(), usize::MAX)
            .await
            .unwrap(),
    )
    .unwrap();
    assert!(
        inbox
            .as_array()
            .unwrap()
            .iter()
            .all(|case| case["targetHeld"] == true && case["targetExists"] == false)
    );

    let (approve, discard) = (&cases[0].0, &cases[1].0);
    review(&state, approve, "reviewing").await.unwrap();
    review(&state, approve, "approved").await.unwrap();
    review(&state, discard, "reviewing").await.unwrap();
    review(&state, discard, "confirmed").await.unwrap();
    assert_eq!(
        publish_due_scheduled_spots(&state).await.unwrap().published,
        1
    );
    let published: Vec<String> = sqlx::query_scalar("SELECT id FROM spots")
        .fetch_all(&state.db)
        .await
        .unwrap();
    assert_eq!(published, vec![held[0].0.clone()]);
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM scheduled_spots").await,
        0
    );
    assert_eq!(
        count(
            &state.db,
            "SELECT COUNT(*) FROM notifications WHERE user_id = 'author'
               AND kind = 'moderation_approved'"
        )
        .await,
        0,
        "the author is not told to send a post that went live"
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_cleared_post_answers_the_operator_case_it_waited_in() {
    let (mut state, _bielik) = judge_away_state().await;
    send(&state, HELD, true).await.unwrap_err();
    escalate_overdue_holds(&state, 0).await.unwrap();
    let _judge = judge_returns(&mut state, "none").await;
    run_held_spot_round(&state, HELD_ALERT_AFTER_SECONDS)
        .await
        .unwrap();
    let case: (String, Option<String>) =
        sqlx::query_as("SELECT status, reviewer_user_id FROM moderation_cases")
            .fetch_one(&state.db)
            .await
            .unwrap();
    assert_eq!(case, ("approved".into(), Some("system".into())));
    assert_eq!(
        publish_due_scheduled_spots(&state).await.unwrap().published,
        1
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn deleted_expired_or_restricted_posts_never_go_live() {
    let (mut state, _bielik) = judge_away_state().await;
    send(&state, HELD, true).await.unwrap_err();
    let held_id = held_ids(&state.db).await[0].0.clone();
    cancel_scheduled_spot(
        State(state.clone()),
        Extension(UserId("author".into())),
        Path(held_id),
    )
    .await
    .unwrap();

    send(&state, SECOND, true).await.unwrap_err();
    sqlx::query(
        "UPDATE scheduled_spots SET held_since = NOW() - INTERVAL '3 days',
                                    publish_at = NOW() - INTERVAL '3 days', ttl_hours = 24",
    )
    .execute(&state.db)
    .await
    .unwrap();

    let _judge = judge_returns(&mut state, "none").await;
    run_held_spot_round(&state, HELD_ALERT_AFTER_SECONDS)
        .await
        .unwrap();
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM scheduled_spots").await,
        0
    );
    assert_eq!(
        publish_due_scheduled_spots(&state).await.unwrap().published,
        0
    );
    assert_eq!(count(&state.db, "SELECT COUNT(*) FROM spots").await, 0);

    state.moderation_judge = None;
    configure_judge(&mut state, &closed_port_url().await, 1_000);
    send(&state, HELD, true).await.unwrap_err();
    restrict(&state, "author").await;
    let _judge = judge_returns(&mut state, "none").await;
    run_held_spot_round(&state, HELD_ALERT_AFTER_SECONDS)
        .await
        .unwrap();
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM scheduled_spots").await,
        0
    );
    assert_eq!(count(&state.db, "SELECT COUNT(*) FROM spots").await, 0);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_changed_text_of_an_anonymous_post_waits_for_the_judge() {
    let (state, _bielik) = judge_away_state().await;
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, author_id,
             author_name, created_at, expires_at, visibility, is_anonymous)
         VALUES ('anon', 51.1, 17.0, $1, '', FALSE, 'author', 'author',
                 NOW(), NOW() + INTERVAL '1 day', 'public', TRUE)",
    )
    .bind(HELD)
    .execute(&state.db)
    .await
    .unwrap();
    let edit = |caption: &str| SpotUpdate {
        caption: caption.into(),
        topics: String::new(),
        is_meetup: false,
        meetup_at: None,
        meetup_starts_at: None,
        ttl_hours: Some(48),
        visibility: "public".into(),
    };
    let changed = update_spot(
        State(state.clone()),
        Extension(UserId("author".into())),
        Path("anon".into()),
        Json(edit(
            "Zupełnie nowy opis, którego sędzia jeszcze nie widział",
        )),
    )
    .await;
    assert!(matches!(changed, Err(ApiError::ModerationUnavailable)));
    let Json(kept) = update_spot(
        State(state.clone()),
        Extension(UserId("author".into())),
        Path("anon".into()),
        Json(edit(HELD)),
    )
    .await
    .expect("an unchanged text needs no judge");
    assert_eq!(kept.caption, HELD);
}
