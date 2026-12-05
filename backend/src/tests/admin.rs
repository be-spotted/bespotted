use super::*;

mod content_reads;
mod direct_actions;
mod shadowban;
mod spot_list;
// tests/mod.rs is at the file size limit, so this module hangs off admin.
#[path = "admin_stats.rs"]
mod admin_stats;
#[path = "place_hubs.rs"]
mod place_hubs;

#[test]
fn admin_user_ids_parser_accepts_exact_clerk_subjects() {
    let ids = parse_admin_user_ids(" user_primary,admin.backup-2 ").unwrap();
    assert_eq!(ids.len(), 2);
    assert!(ids.contains("user_primary"));
    assert!(ids.contains("admin.backup-2"));
    assert!(parse_admin_user_ids("").unwrap().is_empty());
}

#[test]
fn admin_user_ids_parser_rejects_ambiguous_or_duplicate_entries() {
    for invalid in [
        "admin,admin",
        "admin,*",
        "admin,",
        "admin user",
        "admin\nuser",
    ] {
        assert!(
            parse_admin_user_ids(invalid).is_err(),
            "expected invalid ADMIN_USER_IDS: {invalid:?}"
        );
    }
}

#[tokio::test]
async fn require_admin_uses_exact_authenticated_user_id() {
    let state = test_state(
        PgPoolOptions::new()
            .connect_lazy("postgres://unused")
            .unwrap(),
    );
    assert!(require_admin(&state, &UserId("admin".into())).is_ok());
    assert!(matches!(
        require_admin(&state, &UserId("Admin".into())),
        Err(ApiError::Forbidden(_))
    ));
}

#[tokio::test]
async fn admin_status_is_exact_and_never_cached() {
    let state = test_state(
        PgPoolOptions::new()
            .connect_lazy("postgres://unused")
            .unwrap(),
    );
    let response = get_admin_status(State(state.clone()), Extension(UserId("admin".into()))).await;
    assert_eq!(response.headers()[header::CACHE_CONTROL], "no-store");
    let body = axum::body::to_bytes(response.into_body(), 1024)
        .await
        .unwrap();
    assert_eq!(
        serde_json::from_slice::<Value>(&body).unwrap()["isAdmin"],
        true
    );

    let response = get_admin_status(State(state), Extension(UserId("Admin".into()))).await;
    let body = axum::body::to_bytes(response.into_body(), 1024)
        .await
        .unwrap();
    assert_eq!(
        serde_json::from_slice::<Value>(&body).unwrap()["isAdmin"],
        false
    );
}
