use super::*;
use crate::routes::admin_spot_list::{AdminSpotListQuery, list_admin_spots};
use axum::body::to_bytes;

fn query(sort: &str, cursor: Option<&str>, limit: i64, state: Option<&str>) -> AdminSpotListQuery {
    AdminSpotListQuery {
        sort: Some(sort.into()),
        cursor: cursor.map(str::to_owned),
        limit: Some(limit),
        state: state.map(str::to_owned),
        q: None,
    }
}

async fn page(state: &AppState, actor: &str, query: AdminSpotListQuery) -> Result<Value, ApiError> {
    let response = list_admin_spots(
        State(state.clone()),
        Extension(UserId(actor.into())),
        Query(query),
    )
    .await?;
    assert_eq!(response.headers()[header::CACHE_CONTROL], "no-store");
    let bytes = to_bytes(response.into_body(), 256 * 1024).await.unwrap();
    Ok(serde_json::from_slice(&bytes).unwrap())
}

fn ids(page: &Value) -> Vec<String> {
    page["items"]
        .as_array()
        .unwrap()
        .iter()
        .map(|item| item["id"].as_str().unwrap().to_owned())
        .collect()
}

async fn all_pages(state: &AppState, sort: &str, limit: i64, filter: Option<&str>) -> Vec<String> {
    let mut seen = Vec::new();
    let mut cursor: Option<String> = None;
    loop {
        let result = page(
            state,
            "admin",
            query(sort, cursor.as_deref(), limit, filter),
        )
        .await
        .unwrap();
        seen.extend(ids(&result));
        match result["nextCursor"].as_str() {
            Some(next) => cursor = Some(next.to_owned()),
            None => return seen,
        }
    }
}

// Spot `n` is `n` minutes old; s1 is the newest.
async fn seed_spot(db: &PgPool, n: i64, visibility: &str, anonymous: bool) {
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, author_id, author_name,
             is_anonymous, visibility, created_at)
         VALUES ('s' || $1, 51.1, 17.0, 'post ' || $1, '', $1 = 2, 'author' || $1,
                 'Author', $2, $3, '2026-11-15T12:00:00Z'::timestamptz - make_interval(mins => $1::int))",
    )
    .bind(n)
    .bind(anonymous)
    .bind(visibility)
    .execute(db)
    .await
    .unwrap();
}

async fn seed_activity(db: &PgPool, spot: &str, replies: i64, likes: i64) {
    for index in 0..replies {
        sqlx::query(
            "INSERT INTO replies (id, spot_id, author_id, author_name, body, created_at)
             VALUES ($1 || '-r' || $2, $1, 'replier', 'Replier', 'reply', NOW())",
        )
        .bind(spot)
        .bind(index)
        .execute(db)
        .await
        .unwrap();
    }
    for index in 0..likes {
        sqlx::query(
            "INSERT INTO likes (spot_id, user_id, created_at) VALUES ($1, 'liker' || $2, NOW())",
        )
        .bind(spot)
        .bind(index)
        .execute(db)
        .await
        .unwrap();
    }
}

async fn seeded_state() -> AppState {
    let db = setup_test_db().await;
    for n in 1..=7 {
        let visibility = if n == 3 { "followers" } else { "public" };
        seed_spot(&db, n, visibility, n == 5).await;
    }
    // Activity: s4 = 4, s6 = 3, s2 = 3 (newer than s6), s1 = 1, the rest 0.
    seed_activity(&db, "s4", 2, 2).await;
    seed_activity(&db, "s6", 3, 0).await;
    seed_activity(&db, "s2", 1, 2).await;
    seed_activity(&db, "s1", 0, 1).await;
    test_state(db)
}

#[tokio::test]
async fn spot_list_is_admin_only_and_refuses_bad_input() {
    let db = PgPoolOptions::new()
        .connect_lazy("postgres://bespotted:test@127.0.0.1:1/test")
        .unwrap();
    let state = test_state(db);
    assert!(matches!(
        page(&state, "viewer", query("recent", None, 10, None)).await,
        Err(ApiError::Forbidden(_))
    ));
    let mut search = query("recent", None, 10, None);
    search.q = Some("kawa".into());
    for bad in [
        search,
        query("popular", None, 10, None),
        query("recent", None, 10, Some("deleted")),
        query("recent", Some("garbage"), 10, None),
        query("active", Some("r:1:s1"), 10, None),
    ] {
        assert!(matches!(
            page(&state, "admin", bad).await,
            Err(ApiError::BadRequest(_))
        ));
    }
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn recent_sort_pages_newest_first_without_duplicates_or_gaps() {
    let state = seeded_state().await;
    let first = page(&state, "admin", query("recent", None, 3, None))
        .await
        .unwrap();
    assert_eq!(ids(&first), ["s1", "s2", "s3"]);
    assert!(first["nextCursor"].is_string());
    assert_eq!(
        all_pages(&state, "recent", 3, None).await,
        ["s1", "s2", "s3", "s4", "s5", "s6", "s7"]
    );
    assert_eq!(all_pages(&state, "recent", 50, None).await.len(), 7);

    let followers = &first["items"][2];
    assert_eq!(followers["visibility"], "followers");
    let row = &first["items"][1];
    assert_eq!(row["isMeetup"], true);
    assert_eq!(row["replyCount"], 1);
    assert_eq!(row["likeCount"], 2);
    assert_eq!(row["latitude"], 51.1);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn active_sort_ranks_replies_plus_likes_and_pages_cleanly() {
    let state = seeded_state().await;
    let expected = ["s4", "s2", "s6", "s1", "s3", "s5", "s7"];
    for limit in [1, 2, 3, 50] {
        assert_eq!(all_pages(&state, "active", limit, None).await, expected);
    }
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn state_filter_splits_hidden_from_visible_and_anonymity_holds() {
    let state = seeded_state().await;
    seed_user_profile(&state.db, "author5", "Secret Name").await;
    hide_moderation_target(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Json(DirectHideInput {
            target_type: "spot".into(),
            target_id: "s2".into(),
            note: Some("seen in the feed".into()),
            notify_author: None,
            rule: Some("spam".into()),
            legal_basis: None,
        }),
    )
    .await
    .unwrap();

    assert_eq!(all_pages(&state, "recent", 2, Some("hidden")).await, ["s2"]);
    assert_eq!(
        all_pages(&state, "recent", 2, Some("visible")).await,
        ["s1", "s3", "s4", "s5", "s6", "s7"]
    );
    assert_eq!(all_pages(&state, "recent", 2, Some("all")).await.len(), 7);

    let all = page(&state, "admin", query("recent", None, 50, None))
        .await
        .unwrap();
    let hidden = &all["items"][1];
    assert_eq!(hidden["hidden"]["rule"], "spam");
    let anonymous = &all["items"][4];
    assert_eq!(anonymous["id"], "s5");
    assert_eq!(anonymous["authorId"], "author5");
    assert_eq!(anonymous["authorName"], Value::Null);
    assert!(!all.to_string().contains("Secret Name"));
}
