use super::moderation_fake::*;
use super::moderation_media::unique_png;
use super::*;
use crate::routes::sign_in_avatar::*;
use std::sync::atomic::{AtomicUsize, Ordering};

#[derive(Clone)]
struct ClerkMock {
    base: String,
    lookups: Arc<AtomicUsize>,
    png: Arc<Vec<u8>>,
}

async fn clerk_user(
    State(mock): State<ClerkMock>,
    Path(id): Path<String>,
) -> (StatusCode, Json<Value>) {
    mock.lookups.fetch_add(1, Ordering::SeqCst);
    let user = |has_image: bool, image_url: String| {
        (
            StatusCode::OK,
            Json(serde_json::json!({ "id": id, "has_image": has_image, "image_url": image_url })),
        )
    };
    match id.as_str() {
        "placeholder" => user(false, "https://img.clerk.com/default".into()),
        "evil-host" => user(true, "https://evil.example/avatar.png".into()),
        "clerk-down" => (StatusCode::SERVICE_UNAVAILABLE, Json(Value::Null)),
        "gone" => (StatusCode::NOT_FOUND, Json(Value::Null)),
        _ => user(true, format!("{}/img/avatar.png", mock.base)),
    }
}

async fn clerk_image(State(mock): State<ClerkMock>) -> impl IntoResponse {
    (
        [(header::CONTENT_TYPE, "image/png")],
        mock.png.as_ref().clone(),
    )
}

async fn clerk_state(db: PgPool) -> (AppState, ClerkMock) {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    let mock = ClerkMock {
        base: format!("http://{address}"),
        lookups: Arc::default(),
        png: Arc::new(unique_png()),
    };
    let app = Router::new()
        .route("/v1/users/{id}", get(clerk_user))
        .route("/img/avatar.png", get(clerk_image))
        .with_state(mock.clone());
    tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
    let mut state = test_state(db);
    state.clerk_api_base_url = format!("{}/v1", mock.base);
    state.clerk_secret_key = Some(Arc::from("sk_live_test-sign-in-avatar-secret"));
    (state, mock)
}

async fn create(
    state: &AppState,
    user_id: &str,
    use_sign_in_avatar: Option<bool>,
) -> CreatedProfile {
    seed_current_legal_acceptance(&state.db, user_id).await;
    create_current_user_profile(
        State(state.clone()),
        Extension(UserId(user_id.into())),
        Json(CreateProfile {
            display_name: Some("Ala Nowak".into()),
            handle: None,
            use_sign_in_avatar,
        }),
    )
    .await
    .unwrap()
    .0
}

async fn avatar_state(db: &PgPool, user_id: &str) -> (Option<String>, Option<String>) {
    sqlx::query_as("SELECT avatar_url, sign_in_avatar FROM user_profiles WHERE user_id = $1")
        .bind(user_id)
        .fetch_one(db)
        .await
        .unwrap()
}

async fn seed_spot(db: &PgPool, id: &str, author_id: &str) {
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, author_id, author_name, created_at)
         VALUES ($1, 51.1, 17.0, 'Wpis', '', FALSE, $2, 'Autor', NOW())",
    )
    .bind(id)
    .bind(author_id)
    .execute(db)
    .await
    .unwrap();
}

async fn spot_avatar(db: &PgPool, id: &str) -> Option<String> {
    sqlx::query_scalar("SELECT author_avatar FROM spots WHERE id = $1")
        .bind(id)
        .fetch_one(db)
        .await
        .unwrap()
}

#[test]
fn only_https_clerk_image_hosts_are_fetched() {
    for allowed in [
        "https://img.clerk.com/eyJ0eXBlIjoicHJveHki",
        "https://IMAGES.CLERK.DEV/oauth_google/img.png",
    ] {
        assert!(sign_in_image_url(allowed).is_some(), "{allowed}");
    }
    for refused in [
        "http://img.clerk.com/a.png",
        "https://img.clerk.com:8443/a.png",
        "https://img.clerk.com.evil.example/a.png",
        "https://user@img.clerk.com/a.png",
        "https://lh3.googleusercontent.com/a/photo",
        "https://169.254.169.254/latest/meta-data",
        "file:///etc/passwd",
        "not a url",
    ] {
        assert!(sign_in_image_url(refused).is_none(), "{refused}");
    }
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_new_profile_gets_its_own_copy_of_the_sign_in_picture() {
    let (state, mock) = clerk_state(setup_test_db().await).await;
    let created = create(&state, "photo", None).await;

    let (avatar, outcome) = avatar_state(&state.db, "photo").await;
    let avatar = avatar.expect("the picture is copied");
    remove_uploaded_file(Some(&avatar)).await;
    assert!(avatar.starts_with("/uploads/avatars/"), "{avatar}");
    assert_eq!(outcome.as_deref(), Some("imported"));
    let returned = created.avatar_url.expect("a fast copy is in the reply");
    assert!(returned.starts_with(&avatar) && returned.contains("signature="));
    assert_eq!(mock.lookups.load(Ordering::SeqCst), 1);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_placeholder_or_declined_picture_keeps_the_default() {
    let (state, mock) = clerk_state(setup_test_db().await).await;

    assert_eq!(create(&state, "placeholder", None).await.avatar_url, None);
    assert_eq!(
        avatar_state(&state.db, "placeholder").await,
        (None, Some("placeholder".into()))
    );
    let lookups = mock.lookups.load(Ordering::SeqCst);
    assert_eq!(
        create(&state, "declines", Some(false)).await.avatar_url,
        None
    );
    assert_eq!(
        avatar_state(&state.db, "declines").await,
        (None, Some("declined".into()))
    );
    assert_eq!(
        mock.lookups.load(Ordering::SeqCst),
        lookups,
        "no lookup after opt-out"
    );

    let summary = backfill_sign_in_avatars(&state).await.unwrap();
    assert_eq!(summary, SignInAvatarBackfill::default());
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_failed_copy_never_blocks_the_profile_and_is_retried_later() {
    let (state, _) = clerk_state(setup_test_db().await).await;
    let created = create(&state, "clerk-down", None).await;
    assert!(created.created);
    assert_eq!(created.avatar_url, None);
    assert_eq!(avatar_state(&state.db, "clerk-down").await, (None, None));

    let without_clerk = test_state(state.db.clone());
    let created = create(&without_clerk, "no-secret", None).await;
    assert!(created.created);
    assert_eq!(avatar_state(&state.db, "no-secret").await, (None, None));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_picture_outside_the_clerk_host_or_a_blocked_one_is_not_used() {
    let (mut state, _) = clerk_state(setup_test_db().await).await;
    create(&state, "evil-host", None).await;
    assert_eq!(
        avatar_state(&state.db, "evil-host").await,
        (None, Some("unavailable".into()))
    );

    let (provider, _, _) = scripted_provider(|_| (StatusCode::OK, openai_flagged())).await;
    state.image_moderation = Some(ImageModeration::new("test-only-image-key".into()));
    state.openai_moderation_api_url = provider.url.clone();
    state.moderation_provider_timeout = StdDuration::from_secs(5);
    create(&state, "flagged", None).await;
    assert_eq!(
        avatar_state(&state.db, "flagged").await,
        (None, Some("rejected".into()))
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn the_backfill_fills_empty_profiles_and_their_posts_only() {
    let (state, _) = clerk_state(setup_test_db().await).await;
    for id in ["existing", "uploaded", "gone", "hotlinked"] {
        seed_user_profile(&state.db, id, "Osoba").await;
        seed_spot(&state.db, &format!("{id}-spot"), id).await;
    }
    sqlx::query(
        "UPDATE user_profiles SET avatar_url = '/uploads/avatars/own.jpg' WHERE user_id = 'uploaded'",
    )
    .execute(&state.db)
    .await
    .unwrap();
    sqlx::query(
        "UPDATE spots SET author_avatar = '/uploads/avatars/own.jpg' WHERE id = 'uploaded-spot'",
    )
    .execute(&state.db)
    .await
    .unwrap();

    sqlx::query(
        "UPDATE user_profiles SET avatar_url = 'https://img.clerk.com/old' WHERE user_id = 'hotlinked'",
    )
    .execute(&state.db)
    .await
    .unwrap();

    let summary = backfill_sign_in_avatars(&state).await.unwrap();
    assert_eq!(summary.imported, 2);
    assert_eq!(summary.skipped.get("unavailable"), Some(&1));
    assert!(summary.retry.is_empty());

    let (avatar, _) = avatar_state(&state.db, "existing").await;
    let avatar = avatar.expect("the existing account gets its picture");
    remove_uploaded_file(Some(&avatar)).await;
    assert_eq!(spot_avatar(&state.db, "existing-spot").await, Some(avatar));
    let (copy, _) = avatar_state(&state.db, "hotlinked").await;
    let copy = copy.unwrap();
    remove_uploaded_file(Some(&copy)).await;
    assert!(
        copy.starts_with("/uploads/avatars/"),
        "the hotlink is replaced: {copy}"
    );
    assert_eq!(
        avatar_state(&state.db, "uploaded").await,
        (Some("/uploads/avatars/own.jpg".into()), None)
    );
    assert_eq!(
        spot_avatar(&state.db, "uploaded-spot").await.as_deref(),
        Some("/uploads/avatars/own.jpg")
    );
    assert_eq!(
        backfill_sign_in_avatars(&state).await.unwrap(),
        SignInAvatarBackfill::default()
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_removed_picture_does_not_come_back() {
    let (state, mock) = clerk_state(setup_test_db().await).await;
    create(&state, "remover", None).await;
    seed_spot(&state.db, "remover-spot", "remover").await;
    let (copied, _) = avatar_state(&state.db, "remover").await;
    sqlx::query("UPDATE spots SET author_avatar = $1 WHERE author_id = 'remover'")
        .bind(&copied)
        .execute(&state.db)
        .await
        .unwrap();

    let profile =
        remove_current_user_avatar(State(state.clone()), Extension(UserId("remover".into())))
            .await
            .unwrap()
            .0;
    assert_eq!(profile.avatar_url, None);
    assert_eq!(
        avatar_state(&state.db, "remover").await,
        (None, Some("removed".into()))
    );
    assert_eq!(spot_avatar(&state.db, "remover-spot").await, None);

    let lookups = mock.lookups.load(Ordering::SeqCst);
    assert_eq!(
        backfill_sign_in_avatars(&state).await.unwrap(),
        SignInAvatarBackfill::default()
    );
    let again = create(&state, "remover", None).await;
    assert!(!again.created);
    assert_eq!(
        import_sign_in_avatar(&state, "remover").await,
        SignInAvatarOutcome::Skipped("already_set")
    );
    assert_eq!(mock.lookups.load(Ordering::SeqCst), lookups);
    assert_eq!(avatar_state(&state.db, "remover").await.0, None);
}
