use super::*;
use axum::{
    body::to_bytes,
    http::{HeaderMap, Method},
};
use tower::ServiceExt;

const HOUR: StdDuration = StdDuration::from_secs(3_600);
const WINDOW_START: i64 = 1_800 * 1_000_000;

fn signer() -> MediaUrlSigner {
    MediaUrlSigner::new("test-secret", HOUR).unwrap()
}

fn expires_of(url: &str) -> i64 {
    url.split("expires=")
        .nth(1)
        .and_then(|rest| rest.split('&').next())
        .and_then(|value| value.parse().ok())
        .unwrap()
}

#[test]
fn a_file_keeps_one_url_inside_a_window() {
    let signer = signer();
    let first = signer.sign_url_at("/uploads/a.jpg", None, WINDOW_START);
    assert_eq!(
        first,
        signer.sign_url_at("/uploads/a.jpg", None, WINDOW_START + 1_799)
    );
    assert_ne!(
        first,
        signer.sign_url_at("/uploads/a.jpg", None, WINDOW_START + 1_800)
    );
    assert_ne!(
        first,
        signer.sign_url_at("/uploads/b.jpg", None, WINDOW_START)
    );
    assert_eq!(expires_of(&first), WINDOW_START + 3_600);
}

#[test]
fn a_fresh_link_lives_between_half_and_all_of_the_longest_lifetime() {
    let signer = signer();
    for offset in [0, 1, 900, 1_799, 1_800, 2_000] {
        let now = WINDOW_START + offset;
        let remaining = expires_of(&signer.sign_url_at("/uploads/a.jpg", None, now)) - now;
        assert!(
            (1_801..=3_600).contains(&remaining),
            "{offset}: {remaining}"
        );
    }
}

#[test]
fn a_post_that_ends_sooner_still_ends_its_link_and_keeps_it_stable() {
    let signer = signer();
    let post_end = WINDOW_START + 600;
    let first = signer.sign_url_at("/uploads/a.jpg", Some(post_end), WINDOW_START);
    assert_eq!(expires_of(&first), post_end);
    assert_eq!(
        first,
        signer.sign_url_at("/uploads/a.jpg", Some(post_end), WINDOW_START + 300)
    );
    let long_post = signer.sign_url_at("/uploads/a.jpg", Some(WINDOW_START + 86_400), WINDOW_START);
    assert_eq!(expires_of(&long_post), WINDOW_START + 3_600);
}

#[test]
fn external_and_unsafe_urls_are_still_left_alone() {
    let signer = signer();
    assert_eq!(
        signer.sign_url_at("https://cdn.example/a.jpg", None, WINDOW_START),
        "https://cdn.example/a.jpg"
    );
    assert_eq!(
        signer.sign_url_at("/uploads/../secret", None, WINDOW_START),
        "/uploads/../secret"
    );
}

#[tokio::test]
async fn the_storage_link_for_one_api_link_never_changes() {
    let store = R2Store::new(
        &reqwest::Url::parse("https://account.eu.r2.cloudflarestorage.com/").unwrap(),
        "bucket".into(),
        "key-id".into(),
        "test-secret-key".into(),
    );
    let expires_at = WINDOW_START + 3_600;
    let link = |now| SignedLinkTime {
        expires_at,
        now,
        longest_lifetime: HOUR,
    };
    let first = store
        .presigned_read_url("a.jpg", link(WINDOW_START + 5))
        .await
        .unwrap();
    let later = store
        .presigned_read_url("a.jpg", link(expires_at - 10))
        .await
        .unwrap();
    assert_eq!(first, later);
    let signed_at = DateTime::<Utc>::from_timestamp(WINDOW_START, 0)
        .unwrap()
        .format("%Y%m%dT%H%M%SZ")
        .to_string();
    assert!(
        first.contains(&format!("X-Amz-Date={signed_at}")),
        "{first}"
    );
    assert!(first.contains("X-Amz-Expires=3600"), "{first}");
    assert!(
        first.contains("response-cache-control=private%2C%20max-age%3D3600"),
        "{first}"
    );
    let other = store
        .presigned_read_url("b.jpg", link(WINDOW_START + 5))
        .await
        .unwrap();
    assert_ne!(first, other);
}

#[test]
fn a_link_signed_under_a_shorter_setting_is_presigned_from_now() {
    let link = SignedLinkTime {
        expires_at: WINDOW_START + 3_000,
        now: WINDOW_START,
        longest_lifetime: StdDuration::from_secs(600),
    };
    assert_eq!(link.presigned_at(), WINDOW_START);
    assert_eq!(link.presigned_lifetime(), StdDuration::from_secs(3_000));
    assert_eq!(link.remaining(), StdDuration::from_secs(3_000));
}

#[test]
fn the_storage_redirect_is_cached_until_the_link_ends_and_kept_apart_by_origin() {
    let response = media_redirect(
        "https://r2.example/a.jpg",
        SignedLinkTime {
            expires_at: WINDOW_START + 900,
            now: WINDOW_START,
            longest_lifetime: HOUR,
        },
    )
    .unwrap();
    assert_eq!(response.status(), StatusCode::TEMPORARY_REDIRECT);
    assert_eq!(
        response.headers()[header::LOCATION],
        "https://r2.example/a.jpg"
    );
    assert_eq!(
        response.headers()[header::CACHE_CONTROL],
        "private, max-age=900"
    );
    assert_eq!(response.headers()[header::VARY], "origin");
}

#[tokio::test]
async fn a_windowed_link_is_accepted_and_cached_until_it_ends() {
    let db = PgPoolOptions::new()
        .connect_lazy("postgres://bespotted:test@127.0.0.1:1/test")
        .unwrap();
    let mut state = test_state(db);
    state.media_url_signer = Arc::new(signer());
    let path = format!("test-{}.jpg", Uuid::new_v4());
    tokio::fs::create_dir_all("uploads").await.unwrap();
    tokio::fs::write(format!("uploads/{path}"), b"picture")
        .await
        .unwrap();
    let signed = state.media_url_signer.sign_url(&format!("/uploads/{path}"));
    let expires = expires_of(&signed);
    let signature = signed.split("signature=").nth(1).unwrap().to_owned();

    let response = serve_signed_media(
        State(state),
        Path(path.clone()),
        Query(SignedMediaQuery {
            expires: Some(expires.to_string()),
            signature: Some(signature),
        }),
        Method::GET,
        HeaderMap::new(),
    )
    .await;
    assert_eq!(response.status(), StatusCode::OK);
    let max_age: i64 = response.headers()[header::CACHE_CONTROL]
        .to_str()
        .unwrap()
        .trim_start_matches("private, max-age=")
        .parse()
        .unwrap();
    assert!((1_700..=3_600).contains(&max_age), "{max_age}");
    assert_eq!(
        to_bytes(response.into_body(), 32).await.unwrap().as_ref(),
        b"picture"
    );
    tokio::fs::remove_file(format!("uploads/{path}"))
        .await
        .unwrap();
}

fn public_spot_query() -> Query<SpotQuery> {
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
        limit: Some(20),
    })
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn endpoints_agree_on_one_url_and_still_sign_nothing_private() {
    let db = setup_test_db().await;
    let mut state = test_state(db);
    state.media_url_signer = Arc::new(signer());
    register_authenticated_account(&state.db, "author")
        .await
        .unwrap();
    seed_user_profile(&state.db, "author", "Author").await;
    sqlx::query("UPDATE user_profiles SET avatar_url = '/uploads/avatars/author.jpg'")
        .execute(&state.db)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, author_id, author_name,
             created_at, expires_at, visibility, image_url)
         VALUES
            ('public-spot', 52, 21, 'Public', '', FALSE, 'author', 'Author',
             NOW(), NOW() + INTERVAL '1 day', 'public', '/uploads/public.jpg'),
            ('followers-spot', 52, 21, 'Private', '', FALSE, 'author', 'Author',
             NOW(), NOW() + INTERVAL '1 day', 'followers', '/uploads/followers.jpg'),
            ('hidden-spot', 52, 21, 'Hidden', '', FALSE, 'author', 'Author',
             NOW(), NOW() + INTERVAL '1 day', 'public', '/uploads/hidden.jpg')",
    )
    .execute(&state.db)
    .await
    .unwrap();
    sqlx::query(
        "UPDATE spots SET moderation_hidden_at = NOW(), moderation_hidden_by_action_id = 'a1'
         WHERE id = 'hidden-spot'",
    )
    .execute(&state.db)
    .await
    .unwrap();

    let window = || MediaUrlWindow::containing(Utc::now().timestamp(), HOUR);
    loop {
        let before = window();
        let first = list_public_spots(State(state.clone()), public_spot_query())
            .await
            .unwrap()
            .0;
        let second = list_public_spots(State(state.clone()), public_spot_query())
            .await
            .unwrap()
            .0;
        let exact = get_public_spot(State(state.clone()), Path("public-spot".into()))
            .await
            .unwrap()
            .0;
        let profile = get_public_user_profile(State(state.clone()), Path("author".into()))
            .await
            .unwrap()
            .0;
        if window() != before {
            continue;
        }
        assert_eq!(first.len(), 1);
        assert_eq!(first[0].id, "public-spot");
        let image = first[0].image_url.clone().unwrap();
        assert!(image.starts_with("/uploads/public.jpg?expires="));
        assert_eq!(second[0].image_url.as_deref(), Some(image.as_str()));
        assert_eq!(exact.image_url.as_deref(), Some(image.as_str()));
        let avatar = first[0].author_avatar.clone().unwrap();
        assert!(avatar.starts_with("/uploads/avatars/author.jpg?expires="));
        assert_eq!(second[0].author_avatar.as_deref(), Some(avatar.as_str()));
        assert_eq!(profile.avatar_url.as_deref(), Some(avatar.as_str()));
        break;
    }

    for id in ["followers-spot", "hidden-spot"] {
        let refused = get_public_spot(State(state.clone()), Path(id.into())).await;
        assert!(matches!(refused, Err(ApiError::NotFound(_))), "{id}");
    }
}

#[tokio::test]
async fn a_canvas_read_keeps_its_own_url_and_is_still_served() {
    let db = PgPoolOptions::new()
        .connect_lazy("postgres://bespotted:test@127.0.0.1:1/test")
        .unwrap();
    let state = test_state(db);
    let path = format!("test-{}.jpg", Uuid::new_v4());
    tokio::fs::create_dir_all("uploads").await.unwrap();
    tokio::fs::write(format!("uploads/{path}"), b"picture")
        .await
        .unwrap();
    let signed = state.media_url_signer.sign_url(&format!("/uploads/{path}"));
    let app = Router::new()
        .route("/uploads/{*path}", get(serve_signed_media))
        .with_state(state)
        .layer(cors_layer_for_origins(
            parse_cors_allowed_origins("https://app.bespotted.example").unwrap(),
        ));

    let response = app
        .oneshot(
            Request::builder()
                .uri(format!("{signed}&canvas=1"))
                .header(header::ORIGIN, "https://app.bespotted.example")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert!(
        response
            .headers()
            .get_all(header::VARY)
            .iter()
            .any(|value| value.to_str().unwrap().contains("origin"))
    );
    assert_eq!(
        to_bytes(response.into_body(), 32).await.unwrap().as_ref(),
        b"picture"
    );
    tokio::fs::remove_file(format!("uploads/{path}"))
        .await
        .unwrap();
}
