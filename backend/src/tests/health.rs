use super::*;

#[tokio::test]
async fn liveness_does_not_depend_on_database() {
    let response = health_live().await;
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(response.headers()[header::CACHE_CONTROL], "no-store");
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn readiness_tracks_database_availability() {
    let state = test_state(setup_test_db().await);
    let ready = health_ready(State(state.clone())).await;
    assert_eq!(ready.status(), StatusCode::OK);

    state.db.close().await;
    let unavailable = health_ready(State(state)).await;
    assert_eq!(unavailable.status(), StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(unavailable.headers()[header::CACHE_CONTROL], "no-store");
}
