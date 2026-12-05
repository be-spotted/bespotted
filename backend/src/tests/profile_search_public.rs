use super::*;
use axum::body::to_bytes;

// A guest's people search (GET /api/public/users/search) finds what a
// signed-in stranger finds, with the same matching and order; a member's own
// blocks still apply to the member only.

const STRANGER: &str = "stranger";

async fn restrict(db: &PgPool, user_id: &str, kind: &str) {
    let propose = format!("propose-{user_id}");
    let activate = format!("activate-{user_id}");
    let report = format!("report-{user_id}");
    for (id, action, actor, related) in [
        (&propose, "propose_restriction", "operator-a", None),
        (
            &activate,
            "activate_restriction",
            "operator-b",
            Some(&propose),
        ),
    ] {
        sqlx::query(
            "INSERT INTO account_moderation_actions
                (id, action_type, target_user_id, report_id, actor_user_id, reason, note,
                 related_action_id, restriction_kind, rule)
             VALUES ($1, $2, $3, $4, $5, 'spam', 'test', $6, $7, 'spam')",
        )
        .bind(id)
        .bind(action)
        .bind(user_id)
        .bind(&report)
        .bind(actor)
        .bind(related)
        .bind(kind)
        .execute(db)
        .await
        .unwrap();
    }
    sqlx::query(
        "INSERT INTO user_account_states (user_id, active_restriction_action_id) VALUES ($1, $2)",
    )
    .bind(user_id)
    .bind(&activate)
    .execute(db)
    .await
    .unwrap();
}

fn search_query(q: &str) -> Query<ProfileSearchQuery> {
    Query(ProfileSearchQuery {
        q: q.into(),
        limit: Some(10),
    })
}

async fn member_ids(state: &AppState, viewer: &str, q: &str) -> Vec<String> {
    search_user_profiles(
        State(state.clone()),
        Extension(UserId(viewer.into())),
        search_query(q),
    )
    .await
    .unwrap()
    .0
    .into_iter()
    .map(|profile| profile.id)
    .collect()
}

async fn guest_results(state: &AppState, q: &str) -> Vec<ProfileSearchResult> {
    search_public_user_profiles(State(state.clone()), search_query(q))
        .await
        .unwrap()
        .0
}

async fn guest_ids(state: &AppState, q: &str) -> Vec<String> {
    guest_results(state, q)
        .await
        .into_iter()
        .map(|profile| profile.id)
        .collect()
}

async fn seed_people(state: &AppState) {
    for (id, name, handle) in [
        (STRANGER, "Stranger", "stranger"),
        ("member", "Member", "member"),
        ("exact", "Ta sama nazwa", "ala"),
        ("display", "Ala Sąsiadka", "sasiadka"),
        ("lukasz", "Łukasz Ala", "lukasz"),
        ("blocked", "Ala Zablokowana", "ala_blocked"),
        ("banned", "Ala Zbanowana", "ala_banned"),
        ("shadowed", "Ala Spam", "ala_spam"),
        ("deleting", "Ala Odchodzi", "ala_bye"),
    ] {
        seed_user_profile(&state.db, id, name).await;
        sqlx::query("UPDATE user_profiles SET handle = $2 WHERE user_id = $1")
            .bind(id)
            .bind(handle)
            .execute(&state.db)
            .await
            .unwrap();
    }
    sqlx::query("INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES ('member', 'blocked', NOW())")
        .execute(&state.db)
        .await
        .unwrap();
    sqlx::query("INSERT INTO account_deletion_requests (user_id) VALUES ('deleting')")
        .execute(&state.db)
        .await
        .unwrap();
    restrict(&state.db, "banned", "ban").await;
    restrict(&state.db, "shadowed", "shadow").await;
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn guest_people_search_matches_a_signed_in_stranger() {
    let state = test_state(setup_test_db().await);
    seed_people(&state).await;

    for q in [
        "@ala",
        "ala",
        "ALA",
        "sąsiadka",
        "lukasz",
        "@łukasz",
        "nikt",
    ] {
        assert_eq!(
            guest_ids(&state, q).await,
            member_ids(&state, STRANGER, q).await,
            "query {q}"
        );
    }
    assert_eq!(
        guest_ids(&state, "@ala").await,
        vec!["exact", "blocked", "display", "lukasz"]
    );
    let results = guest_results(&state, "@ala").await;
    assert!(results.iter().all(|profile| !profile.mine));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn guest_people_search_hides_banned_shadowed_and_deleting_accounts() {
    let state = test_state(setup_test_db().await);
    seed_people(&state).await;

    let guest = guest_ids(&state, "ala").await;
    for hidden in ["banned", "shadowed", "deleting"] {
        assert!(
            !guest.contains(&hidden.to_owned()),
            "{hidden} is hidden from a guest"
        );
    }
    // A shadowed account still finds itself; a guest never does.
    assert!(
        member_ids(&state, "shadowed", "ala_spam")
            .await
            .contains(&"shadowed".to_owned())
    );
    assert!(guest_ids(&state, "ala_spam").await.is_empty());
    // Blocks belong to the member who made them, not to a guest.
    assert!(
        !member_ids(&state, "member", "ala")
            .await
            .contains(&"blocked".to_owned())
    );
    assert!(guest.contains(&"blocked".to_owned()));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn guest_people_search_rejects_an_empty_or_long_phrase() {
    let state = test_state(setup_test_db().await);
    for q in ["", "@", &"a".repeat(65)] {
        let result = search_public_user_profiles(State(state.clone()), search_query(q)).await;
        assert!(
            matches!(result, Err(ApiError::BadRequest(_))),
            "query {q:?}"
        );
    }
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn the_public_router_serves_search_before_a_profile_id() {
    use tower::ServiceExt;
    let state = test_state(setup_test_db().await);
    seed_people(&state).await;
    let app = crate::ip_rate_limit::public_api_router()
        .unwrap()
        .with_state(state.clone());

    let request = Request::get("/api/public/users/search?q=%40ala&limit=10")
        .body(Body::empty())
        .unwrap();
    let response = app.oneshot(request).await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let bytes = to_bytes(response.into_body(), 64 * 1024).await.unwrap();
    let ids: Vec<String> = serde_json::from_slice::<Vec<Value>>(&bytes)
        .unwrap()
        .into_iter()
        .map(|profile| profile["id"].as_str().unwrap().to_owned())
        .collect();
    assert_eq!(ids, guest_ids(&state, "@ala").await);
}
