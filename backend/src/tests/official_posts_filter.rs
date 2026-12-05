use super::direct_messages::seed_spot;
use super::*;

fn feed_query(hide_official: Option<bool>) -> Query<SpotQuery> {
    Query(SpotQuery {
        lat: None,
        lng: None,
        id: None,
        following_only: None,
        hide_official,
        saved_only: None,
        topic: None,
        meetup_only: None,
        cursor_before: None,
        cursor_distance: None,
        cursor_id: None,
        sort: None,
        min_distance_km: None,
        radius_km: None,
        limit: None,
    })
}

async fn listed_ids(state: &AppState, hide_official: Option<bool>) -> Vec<String> {
    let mut ids: Vec<String> = list_spots(
        State(state.clone()),
        Extension(UserId("viewer".into())),
        feed_query(hide_official),
    )
    .await
    .unwrap()
    .0
    .into_iter()
    .map(|spot| spot.id)
    .collect();
    ids.sort();
    ids
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn hide_official_drops_named_official_posts_only() {
    let db = setup_test_db().await;
    let state = test_state(db);
    seed_spot(&state.db, "team-post", "team", false).await;
    seed_spot(&state.db, "team-anonymous", "team", true).await;
    seed_spot(&state.db, "member-post", "member", false).await;
    // Safety: ignored database tests run with --test-threads=1.
    unsafe { env::set_var(OFFICIAL_PUBLISHER_USER_IDS_ENV, "team") };

    let all = listed_ids(&state, None).await;
    let hidden = listed_ids(&state, Some(true)).await;

    unsafe { env::remove_var(OFFICIAL_PUBLISHER_USER_IDS_ENV) };
    assert_eq!(all, ["member-post", "team-anonymous", "team-post"]);
    assert_eq!(hidden, ["member-post", "team-anonymous"]);
}
