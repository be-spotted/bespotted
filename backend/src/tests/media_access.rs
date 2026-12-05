use super::*;
use axum::{
    body::to_bytes,
    http::{HeaderMap, Method},
};
use tower::ServiceExt;

fn state_without_database() -> AppState {
    let db = PgPoolOptions::new()
        .connect_lazy("postgres://bespotted:test@127.0.0.1:1/test")
        .unwrap();
    test_state(db)
}

fn query_from_url(url: &str) -> SignedMediaQuery {
    let query = url.split_once('?').unwrap().1;
    let mut expires = None;
    let mut signature = None;
    for pair in query.split('&') {
        let (key, value) = pair.split_once('=').unwrap();
        match key {
            "expires" => expires = Some(value.to_owned()),
            "signature" => signature = Some(value.to_owned()),
            _ => {}
        }
    }
    SignedMediaQuery { expires, signature }
}

#[test]
fn signer_only_changes_safe_local_upload_urls() {
    let signer = MediaUrlSigner::new("test-secret", StdDuration::from_secs(600)).unwrap();
    let signed = signer.sign_path_at("/uploads/media/example.mp4", Utc::now().timestamp() + 60);
    assert!(signed.starts_with("/uploads/media/example.mp4?expires="));
    assert_eq!(
        signer.sign_url("https://cdn.example/avatar.jpg"),
        "https://cdn.example/avatar.jpg"
    );
    assert_eq!(signer.sign_url("/uploads/../secret"), "/uploads/../secret");
}

#[tokio::test]
async fn response_models_sign_local_profile_and_spot_media_but_keep_https() {
    let state = state_without_database();
    let mut profile = UserProfile {
        id: "owner".into(),
        handle: "owner".into(),
        display_name: "Owner".into(),
        status: String::new(),
        bio: String::new(),
        avatar_url: Some("/uploads/avatars/owner.jpg".into()),
        cover_url: Some("/uploads/covers/owner.jpg".into()),
        mine: true,
        spots_count: 0,
        followers_count: 0,
        following_count: 0,
        is_following: false,
        follows_you: false,
        is_blocked: false,
        friends_list_visible: PeopleListAccess::All,
        friends_list_public: true,
        images: Default::default(),
    };
    sign_profile_media(&state, &mut profile);
    assert!(
        profile
            .avatar_url
            .as_deref()
            .is_some_and(|url| url.starts_with("/uploads/avatars/owner.jpg?expires="))
    );
    assert!(
        profile
            .cover_url
            .as_deref()
            .is_some_and(|url| url.starts_with("/uploads/covers/owner.jpg?expires="))
    );

    let mut summary = UserSummary {
        id: "remote".into(),
        handle: "remote".into(),
        display_name: "Remote".into(),
        status: String::new(),
        bio: String::new(),
        avatar_url: Some("https://cdn.example/remote.jpg".into()),
        spots_count: 0,
        followers_count: 0,
        following_count: 0,
        is_following: false,
        follows_you: false,
        is_blocked: false,
        mine: false,
        avatar_small_url: None,
    };
    sign_summary_media(&state, &mut summary);
    assert_eq!(
        summary.avatar_url.as_deref(),
        Some("https://cdn.example/remote.jpg")
    );
}

#[tokio::test]
async fn signed_media_rejects_raw_bad_expired_and_traversal_requests() {
    let state = state_without_database();
    let path = format!("test-{}.mp4", Uuid::new_v4());
    tokio::fs::create_dir_all("uploads").await.unwrap();
    tokio::fs::write(format!("uploads/{path}"), b"0123456789")
        .await
        .unwrap();

    let raw = serve_signed_media(
        State(state.clone()),
        Path(path.clone()),
        Query(SignedMediaQuery {
            expires: None,
            signature: None,
        }),
        Method::GET,
        HeaderMap::new(),
    )
    .await;
    assert_eq!(raw.status(), StatusCode::FORBIDDEN);
    assert_eq!(raw.headers()[header::CACHE_CONTROL], "no-store");

    let future = Utc::now().timestamp() + 60;
    let mut bad = query_from_url(
        &state
            .media_url_signer
            .sign_path_at(&format!("/uploads/{path}"), future),
    );
    bad.signature = Some("00".repeat(32));
    let bad = serve_signed_media(
        State(state.clone()),
        Path(path.clone()),
        Query(bad),
        Method::GET,
        HeaderMap::new(),
    )
    .await;
    assert_eq!(bad.status(), StatusCode::FORBIDDEN);

    let expired_url = state
        .media_url_signer
        .sign_path_at(&format!("/uploads/{path}"), Utc::now().timestamp() - 1);
    let expired = serve_signed_media(
        State(state.clone()),
        Path(path.clone()),
        Query(query_from_url(&expired_url)),
        Method::GET,
        HeaderMap::new(),
    )
    .await;
    assert_eq!(expired.status(), StatusCode::FORBIDDEN);

    let traversal = serve_signed_media(
        State(state),
        Path("../secret".into()),
        Query(SignedMediaQuery {
            expires: Some(future.to_string()),
            signature: Some("00".repeat(32)),
        }),
        Method::GET,
        HeaderMap::new(),
    )
    .await;
    assert_eq!(traversal.status(), StatusCode::NOT_FOUND);
    tokio::fs::remove_file(format!("uploads/{path}"))
        .await
        .unwrap();
}

#[tokio::test]
async fn signed_media_supports_get_head_and_byte_ranges() {
    let state = state_without_database();
    let path = format!("test-{}.mp4", Uuid::new_v4());
    tokio::fs::create_dir_all("uploads").await.unwrap();
    tokio::fs::write(format!("uploads/{path}"), b"0123456789")
        .await
        .unwrap();
    let signed = state
        .media_url_signer
        .sign_path_at(&format!("/uploads/{path}"), Utc::now().timestamp() + 60);

    let get = serve_signed_media(
        State(state.clone()),
        Path(path.clone()),
        Query(query_from_url(&signed)),
        Method::GET,
        HeaderMap::new(),
    )
    .await;
    assert_eq!(get.status(), StatusCode::OK);
    assert_eq!(
        to_bytes(get.into_body(), 32).await.unwrap().as_ref(),
        b"0123456789"
    );

    let mut range_headers = HeaderMap::new();
    range_headers.insert(header::RANGE, "bytes=2-5".parse().unwrap());
    let range = serve_signed_media(
        State(state.clone()),
        Path(path.clone()),
        Query(query_from_url(&signed)),
        Method::GET,
        range_headers,
    )
    .await;
    assert_eq!(range.status(), StatusCode::PARTIAL_CONTENT);
    assert_eq!(
        to_bytes(range.into_body(), 32).await.unwrap().as_ref(),
        b"2345"
    );

    let head = serve_signed_media(
        State(state),
        Path(path.clone()),
        Query(query_from_url(&signed)),
        Method::HEAD,
        HeaderMap::new(),
    )
    .await;
    assert_eq!(head.status(), StatusCode::OK);
    assert!(to_bytes(head.into_body(), 32).await.unwrap().is_empty());
    tokio::fs::remove_file(format!("uploads/{path}"))
        .await
        .unwrap();
}

#[test]
fn only_a_cross_origin_read_gets_media_bytes_instead_of_a_redirect() {
    let mut cors = HeaderMap::new();
    cors.insert(
        header::ORIGIN,
        "https://app.bespotted.example".parse().unwrap(),
    );
    assert!(reads_media_cross_origin(&Method::GET, &cors));
    assert!(!reads_media_cross_origin(&Method::HEAD, &cors));
    assert!(!reads_media_cross_origin(&Method::GET, &HeaderMap::new()));
}

#[test]
fn only_pictures_pass_through_the_api() {
    assert!(is_proxied_picture(Some("image/jpeg"), Some(80_000)));
    assert!(is_proxied_picture(
        Some("image/webp"),
        Some(MAX_IMAGE_UPLOAD_BYTES as i64)
    ));
    assert!(!is_proxied_picture(Some("video/mp4"), Some(80_000)));
    assert!(!is_proxied_picture(
        Some("image/jpeg"),
        Some(MAX_IMAGE_UPLOAD_BYTES as i64 + 1)
    ));
    assert!(!is_proxied_picture(Some("image/jpeg"), None));
    assert!(!is_proxied_picture(None, Some(10)));
}

#[test]
fn media_cache_lasts_until_the_signature_ends_and_at_most_an_hour() {
    assert_eq!(media_cache_control(595), "private, max-age=595");
    assert_eq!(media_cache_control(86_400), "private, max-age=3600");
}

#[tokio::test]
async fn a_cross_origin_picture_read_carries_cors_headers() {
    let state = state_without_database();
    let path = format!("test-{}.jpg", Uuid::new_v4());
    tokio::fs::create_dir_all("uploads").await.unwrap();
    tokio::fs::write(format!("uploads/{path}"), b"picture")
        .await
        .unwrap();
    let signed = state
        .media_url_signer
        .sign_path_at(&format!("/uploads/{path}"), Utc::now().timestamp() + 60);
    let app = Router::new()
        .route("/uploads/{*path}", get(serve_signed_media))
        .with_state(state)
        .layer(cors_layer_for_origins(
            parse_cors_allowed_origins("https://app.bespotted.example").unwrap(),
        ));

    let response = app
        .oneshot(
            Request::builder()
                .uri(signed)
                .header(header::ORIGIN, "https://app.bespotted.example")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response.headers()[header::ACCESS_CONTROL_ALLOW_ORIGIN],
        "https://app.bespotted.example"
    );
    assert_eq!(
        to_bytes(response.into_body(), 32).await.unwrap().as_ref(),
        b"picture"
    );
    tokio::fs::remove_file(format!("uploads/{path}"))
        .await
        .unwrap();
}
