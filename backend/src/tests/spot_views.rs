use super::*;
use crate::routes::spot_views::{
    RecordSpotViewsRequest, record_public_spot_views, record_spot_views,
};
use axum::http::HeaderMap;

async fn views_state() -> AppState {
    let db = setup_isolated_test_db().await;
    run_database_migrations(&db).await.unwrap();
    for (id, name) in [("author", "Autor"), ("ola", "Ola"), ("piotr", "Piotr")] {
        seed_user_profile(&db, id, name).await;
    }
    sqlx::query(
        "INSERT INTO spots (id, latitude, longitude, caption, topics, is_meetup,
                            author_id, author_name, visibility, created_at)
         VALUES
            ('pub-spot', 51.1, 17.0, 'Public', '', FALSE, 'author', 'Autor', 'public', NOW()),
            ('fol-spot', 51.1, 17.0, 'Followers', '', FALSE, 'author', 'Autor', 'followers', NOW()),
            ('exp-spot', 51.1, 17.0, 'Old', '', FALSE, 'author', 'Autor', 'public', NOW())",
    )
    .execute(&db)
    .await
    .unwrap();
    sqlx::query("UPDATE spots SET expires_at = NOW() - INTERVAL '1 hour' WHERE id = 'exp-spot'")
        .execute(&db)
        .await
        .unwrap();
    sqlx::query("INSERT INTO follows (follower_id, following_id, created_at) VALUES ('ola', 'author', NOW())")
        .execute(&db)
        .await
        .unwrap();
    test_state(db)
}

async fn counts_for(db: &PgPool, spot_id: &str) -> (i64, i64) {
    sqlx::query_as(
        "SELECT
            COUNT(*) FILTER (WHERE kind = 'impression'),
            COUNT(*) FILTER (WHERE kind = 'open')
         FROM spot_views WHERE spot_id = $1",
    )
    .bind(spot_id)
    .fetch_one(db)
    .await
    .unwrap()
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn views_deduplicate_per_day_and_ignore_author_team_and_inaccessible_spots() {
    let state = views_state().await;

    // Author's own views and team account ("admin") views do not count.
    for viewer in ["author", "admin"] {
        record_spot_views(
            State(state.clone()),
            Extension(UserId(viewer.into())),
            Json(RecordSpotViewsRequest {
                impressions: Some(vec!["pub-spot".into(), "fol-spot".into()]),
                opens: Some(vec!["pub-spot".into()]),
            }),
        )
        .await
        .unwrap();
    }
    assert_eq!(counts_for(&state.db, "pub-spot").await, (0, 0));

    // Ola follows author, so she counts on both public and followers-only; repeats on same day deduplicate.
    for _ in 0..2 {
        record_spot_views(
            State(state.clone()),
            Extension(UserId("ola".into())),
            Json(RecordSpotViewsRequest {
                impressions: Some(vec![
                    "pub-spot".into(),
                    "pub-spot".into(),
                    "fol-spot".into(),
                    "exp-spot".into(),
                ]),
                opens: Some(vec!["pub-spot".into()]),
            }),
        )
        .await
        .unwrap();
    }
    assert_eq!(counts_for(&state.db, "pub-spot").await, (1, 1));
    assert_eq!(counts_for(&state.db, "fol-spot").await, (1, 0));
    assert_eq!(counts_for(&state.db, "exp-spot").await, (0, 0));

    // Piotr does not follow author, so fol-spot is ignored; pub-spot increments.
    record_spot_views(
        State(state.clone()),
        Extension(UserId("piotr".into())),
        Json(RecordSpotViewsRequest {
            impressions: Some(vec!["pub-spot".into(), "fol-spot".into()]),
            opens: None,
        }),
    )
    .await
    .unwrap();
    assert_eq!(counts_for(&state.db, "pub-spot").await, (2, 1));
    assert_eq!(counts_for(&state.db, "fol-spot").await, (1, 0));

    // Guest views count public active spots once per IP+UA per day.
    let mut headers = HeaderMap::new();
    headers.insert(header::USER_AGENT, "bespotted-test".parse().unwrap());
    for _ in 0..2 {
        record_public_spot_views(
            State(state.clone()),
            None,
            headers.clone(),
            Json(RecordSpotViewsRequest {
                impressions: Some(vec!["pub-spot".into(), "fol-spot".into()]),
                opens: Some(vec!["pub-spot".into()]),
            }),
        )
        .await
        .unwrap();
    }
    assert_eq!(counts_for(&state.db, "pub-spot").await, (3, 2));
    assert_eq!(counts_for(&state.db, "fol-spot").await, (1, 0));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn deleting_an_account_removes_its_view_rows() {
    let state = views_state().await;
    record_spot_views(
        State(state.clone()),
        Extension(UserId("ola".into())),
        Json(RecordSpotViewsRequest {
            impressions: Some(vec!["pub-spot".into()]),
            opens: Some(vec!["pub-spot".into()]),
        }),
    )
    .await
    .unwrap();
    assert_eq!(counts_for(&state.db, "pub-spot").await, (1, 1));

    start_account_deletion(&state, "ola").await.unwrap();
    assert_eq!(counts_for(&state.db, "pub-spot").await, (0, 0));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn views_ignore_spots_by_shadowbanned_authors() {
    let state = views_state().await;
    sqlx::raw_sql(
        "CREATE OR REPLACE VIEW bespotted_shadowed_accounts AS SELECT 'author'::text AS user_id",
    )
    .execute(&state.db)
    .await
    .unwrap();

    record_spot_views(
        State(state.clone()),
        Extension(UserId("ola".into())),
        Json(RecordSpotViewsRequest {
            impressions: Some(vec!["pub-spot".into()]),
            opens: Some(vec!["pub-spot".into()]),
        }),
    )
    .await
    .unwrap();
    record_public_spot_views(
        State(state.clone()),
        None,
        HeaderMap::new(),
        Json(RecordSpotViewsRequest {
            impressions: Some(vec!["pub-spot".into()]),
            opens: Some(vec!["pub-spot".into()]),
        }),
    )
    .await
    .unwrap();
    assert_eq!(counts_for(&state.db, "pub-spot").await, (0, 0));
}
