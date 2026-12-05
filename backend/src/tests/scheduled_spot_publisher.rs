use super::duplicate_submit::{count, png, spot_state, upload_path};
use super::scheduled_spots::{in_minutes, make_due, schedule};
use super::*;
use crate::routes::scheduled_spot_publisher::{ScheduledPublishStats, publish_due_scheduled_spots};

pub(super) async fn restrict(state: &AppState, target: &str) {
    register_authenticated_account(&state.db, target)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO reports
            (id, reporter_user_id, target_type, target_id, reason, status,
             reviewer_user_id, created_at, updated_at)
         VALUES ('schedule-report', 'reporter', 'user', $1, 'reason',
                 'reviewing', 'admin', NOW(), NOW())",
    )
    .bind(target)
    .execute(&state.db)
    .await
    .unwrap();
    let proposal = propose_restriction(
        &state.db,
        "schedule-report",
        "admin",
        "coordinated abuse",
        "first reviewer evidence summary",
        &test_ban_ground(),
    )
    .await
    .unwrap();
    resolve_restriction_proposal(
        &state.db,
        &proposal.id,
        "admin2",
        "independent second reviewer approval",
        true,
    )
    .await
    .unwrap();
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn the_worker_publishes_only_due_posts_and_notifies_followers() {
    let state = spot_state(&["author"]).await;
    sqlx::query(
        "INSERT INTO follows (follower_id, following_id, created_at)
         VALUES ('follower', 'author', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();
    let (_, Json(due)) = schedule(&state, "author", "Już pora", &in_minutes(30), None)
        .await
        .unwrap();
    make_due(&state.db).await;
    let (_, Json(later)) = schedule(&state, "author", "Jeszcze nie", &in_minutes(30), None)
        .await
        .unwrap();

    let early = publish_due_scheduled_spots(&state).await.unwrap();

    assert_eq!(
        early,
        ScheduledPublishStats {
            published: 1,
            dropped: 0,
            failed: 0
        }
    );
    let published: (String, String, f64, DateTime<Utc>, DateTime<Utc>) =
        sqlx::query_as("SELECT id, author_name, latitude, created_at, expires_at FROM spots")
            .fetch_one(&state.db)
            .await
            .unwrap();
    assert_eq!(published.0, due.id);
    assert_eq!(published.1, "author");
    assert_eq!(published.2, 52.2297);
    assert!(Utc::now() - published.3 < ChronoDuration::seconds(30));
    assert_eq!(published.4 - published.3, ChronoDuration::hours(6));
    assert_eq!(
        count(
            &state.db,
            "SELECT COUNT(*) FROM notifications WHERE kind = 'followed_spot' AND user_id = 'follower'"
        )
        .await,
        1
    );
    let waiting: Vec<String> = sqlx::query_scalar("SELECT id FROM scheduled_spots")
        .fetch_all(&state.db)
        .await
        .unwrap();
    assert_eq!(waiting, vec![later.id]);

    let again = publish_due_scheduled_spots(&state).await.unwrap();
    assert_eq!(again, ScheduledPublishStats::default());
    assert_eq!(count(&state.db, "SELECT COUNT(*) FROM spots").await, 1);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn the_publishing_switch_holds_scheduled_posts_back() {
    let mut state = spot_state(&["author"]).await;
    let _ = schedule(&state, "author", "Poczeka", &in_minutes(30), None)
        .await
        .unwrap();
    make_due(&state.db).await;
    state.runtime_features.spot_creation_enabled = false;

    let paused = publish_due_scheduled_spots(&state).await.unwrap();

    assert_eq!(paused, ScheduledPublishStats::default());
    assert_eq!(count(&state.db, "SELECT COUNT(*) FROM spots").await, 0);
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM scheduled_spots").await,
        1
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_restricted_author_never_gets_a_scheduled_post_published() {
    let state = spot_state(&["author", "banned"]).await;
    let (_, Json(lost)) = schedule(
        &state,
        "banned",
        "Nie powinno wyjść",
        &in_minutes(30),
        Some(&png(7)),
    )
    .await
    .unwrap();
    let media_url: String =
        sqlx::query_scalar("SELECT media_url FROM scheduled_spots WHERE id = $1")
            .bind(&lost.id)
            .fetch_one(&state.db)
            .await
            .unwrap();
    assert!(upload_path(&media_url).exists());
    let _ = schedule(&state, "author", "To wyjdzie", &in_minutes(30), None)
        .await
        .unwrap();
    restrict(&state, "banned").await;
    make_due(&state.db).await;

    let stats = publish_due_scheduled_spots(&state).await.unwrap();

    assert_eq!(
        stats,
        ScheduledPublishStats {
            published: 1,
            dropped: 1,
            failed: 0
        }
    );
    let authors: Vec<String> = sqlx::query_scalar("SELECT author_id FROM spots")
        .fetch_all(&state.db)
        .await
        .unwrap();
    assert_eq!(authors, vec!["author"]);
    assert_eq!(
        count(&state.db, "SELECT COUNT(*) FROM scheduled_spots").await,
        0
    );
    assert!(!upload_path(&media_url).exists());
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn publishing_waits_for_an_account_deletion_in_progress() {
    let state = spot_state(&["leaver"]).await;
    let _ = schedule(
        &state,
        "leaver",
        "Tuż przed odejściem",
        &in_minutes(30),
        None,
    )
    .await
    .unwrap();
    make_due(&state.db).await;

    let mut deletion = state.db.begin().await.unwrap();
    lock_account_moderation_state(&mut deletion, "leaver")
        .await
        .unwrap();
    let worker_state = state.clone();
    let worker = tokio::spawn(async move { publish_due_scheduled_spots(&worker_state).await });
    tokio::time::sleep(StdDuration::from_millis(400)).await;
    assert!(
        !worker.is_finished(),
        "the worker must wait for the account"
    );
    sqlx::query("DELETE FROM scheduled_spots WHERE author_id = 'leaver'")
        .execute(&mut *deletion)
        .await
        .unwrap();
    deletion.commit().await.unwrap();

    let stats = worker.await.unwrap().unwrap();
    assert_eq!(stats, ScheduledPublishStats::default());
    assert_eq!(count(&state.db, "SELECT COUNT(*) FROM spots").await, 0);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn publishing_links_the_alert_cases_of_the_post() {
    let state = spot_state(&["author"]).await;
    let (_, Json(scheduled)) = schedule(&state, "author", "Tekst z alertem", &in_minutes(30), None)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO moderation_cases
            (id, actor_user_id, subject_type, field, content, content_hash, source)
         VALUES ('alert', 'author', 'spot', 'caption', 'Tekst z alertem', repeat('a', 64),
                 'model_alert')",
    )
    .execute(&state.db)
    .await
    .unwrap();
    sqlx::query("UPDATE scheduled_spots SET alert_case_ids = ARRAY['alert']")
        .execute(&state.db)
        .await
        .unwrap();
    make_due(&state.db).await;

    let stats = publish_due_scheduled_spots(&state).await.unwrap();

    assert_eq!(stats.published, 1);
    let target: Option<String> =
        sqlx::query_scalar("SELECT target_id FROM moderation_cases WHERE id = 'alert'")
            .fetch_one(&state.db)
            .await
            .unwrap();
    assert_eq!(target, Some(scheduled.id));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_post_that_fails_waits_and_does_not_hold_back_the_others() {
    let state = spot_state(&["author"]).await;
    let (_, Json(broken)) = schedule(&state, "author", "Ten się nie uda", &in_minutes(30), None)
        .await
        .unwrap();
    let _ = schedule(&state, "author", "Ten wyjdzie", &in_minutes(30), None)
        .await
        .unwrap();
    make_due(&state.db).await;
    // A spot that already holds the id makes the insert of the planned one fail.
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup,
             author_id, author_name, created_at)
         VALUES ($1, 52, 21, 'Zajęte id', '', FALSE, 'other', 'Other', NOW())",
    )
    .bind(&broken.id)
    .execute(&state.db)
    .await
    .unwrap();

    let first = publish_due_scheduled_spots(&state).await.unwrap();
    let second = publish_due_scheduled_spots(&state).await.unwrap();

    assert_eq!(
        first,
        ScheduledPublishStats {
            published: 1,
            dropped: 0,
            failed: 1
        }
    );
    assert_eq!(second, ScheduledPublishStats::default());
    let waiting: Vec<(String, i32)> =
        sqlx::query_as("SELECT id, publish_attempts FROM scheduled_spots")
            .fetch_all(&state.db)
            .await
            .unwrap();
    assert_eq!(waiting, vec![(broken.id, 1)]);
}
