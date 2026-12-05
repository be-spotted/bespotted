use super::direct_messages::{relate, restrict};
use super::*;

const PEOPLE: [&str; 12] = [
    "ala", "bob", "cid", "dan", "eve", "fay", "gus", "hal", "ivy", "jon", "kai", "leo",
];

// Ala is the profile owner. Bob is her friend. Gus is a friend of both, Hal
// only hers. Ala follows Ivy (Bob's friend) and Jon (Bob's friend) follows her
// one way. Cid follows Ala one way, Dan is a stranger, Kai and Leo are her
// friends too: Kai blocks Bob later, Leo gets restricted.
async fn privacy_state() -> AppState {
    let db = setup_test_db().await;
    for user in PEOPLE {
        register_authenticated_account(&db, user).await.unwrap();
        seed_user_profile(&db, user, &format!("Name {user}")).await;
        seed_current_legal_acceptance(&db, user).await;
    }
    for (first, second) in [
        ("ala", "bob"),
        ("ala", "gus"),
        ("bob", "gus"),
        ("ala", "hal"),
        ("bob", "ivy"),
        ("bob", "jon"),
        ("ala", "kai"),
        ("ala", "leo"),
    ] {
        relate(&db, "follows", first, second).await;
        relate(&db, "follows", second, first).await;
    }
    relate(&db, "follows", "ala", "ivy").await;
    relate(&db, "follows", "jon", "ala").await;
    relate(&db, "follows", "cid", "ala").await;
    let mut state = test_state(db);
    state.account_restrictions_solo_operator = true;
    state
}

async fn set_public(state: &AppState, user: &str, public: bool) {
    let saved = update_privacy_settings(
        State(state.clone()),
        Extension(UserId(user.into())),
        Json(PrivacySettings {
            public_friends_list: public,
        }),
    )
    .await
    .unwrap()
    .0;
    assert_eq!(saved.public_friends_list, public);
}

fn page(cursor_after: Option<&str>, limit: Option<i64>) -> Query<UserListQuery> {
    Query(UserListQuery {
        cursor_after: cursor_after.map(str::to_owned),
        limit,
    })
}

#[derive(Debug, PartialEq)]
struct Lists {
    friends: Vec<String>,
    following: Vec<String>,
    followers: Vec<String>,
}

fn ids(people: Vec<UserSummary>) -> Vec<String> {
    people.into_iter().map(|person| person.id).collect()
}

async fn lists(state: &AppState, viewer: &str, profile: &str) -> Result<Lists, ApiError> {
    let as_viewer = || Extension(UserId(viewer.into()));
    let path = || Path(profile.to_owned());
    Ok(Lists {
        friends: ids(list_user_friends(
            State(state.clone()),
            as_viewer(),
            path(),
            page(None, None),
        )
        .await?
        .0),
        following: ids(list_user_following(
            State(state.clone()),
            as_viewer(),
            path(),
            page(None, None),
        )
        .await?
        .0),
        followers: ids(list_user_followers(
            State(state.clone()),
            as_viewer(),
            path(),
            page(None, None),
        )
        .await?
        .0),
    })
}

fn names(list: &[&str]) -> Vec<String> {
    list.iter().map(|name| (*name).to_owned()).collect()
}

fn empty() -> Lists {
    Lists {
        friends: vec![],
        following: vec![],
        followers: vec![],
    }
}

async fn profile(state: &AppState, viewer: &str, profile: &str) -> UserProfile {
    get_user_profile(
        State(state.clone()),
        Extension(UserId(viewer.into())),
        Path(profile.into()),
    )
    .await
    .unwrap()
    .0
}

fn full_lists() -> Lists {
    Lists {
        friends: names(&["bob", "gus", "hal", "kai", "leo"]),
        following: names(&["bob", "gus", "hal", "ivy", "kai", "leo"]),
        followers: names(&["bob", "cid", "gus", "hal", "jon", "kai", "leo"]),
    }
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn the_setting_defaults_on_and_is_saved_per_account() {
    let state = privacy_state().await;
    let read = |user: &'static str| {
        get_privacy_settings(State(state.clone()), Extension(UserId(user.into())))
    };
    assert!(read("ala").await.unwrap().0.public_friends_list);
    set_public(&state, "ala", false).await;
    assert!(!read("ala").await.unwrap().0.public_friends_list);
    assert!(read("bob").await.unwrap().0.public_friends_list);
    // No profile row yet: nothing to save the choice on.
    let missing = update_privacy_settings(
        State(state.clone()),
        Extension(UserId("nobody".into())),
        Json(PrivacySettings {
            public_friends_list: false,
        }),
    )
    .await;
    assert!(matches!(missing, Err(ApiError::NotFound(_))));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_public_list_is_seen_whole_by_everyone_who_sees_the_profile() {
    let state = privacy_state().await;
    for viewer in ["ala", "bob", "cid", "dan"] {
        assert_eq!(
            lists(&state, viewer, "ala").await.unwrap(),
            full_lists(),
            "{viewer}"
        );
        let seen = profile(&state, viewer, "ala").await;
        assert_eq!(seen.friends_list_visible, PeopleListAccess::All);
        assert!(seen.friends_list_public);
        assert_eq!((seen.followers_count, seen.following_count), (7, 6));
    }
    let guest = get_public_user_profile(State(state.clone()), Path("ala".into()))
        .await
        .unwrap()
        .0;
    assert_eq!(guest.friends_list_visible, PeopleListAccess::All);
    assert_eq!((guest.followers_count, guest.following_count), (7, 6));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_private_list_shows_a_friend_only_mutual_friends_and_others_nothing() {
    let state = privacy_state().await;
    set_public(&state, "ala", false).await;

    let own = profile(&state, "ala", "ala").await;
    assert_eq!(lists(&state, "ala", "ala").await.unwrap(), full_lists());
    assert_eq!(own.friends_list_visible, PeopleListAccess::All);
    assert!(!own.friends_list_public);
    assert_eq!((own.followers_count, own.following_count), (7, 6));

    // Bob sees himself and the people who are friends of both: never Hal,
    // Kai or Leo, who are only Ala's friends, nor Cid, who only follows her.
    let mutual = Lists {
        friends: names(&["bob", "gus"]),
        following: names(&["bob", "gus", "ivy"]),
        followers: names(&["bob", "gus", "jon"]),
    };
    assert_eq!(lists(&state, "bob", "ala").await.unwrap(), mutual);
    let by_friend = profile(&state, "bob", "ala").await;
    assert_eq!(by_friend.friends_list_visible, PeopleListAccess::Mutual);
    assert!(!by_friend.friends_list_public);
    assert_eq!(
        (by_friend.followers_count, by_friend.following_count),
        (0, 0)
    );

    // A one-way follower, a person Ala follows one way and a stranger.
    for viewer in ["cid", "ivy", "dan"] {
        assert_eq!(
            lists(&state, viewer, "ala").await.unwrap(),
            empty(),
            "{viewer}"
        );
        let seen = profile(&state, viewer, "ala").await;
        assert_eq!(seen.friends_list_visible, PeopleListAccess::None);
        assert_eq!((seen.followers_count, seen.following_count), (0, 0));
    }
    let guest = get_public_user_profile(State(state.clone()), Path("ala".into()))
        .await
        .unwrap()
        .0;
    assert_eq!(guest.friends_list_visible, PeopleListAccess::None);
    assert_eq!((guest.followers_count, guest.following_count), (0, 0));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn paging_a_mutual_list_never_reaches_past_the_mutual_friends() {
    let state = privacy_state().await;
    set_public(&state, "ala", false).await;
    let mut seen = Vec::new();
    let mut cursor: Option<String> = None;
    loop {
        let rows = list_user_followers(
            State(state.clone()),
            Extension(UserId("bob".into())),
            Path("ala".into()),
            page(cursor.as_deref(), Some(1)),
        )
        .await
        .unwrap()
        .0;
        let Some(last) = rows.last() else { break };
        assert_eq!(rows.len(), 1);
        cursor = Some(last.id.clone());
        seen.extend(ids(rows));
    }
    assert_eq!(seen, names(&["bob", "gus", "jon"]));
    // A cursor past a hidden person does not reveal anyone either.
    let after_gus = list_user_friends(
        State(state.clone()),
        Extension(UserId("bob".into())),
        Path("ala".into()),
        page(Some("gus"), None),
    )
    .await
    .unwrap()
    .0;
    assert!(after_gus.is_empty());
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn listed_people_do_not_leak_the_size_of_their_private_lists() {
    let state = privacy_state().await;
    set_public(&state, "ala", false).await;
    // Dan sees Bob's public friends, Ala among them, but not her counts.
    let bobs_friends = list_user_friends(
        State(state.clone()),
        Extension(UserId("dan".into())),
        Path("bob".into()),
        page(None, None),
    )
    .await
    .unwrap()
    .0;
    let ala = bobs_friends
        .iter()
        .find(|person| person.id == "ala")
        .unwrap();
    assert_eq!((ala.followers_count, ala.following_count), (0, 0));
    let gus = bobs_friends
        .iter()
        .find(|person| person.id == "gus")
        .unwrap();
    assert_eq!((gus.followers_count, gus.following_count), (2, 2));
    // Ala sees her own numbers in any list.
    let own_view = list_user_friends(
        State(state.clone()),
        Extension(UserId("ala".into())),
        Path("bob".into()),
        page(None, None),
    )
    .await
    .unwrap()
    .0;
    let ala = own_view.iter().find(|person| person.id == "ala").unwrap();
    assert_eq!((ala.followers_count, ala.following_count), (7, 6));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn blocks_and_restrictions_still_win_over_a_private_list() {
    let state = privacy_state().await;
    set_public(&state, "ala", false).await;

    // Ala blocked Eve: the profile and its lists are gone for Eve.
    relate(&state.db, "blocks", "ala", "eve").await;
    assert!(matches!(
        lists(&state, "eve", "ala").await,
        Err(ApiError::NotFound(_))
    ));
    // Fay blocked Ala: Fay still opens the profile but is no friend.
    relate(&state.db, "blocks", "fay", "ala").await;
    assert_eq!(lists(&state, "fay", "ala").await.unwrap(), empty());
    assert_eq!(
        profile(&state, "fay", "ala").await.friends_list_visible,
        PeopleListAccess::None
    );

    // A block between Bob and a mutual friend hides that friend from Bob.
    relate(&state.db, "follows", "bob", "kai").await;
    relate(&state.db, "follows", "kai", "bob").await;
    assert!(
        lists(&state, "bob", "ala")
            .await
            .unwrap()
            .friends
            .contains(&"kai".to_owned())
    );
    relate(&state.db, "blocks", "kai", "bob").await;
    assert!(
        !lists(&state, "bob", "ala")
            .await
            .unwrap()
            .friends
            .contains(&"kai".to_owned())
    );
    // A block between Ala and a friend ends the friendship for the list.
    relate(&state.db, "blocks", "gus", "ala").await;
    assert_eq!(
        profile(&state, "gus", "ala").await.friends_list_visible,
        PeopleListAccess::None
    );
    assert_eq!(lists(&state, "gus", "ala").await.unwrap(), empty());

    // Leo is Ala's friend, but a restricted account is no friend to anyone.
    restrict(&state, "leo", None).await;
    assert_eq!(
        profile(&state, "leo", "ala").await.friends_list_visible,
        PeopleListAccess::None
    );
    assert_eq!(lists(&state, "leo", "ala").await.unwrap(), empty());
    assert!(
        !lists(&state, "ala", "ala")
            .await
            .unwrap()
            .friends
            .contains(&"leo".to_owned())
    );

    // A restricted owner's profile stays hidden, private list or not.
    restrict(&state, "ala", None).await;
    assert!(matches!(
        lists(&state, "bob", "ala").await,
        Err(ApiError::NotFound(_))
    ));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn the_operator_gets_no_special_view_of_a_private_list() {
    let state = privacy_state().await;
    set_public(&state, "ala", false).await;
    assert_eq!(lists(&state, "admin", "ala").await.unwrap(), empty());
    assert_eq!(
        profile(&state, "admin", "ala").await.friends_list_visible,
        PeopleListAccess::None
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn turning_the_setting_back_on_restores_the_whole_list() {
    let state = privacy_state().await;
    set_public(&state, "ala", false).await;
    set_public(&state, "ala", true).await;
    assert_eq!(lists(&state, "dan", "ala").await.unwrap(), full_lists());
}
