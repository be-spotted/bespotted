use super::direct_messages::{chat_state, relate, restrict};
use super::*;

fn first_page() -> Query<UserListQuery> {
    Query(UserListQuery {
        cursor_after: None,
        limit: None,
    })
}

fn ids(people: &[UserSummary]) -> Vec<&str> {
    people.iter().map(|person| person.id.as_str()).collect()
}

async fn friends_of(state: &AppState, viewer: &str, profile: &str) -> Vec<UserSummary> {
    list_user_friends(
        State(state.clone()),
        Extension(UserId(viewer.into())),
        Path(profile.into()),
        first_page(),
    )
    .await
    .unwrap()
    .0
}

async fn follow_back_of(state: &AppState, viewer: &str) -> Vec<UserSummary> {
    list_follow_back(
        State(state.clone()),
        Extension(UserId(viewer.into())),
        first_page(),
    )
    .await
    .unwrap()
    .0
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn friends_are_mutual_follows_and_one_way_followers_wait_for_a_follow_back() {
    let state = chat_state().await;
    // Ala and Bob follow each other. Cid follows Ala, who does not follow back.
    relate(&state.db, "follows", "ala", "bob").await;
    relate(&state.db, "follows", "bob", "ala").await;
    relate(&state.db, "follows", "cid", "ala").await;

    let friends = friends_of(&state, "ala", "ala").await;
    assert_eq!(ids(&friends), vec!["bob"]);
    assert!(friends[0].is_following && friends[0].follows_you);

    let waiting = follow_back_of(&state, "ala").await;
    assert_eq!(ids(&waiting), vec!["cid"]);
    assert!(!waiting[0].is_following && waiting[0].follows_you);
    assert!(follow_back_of(&state, "bob").await.is_empty());

    // Someone else sees Ala's friends, with their own relation to each.
    let seen_by_cid = friends_of(&state, "cid", "ala").await;
    assert_eq!(ids(&seen_by_cid), vec!["bob"]);
    assert!(!seen_by_cid[0].is_following && !seen_by_cid[0].follows_you);

    let bob = get_user_profile(
        State(state.clone()),
        Extension(UserId("ala".into())),
        Path("bob".into()),
    )
    .await
    .unwrap()
    .0;
    assert!(bob.is_following && bob.follows_you);
    let cid = get_user_profile(
        State(state.clone()),
        Extension(UserId("ala".into())),
        Path("cid".into()),
    )
    .await
    .unwrap()
    .0;
    assert!(!cid.is_following && cid.follows_you);

    // Following back makes them friends.
    follow_user(
        State(state.clone()),
        Extension(UserId("ala".into())),
        Path("cid".into()),
    )
    .await
    .unwrap();
    assert_eq!(
        ids(&friends_of(&state, "ala", "ala").await),
        vec!["bob", "cid"]
    );
    assert!(follow_back_of(&state, "ala").await.is_empty());
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn friend_lists_keep_the_block_and_restriction_rules() {
    let state = chat_state().await;
    for (first, second) in [
        ("ala", "bob"),
        ("bob", "ala"),
        ("ala", "cid"),
        ("cid", "ala"),
    ] {
        relate(&state.db, "follows", first, second).await;
    }
    relate(&state.db, "follows", "bob", "cid").await;

    // Bob blocked Cid: Cid sees nobody blocked in Ala's friends, Bob neither.
    relate(&state.db, "blocks", "bob", "cid").await;
    assert_eq!(ids(&friends_of(&state, "cid", "ala").await), vec!["cid"]);
    assert_eq!(ids(&friends_of(&state, "bob", "ala").await), vec!["bob"]);
    let cid_view = list_user_friends(
        State(state.clone()),
        Extension(UserId("cid".into())),
        Path("bob".into()),
        first_page(),
    )
    .await;
    assert!(matches!(cid_view, Err(ApiError::NotFound(_))));

    // A restricted account drops out of every list.
    restrict(&state, "cid", None).await;
    assert_eq!(ids(&friends_of(&state, "ala", "ala").await), vec!["bob"]);
}
