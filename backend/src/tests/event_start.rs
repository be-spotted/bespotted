use super::duplicate_submit::{multipart, png, spot_fields, spot_state, submit_spot};
use super::scheduled_spots::make_due;
use super::*;
use crate::routes::event_start::*;
use crate::routes::scheduled_spot_publisher::publish_due_scheduled_spots;
use crate::routes::scheduled_spots::schedule_spot;

fn hours_from_now(hours: i64) -> DateTime<Utc> {
    // Whole seconds, as an RFC 3339 round trip through Postgres keeps them.
    let time = Utc::now() + ChronoDuration::hours(hours);
    DateTime::from_timestamp(time.timestamp(), 0).unwrap()
}

fn event_fields<'a>(starts_at: &'a str, meetup_at: Option<&'a str>) -> Vec<(&'a str, &'a str)> {
    let mut fields = spot_fields("Planszówki w bibliotece", "52.2297");
    fields.push(("is_meetup", "true"));
    fields.push(("ttl_hours", "12"));
    if !starts_at.is_empty() {
        fields.push(("meetup_starts_at", starts_at));
    }
    if let Some(text) = meetup_at {
        fields.push(("meetup_at", text));
    }
    fields
}

fn edit(starts_at: Option<Option<String>>, ttl_hours: Option<i64>) -> SpotUpdate {
    SpotUpdate {
        caption: "Planszówki, nowa sala".into(),
        topics: String::new(),
        is_meetup: true,
        meetup_at: None,
        meetup_starts_at: starts_at,
        ttl_hours,
        visibility: "public".into(),
    }
}

async fn update(state: &AppState, id: &str, request: SpotUpdate) -> Result<Spot, ApiError> {
    update_spot(
        State(state.clone()),
        Extension(UserId("author".into())),
        Path(id.to_owned()),
        Json(request),
    )
    .await
    .map(|Json(spot)| spot)
}

#[test]
fn an_event_starts_after_publishing_and_within_31_days() {
    let now = Utc::now();
    assert!(validate_event_start(now + ChronoDuration::minutes(5), now).is_ok());
    assert!(validate_event_start(now + ChronoDuration::days(MAX_EVENT_AHEAD_DAYS), now).is_ok());
    for bad in [
        now,
        now - ChronoDuration::hours(1),
        now + ChronoDuration::days(MAX_EVENT_AHEAD_DAYS) + ChronoDuration::minutes(1),
    ] {
        assert!(matches!(
            validate_event_start(bad, now),
            Err(ApiError::BadRequest(_))
        ));
    }
    assert!(matches!(
        parse_event_start(Some("sobota 19:00")),
        Err(ApiError::BadRequest(_))
    ));
    assert_eq!(parse_event_start(Some("  ")).unwrap(), None);
    assert_eq!(
        parse_event_start(Some("2026-12-04T18:00:00+01:00")).unwrap(),
        Some("2026-12-04T17:00:00Z".parse().unwrap())
    );
}

#[test]
fn an_event_expires_six_hours_after_it_starts_but_never_past_31_days() {
    let now = Utc::now();
    let start = now + ChronoDuration::days(2);
    assert_eq!(
        event_expires_at(start, now),
        start + ChronoDuration::hours(6)
    );
    let last = now + ChronoDuration::days(MAX_EVENT_AHEAD_DAYS);
    assert_eq!(
        event_expires_at(last, now),
        now + ChronoDuration::days(MAX_SPOT_TTL_DAYS)
    );
    assert_eq!(event_ttl_hours(now + ChronoDuration::hours(2), now), 8);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn create_stores_the_start_returns_it_and_sets_the_lifetime() {
    let state = spot_state(&["author"]).await;
    let start = hours_from_now(30);
    let raw = start.to_rfc3339();
    let (status, Json(created)) =
        submit_spot(&state, "author", &event_fields(&raw, None), Some(&png(1)))
            .await
            .unwrap();
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(created.meetup_starts_at, Some(start));
    assert_eq!(created.meetup_at, None);
    assert_eq!(created.expires_at, start + ChronoDuration::hours(6));

    let json = serde_json::to_value(&created).unwrap();
    assert_eq!(json["meetupStartsAt"], serde_json::json!(start));

    let Json(read) = get_spot(
        State(state.clone()),
        Extension(UserId("reader".into())),
        Path(created.id.clone()),
    )
    .await
    .unwrap();
    assert_eq!(read.meetup_starts_at, Some(start));
    assert_eq!(read.expires_at, start + ChronoDuration::hours(6));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn create_refuses_a_past_far_or_unreadable_start() {
    let state = spot_state(&["author"]).await;
    let past = hours_from_now(-1).to_rfc3339();
    let far = hours_from_now(32 * 24).to_rfc3339();
    for raw in [past.as_str(), far.as_str(), "jutro o 18"] {
        let result = submit_spot(&state, "author", &event_fields(raw, None), Some(&png(2))).await;
        assert!(
            matches!(result, Err(ApiError::BadRequest(_))),
            "{raw} must be refused"
        );
    }
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn an_older_app_sending_only_text_works_as_before() {
    let state = spot_state(&["author"]).await;
    let before = Utc::now();
    let (_, Json(created)) = submit_spot(
        &state,
        "author",
        &event_fields("", Some("Sobota - około 19:00")),
        Some(&png(3)),
    )
    .await
    .unwrap();
    assert_eq!(created.meetup_at.as_deref(), Some("Sobota - około 19:00"));
    assert_eq!(created.meetup_starts_at, None);
    let lifetime = created.expires_at - before;
    assert!(lifetime >= ChronoDuration::hours(12));
    assert!(lifetime < ChronoDuration::hours(12) + ChronoDuration::minutes(1));
    let json = serde_json::to_value(&created).unwrap();
    assert!(json["meetupStartsAt"].is_null());

    let mut fields = spot_fields("Zwykły wpis", "52.2297");
    let start = hours_from_now(5).to_rfc3339();
    fields.push(("meetup_starts_at", start.as_str()));
    let (_, Json(plain)) = submit_spot(&state, "author", &fields, None).await.unwrap();
    assert!(!plain.is_meetup);
    assert_eq!(plain.meetup_starts_at, None);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_planned_event_starts_after_its_publish_time_and_expires_from_its_start() {
    let state = spot_state(&["author"]).await;
    let publish_at = hours_from_now(2).to_rfc3339();
    let schedule = |start: String| {
        let state = state.clone();
        let publish_at = publish_at.clone();
        async move {
            let mut fields = event_fields(&start, Some("przy wejściu"));
            fields.push(("publish_at", &publish_at));
            let form = multipart(&state, &fields, Some(&png(4))).await;
            schedule_spot(
                State(state.clone()),
                Extension(UserId("author".into())),
                form,
            )
            .await
        }
    };
    let early = schedule(hours_from_now(1).to_rfc3339()).await;
    assert!(matches!(early, Err(ApiError::BadRequest(_))));

    let start = hours_from_now(5);
    let (_, Json(planned)) = schedule(start.to_rfc3339()).await.unwrap();
    assert_eq!(planned.meetup_starts_at, Some(start));
    make_due(&state.db).await;
    publish_due_scheduled_spots(&state).await.unwrap();
    let stored: (Option<DateTime<Utc>>, DateTime<Utc>, Option<String>) =
        sqlx::query_as("SELECT meetup_starts_at, expires_at, meetup_at FROM spots WHERE id = $1")
            .bind(&planned.id)
            .fetch_one(&state.db)
            .await
            .unwrap();
    assert_eq!(stored.0, Some(start));
    assert_eq!(stored.1, start + ChronoDuration::hours(6));
    assert_eq!(stored.2.as_deref(), Some("przy wejściu"));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn update_sets_keeps_and_clears_the_start() {
    let state = spot_state(&["author"]).await;
    let (_, Json(created)) = submit_spot(
        &state,
        "author",
        &event_fields("", Some("Sobota - około 19:00")),
        Some(&png(5)),
    )
    .await
    .unwrap();

    let start = hours_from_now(48);
    let timed = update(
        &state,
        &created.id,
        edit(Some(Some(start.to_rfc3339())), Some(1)),
    )
    .await
    .unwrap();
    assert_eq!(timed.meetup_starts_at, Some(start));
    assert_eq!(timed.meetup_at, None);
    assert_eq!(timed.expires_at, start + ChronoDuration::hours(6));

    // An older app leaves the field out: the start and its lifetime stay.
    let kept = update(&state, &created.id, edit(None, Some(1)))
        .await
        .unwrap();
    assert_eq!(kept.meetup_starts_at, Some(start));
    assert_eq!(kept.expires_at, start + ChronoDuration::hours(6));

    let past = update(
        &state,
        &created.id,
        edit(Some(Some(hours_from_now(-2).to_rfc3339())), None),
    )
    .await;
    assert!(matches!(past, Err(ApiError::BadRequest(_))));

    // An event that has begun keeps its start through a caption fix.
    let begun = hours_from_now(-1);
    sqlx::query("UPDATE spots SET meetup_starts_at = $1 WHERE id = $2")
        .bind(begun)
        .bind(&created.id)
        .execute(&state.db)
        .await
        .unwrap();
    let fixed = update(
        &state,
        &created.id,
        edit(Some(Some(begun.to_rfc3339())), None),
    )
    .await
    .unwrap();
    assert_eq!(fixed.meetup_starts_at, Some(begun));

    let cleared = update(&state, &created.id, edit(Some(None), Some(24)))
        .await
        .unwrap();
    assert_eq!(cleared.meetup_starts_at, None);
    let lifetime = cleared.expires_at - Utc::now();
    assert!(lifetime > ChronoDuration::hours(23));

    let request: SpotUpdate = serde_json::from_value(serde_json::json!({
        "caption": "Bez pola", "topics": "", "isMeetup": true, "visibility": "public"
    }))
    .unwrap();
    assert_eq!(request.meetup_starts_at, None);
    let request: SpotUpdate = serde_json::from_value(serde_json::json!({
        "caption": "Null", "topics": "", "isMeetup": true, "visibility": "public",
        "meetupStartsAt": null
    }))
    .unwrap();
    assert_eq!(request.meetup_starts_at, Some(None));
}
