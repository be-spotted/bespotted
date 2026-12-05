use super::*;
use crate::routes::spot_author::resolve_spot_author_identity;

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn saved_local_avatar_wins_over_submitted_signed_path() {
    let db = setup_test_db().await;
    sqlx::query(
        "INSERT INTO user_profiles
            (user_id, display_name, bio, avatar_url, updated_at)
         VALUES ('avatar-owner', 'Właściciel', 'Bio',
                 '/uploads/avatars/saved.jpg', NOW())",
    )
    .execute(&db)
    .await
    .unwrap();

    let identity = resolve_spot_author_identity(
        &db,
        "avatar-owner",
        Some("Nazwa z formularza"),
        Some("/uploads/avatars/saved.jpg?expires=1&signature=x"),
    )
    .await
    .unwrap();

    assert_eq!(identity.display_name, "Właściciel");
    assert_eq!(
        identity.avatar_url.as_deref(),
        Some("/uploads/avatars/saved.jpg")
    );
    assert!(!identity.profile_missing);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn new_profile_drops_an_insecure_avatar_url() {
    let db = setup_test_db().await;
    let result = resolve_spot_author_identity(
        &db,
        "new-owner",
        Some("Nowy użytkownik"),
        Some("http://images.example/avatar.jpg"),
    )
    .await
    .unwrap();
    assert_eq!(result.avatar_url, None);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn new_profile_drops_non_clerk_avatar_hosts_and_accepts_clerk() {
    let db = setup_test_db().await;
    let attacker = resolve_spot_author_identity(
        &db,
        "new-owner",
        Some("Nowy użytkownik"),
        Some("https://attacker.example/x.jpg"),
    )
    .await
    .unwrap();
    assert_eq!(attacker.avatar_url, None);

    let clerk = resolve_spot_author_identity(
        &db,
        "new-owner",
        Some("Nowy użytkownik"),
        Some("https://img.clerk.com/eyJ0eXBlIjoicHJveHkifQ"),
    )
    .await
    .unwrap();
    assert_eq!(
        clerk.avatar_url.as_deref(),
        Some("https://img.clerk.com/eyJ0eXBlIjoicHJveHkifQ")
    );
    assert!(clerk.profile_missing);
}
