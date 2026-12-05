use super::event_reminders::{
    AUTHOR, SAVER, reminder_state, save, seed_event, store_start_as_text,
};
use super::push_fake::*;
use super::*;

fn saved_query(sort: Option<&str>) -> SpotQuery {
    SpotQuery {
        lat: None,
        lng: None,
        id: None,
        following_only: None,
        hide_official: None,
        saved_only: Some(true),
        topic: None,
        meetup_only: None,
        cursor_before: None,
        cursor_distance: None,
        cursor_id: None,
        sort: sort.map(str::to_owned),
        min_distance_km: None,
        radius_km: None,
        limit: Some(100),
    }
}

async fn saved_ids(state: &AppState, sort: Option<&str>) -> Vec<String> {
    list_spots(
        State(state.clone()),
        Extension(UserId(SAVER.into())),
        Query(saved_query(sort)),
    )
    .await
    .unwrap()
    .0
    .into_iter()
    .map(|spot| spot.id)
    .collect()
}

async fn seed_post(db: &PgPool, id: &str, saved_ago: i64) {
    sqlx::query(
        "INSERT INTO spots (id, latitude, longitude, caption, topics, is_meetup,
                            author_id, author_name, created_at)
         VALUES ($1, 51.1, 17.0, 'Post', '', FALSE, $2, 'A', NOW() - INTERVAL '1 day')",
    )
    .bind(id)
    .bind(AUTHOR)
    .execute(db)
    .await
    .unwrap();
    save(db, id, SAVER, saved_ago).await;
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn saved_list_puts_upcoming_events_first_then_newest_saves() {
    let server = fake_push_server(StatusCode::OK, ok_ticket(), Value::Null).await;
    let state = reminder_state(&server).await;
    seed_event(&state.db, "event-tomorrow", SAVER, 24 * 60, 30).await;
    seed_event(&state.db, "event-tonight", SAVER, 120, 5).await;
    // An official post stores its start as ISO text only.
    seed_event(&state.db, "event-text-soon", SAVER, 60, 3).await;
    store_start_as_text(
        &state.db,
        "event-text-soon",
        r#"YYYY-MM-DD"T"HH24:MI:SS"Z""#,
    )
    .await;
    seed_event(&state.db, "event-past", SAVER, -30, 1).await;
    seed_post(&state.db, "post-old-save", 600).await;
    seed_post(&state.db, "post-new-save", 2).await;
    seed_post(&state.db, "post-expired", 1).await;
    sqlx::query(
        "UPDATE spots SET expires_at = NOW() - INTERVAL '1 minute' WHERE id = 'post-expired'",
    )
    .execute(&state.db)
    .await
    .unwrap();

    assert_eq!(
        saved_ids(&state, Some("saved")).await,
        vec![
            "event-text-soon",
            "event-tonight",
            "event-tomorrow",
            "event-past",
            "post-new-save",
            "post-old-save",
        ]
    );
    assert_eq!(
        saved_ids(&state, None).await.len(),
        6,
        "without the sort the list is unchanged and still hides expired posts"
    );
}

// A held anonymous post waits in scheduled_spots, never in spots, so it can
// be neither saved, listed in Saved, nor reminded until it is published.
#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_held_post_is_never_saved_listed_or_reminded() {
    use super::moderation_judge_holds::{HELD, held_ids, judge_away_state, send};
    use crate::routes::event_reminders::create_due_event_reminders;

    let (state, _bielik) = judge_away_state().await;
    assert!(send(&state, HELD, true).await.is_err(), "the post is held");
    let held = held_ids(&state.db).await;
    assert_eq!(held.len(), 1);
    let held_id = held[0].0.clone();
    sqlx::query(
        "UPDATE scheduled_spots
         SET is_meetup = TRUE, meetup_starts_at = NOW() + INTERVAL '60 minutes'
         WHERE id = $1",
    )
    .bind(&held_id)
    .execute(&state.db)
    .await
    .unwrap();

    let saved = toggle_save(
        State(state.clone()),
        Extension(UserId("viewer".into())),
        Path(held_id.clone()),
    )
    .await;
    assert!(saved.is_err(), "a held post cannot be saved");
    let direct = sqlx::query(
        "INSERT INTO spot_saves (spot_id, user_id, created_at) VALUES ($1, 'viewer', NOW())",
    )
    .bind(&held_id)
    .execute(&state.db)
    .await;
    assert!(direct.is_err(), "spot_saves only points at published spots");

    assert_eq!(create_due_event_reminders(&state).await.unwrap(), 0);
    let listed = list_spots(
        State(state.clone()),
        Extension(UserId("viewer".into())),
        Query(saved_query(Some("saved"))),
    )
    .await
    .unwrap()
    .0;
    assert!(listed.is_empty());
}
