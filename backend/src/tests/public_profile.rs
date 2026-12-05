use super::direct_messages::{relate, restrict};
use super::*;

// Ala owns the profile. Bob follows her and she follows him back, Dan is a
// signed-in stranger, and the guest reads through the public routes. The guest
// must see exactly what Dan sees.
async fn profile_state() -> AppState {
    let db = setup_test_db().await;
    for user in ["ala", "bob", "dan"] {
        register_authenticated_account(&db, user).await.unwrap();
        seed_user_profile(&db, user, &format!("Name {user}")).await;
        seed_current_legal_acceptance(&db, user).await;
    }
    relate(&db, "follows", "ala", "bob").await;
    relate(&db, "follows", "bob", "ala").await;
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, is_anonymous,
             author_id, author_name, created_at, visibility, expires_at, moderation_hidden_at)
         VALUES
            ('open', 51.1, 17.03, 'open', '', FALSE, FALSE, 'ala', 'Ala', NOW(), 'public', NOW() + INTERVAL '1 day', NULL),
            ('followers', 51.1, 17.03, 'f', '', FALSE, FALSE, 'ala', 'Ala', NOW(), 'followers', NOW() + INTERVAL '1 day', NULL),
            ('expired', 51.1, 17.03, 'e', '', FALSE, FALSE, 'ala', 'Ala', NOW(), 'public', NOW() - INTERVAL '1 hour', NULL),
            ('hidden', 51.1, 17.03, 'h', '', FALSE, FALSE, 'ala', 'Ala', NOW(), 'public', NOW() + INTERVAL '1 day', NULL),
            ('anonymous', 51.1, 17.03, 'a', '', FALSE, TRUE, 'ala', 'Ala', NOW(), 'public', NOW() + INTERVAL '1 day', NULL)",
    )
    .execute(&db)
    .await
    .unwrap();
    sqlx::query(
        "UPDATE spots SET moderation_hidden_at = NOW(), moderation_hidden_by_action_id = 'a1'
         WHERE id = 'hidden'",
    )
    .execute(&db)
    .await
    .unwrap();
    let mut state = test_state(db);
    state.account_restrictions_solo_operator = true;
    state
}

fn spot_query() -> Query<SpotQuery> {
    Query(SpotQuery {
        lat: None,
        lng: None,
        id: None,
        following_only: None,
        hide_official: None,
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

fn people_query() -> Query<UserListQuery> {
    Query(UserListQuery {
        cursor_after: None,
        limit: None,
    })
}

type Seen = Result<Vec<String>, ApiError>;

fn ids<T>(rows: Result<Json<Vec<T>>, ApiError>, id: fn(&T) -> &str) -> Seen {
    rows.map(|rows| rows.0.iter().map(|row| id(row).to_owned()).collect())
}

async fn member_spots(state: &AppState, viewer: &str) -> Seen {
    let rows = list_user_spots(
        State(state.clone()),
        Extension(UserId(viewer.into())),
        Path("ala".into()),
        spot_query(),
    )
    .await;
    ids(rows, |spot: &Spot| &spot.id)
}

async fn guest_spots(state: &AppState) -> Seen {
    let rows = list_public_user_spots(State(state.clone()), Path("ala".into()), spot_query()).await;
    ids(rows, |spot: &Spot| &spot.id)
}

async fn member_people(state: &AppState, viewer: &str) -> (Seen, Seen) {
    let as_viewer = || Extension(UserId(viewer.into()));
    let friends = list_user_friends(
        State(state.clone()),
        as_viewer(),
        Path("ala".into()),
        people_query(),
    )
    .await;
    let following = list_user_following(
        State(state.clone()),
        as_viewer(),
        Path("ala".into()),
        people_query(),
    )
    .await;
    (
        ids(friends, |person: &UserSummary| &person.id),
        ids(following, |person: &UserSummary| &person.id),
    )
}

async fn guest_people(state: &AppState) -> (Seen, Seen) {
    let friends =
        list_public_user_friends(State(state.clone()), Path("ala".into()), people_query()).await;
    let following =
        list_public_user_following(State(state.clone()), Path("ala".into()), people_query()).await;
    (
        ids(friends, |person: &UserSummary| &person.id),
        ids(following, |person: &UserSummary| &person.id),
    )
}

fn same(guest: &Seen, stranger: &Seen) -> bool {
    match (guest, stranger) {
        (Ok(guest), Ok(stranger)) => guest == stranger,
        (Err(ApiError::NotFound(_)), Err(ApiError::NotFound(_))) => true,
        _ => false,
    }
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_guest_sees_a_profile_s_posts_as_a_signed_in_stranger_does() {
    let state = profile_state().await;
    let guest = guest_spots(&state).await;
    let stranger = member_spots(&state, "dan").await;
    assert_eq!(guest.as_ref().unwrap(), &vec!["open".to_owned()]);
    assert!(same(&guest, &stranger));
    // The follower sees the followers-only post: the case is real.
    let follower = member_spots(&state, "bob").await.unwrap();
    assert!(follower.contains(&"followers".to_owned()));
    assert!(!follower.contains(&"anonymous".to_owned()));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_guest_sees_the_people_lists_only_when_they_are_public() {
    let state = profile_state().await;
    let guest = guest_people(&state).await;
    let stranger = member_people(&state, "dan").await;
    assert_eq!(guest.0.as_ref().unwrap(), &vec!["bob".to_owned()]);
    assert!(same(&guest.0, &stranger.0) && same(&guest.1, &stranger.1));

    let _ = update_privacy_settings(
        State(state.clone()),
        Extension(UserId("ala".into())),
        Json(PrivacySettings {
            public_friends_list: false,
        }),
    )
    .await
    .unwrap();
    let guest = guest_people(&state).await;
    let stranger = member_people(&state, "dan").await;
    assert_eq!(guest.0.as_ref().unwrap(), &Vec::<String>::new());
    assert_eq!(guest.1.as_ref().unwrap(), &Vec::<String>::new());
    assert!(same(&guest.0, &stranger.0) && same(&guest.1, &stranger.1));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_shadowed_or_restricted_author_shows_a_guest_nothing() {
    let state = profile_state().await;
    restrict(&state, "ala", Some("shadow")).await;
    let guest = guest_spots(&state).await;
    assert_eq!(guest.as_ref().unwrap(), &Vec::<String>::new());
    assert!(same(&guest, &member_spots(&state, "dan").await));

    let state = profile_state().await;
    restrict(&state, "ala", None).await;
    let guest = guest_spots(&state).await;
    assert!(matches!(guest, Err(ApiError::NotFound(_))));
    assert!(same(&guest, &member_spots(&state, "dan").await));
    assert!(matches!(
        guest_people(&state).await.0,
        Err(ApiError::NotFound(_))
    ));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_block_hides_the_profile_from_the_blocked_member_only() {
    let state = profile_state().await;
    relate(&state.db, "blocks", "ala", "dan").await;
    assert!(matches!(
        member_spots(&state, "dan").await,
        Err(ApiError::NotFound(_))
    ));
    // The guest is nobody's block target, so it keeps the stranger's view.
    assert_eq!(guest_spots(&state).await.unwrap(), vec!["open".to_owned()]);
}
