use super::*;

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn profile_search_prefers_handle_and_hides_blocked_users() {
    let db = setup_test_db().await;
    let state = test_state(db);
    for (id, name) in [
        ("viewer", "Viewer"),
        ("exact", "Ta sama nazwa"),
        ("display", "Ala Sąsiadka"),
        ("blocked", "Ala Zablokowana"),
    ] {
        seed_user_profile(&state.db, id, name).await;
    }
    sqlx::query(
        "UPDATE user_profiles
         SET handle = CASE user_id
             WHEN 'exact' THEN 'ala'
             WHEN 'display' THEN 'sasiadka'
             WHEN 'blocked' THEN 'ala_blocked'
             ELSE 'viewer'
         END,
         avatar_url = CASE WHEN user_id = 'exact'
             THEN '/uploads/avatars/ala.jpg' ELSE avatar_url END",
    )
    .execute(&state.db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO blocks (blocker_id, blocked_id, created_at)
         VALUES ('viewer', 'blocked', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();

    let results = search_user_profiles(
        State(state),
        Extension(UserId("viewer".into())),
        Query(ProfileSearchQuery {
            q: "@ala".into(),
            limit: Some(10),
        }),
    )
    .await
    .unwrap()
    .0;

    let ids: Vec<_> = results.iter().map(|profile| profile.id.as_str()).collect();
    assert_eq!(ids, vec!["exact", "display"]);
    assert_eq!(results[0].handle, "ala");
    assert!(
        results[0]
            .avatar_url
            .as_deref()
            .is_some_and(|url| url.starts_with("/uploads/avatars/ala.jpg?expires="))
    );
}

async fn search_ids(state: &AppState, viewer: &str, q: &str) -> Vec<String> {
    search_user_profiles(
        State(state.clone()),
        Extension(UserId(viewer.into())),
        Query(ProfileSearchQuery {
            q: q.into(),
            limit: Some(10),
        }),
    )
    .await
    .unwrap()
    .0
    .into_iter()
    .map(|profile| profile.id)
    .collect()
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn profile_search_ignores_polish_diacritics_in_names_and_input() {
    let state = test_state(setup_test_db().await);
    for (id, name) in [
        ("viewer", "Viewer"),
        ("lukasz", "Łukasz Żółć"),
        ("zofia", "Zofia Gęś"),
    ] {
        seed_user_profile(&state.db, id, name).await;
    }

    assert_eq!(search_ids(&state, "viewer", "lukasz").await, vec!["lukasz"]);
    assert_eq!(search_ids(&state, "viewer", "ŁUKASZ").await, vec!["lukasz"]);
    assert_eq!(search_ids(&state, "viewer", "zolc").await, vec!["lukasz"]);
    assert_eq!(
        search_ids(&state, "viewer", "@łukasz_ż").await,
        vec!["lukasz"]
    );
    assert_eq!(search_ids(&state, "viewer", "ges").await, vec!["zofia"]);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn profile_search_ranks_followed_people_first() {
    let state = test_state(setup_test_db().await);
    for (id, name) in [
        ("viewer", "Viewer"),
        ("exact", "Ala"),
        ("prefix", "Ala Bednarek"),
        ("followed", "Zuzanna Ala"),
    ] {
        seed_user_profile(&state.db, id, name).await;
    }
    sqlx::query(
        "INSERT INTO follows (follower_id, following_id, created_at)
         VALUES ('viewer', 'followed', NOW()), ('followed', 'prefix', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();

    assert_eq!(
        search_ids(&state, "viewer", "ala").await,
        vec!["followed", "exact", "prefix"]
    );
}
