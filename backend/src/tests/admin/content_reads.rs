use super::*;
use crate::routes::admin_content::{get_admin_reply, get_admin_spot};
use axum::body::to_bytes;

const AUTHOR: &str = "secret-author";

async fn read(state: &AppState, actor: &str, kind: &str, id: &str) -> Result<Value, ApiError> {
    let user = Extension(UserId(actor.into()));
    let path = Path(id.to_owned());
    let response = match kind {
        "spot" => get_admin_spot(State(state.clone()), user, path).await?,
        _ => get_admin_reply(State(state.clone()), user, path).await?,
    };
    assert_eq!(response.headers()[header::CACHE_CONTROL], "no-store");
    let bytes = to_bytes(response.into_body(), 64 * 1024).await.unwrap();
    Ok(serde_json::from_slice(&bytes).unwrap())
}

async fn seed_spot(db: &PgPool, id: &str, author: &str, anonymous: bool, visibility: &str) {
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, media_url, media_kind,
             author_id, author_name, is_anonymous, visibility, created_at)
         VALUES ($1, 52, 21, 'caption of ' || $1, '', FALSE, $2, 'image',
                 $3, 'Author Name', $4, $5, NOW())",
    )
    .bind(id)
    .bind(format!("/uploads/{id}.jpg"))
    .bind(author)
    .bind(anonymous)
    .bind(visibility)
    .execute(db)
    .await
    .unwrap();
}

async fn seed_reply(db: &PgPool, id: &str, spot_id: &str, parent: Option<&str>) {
    sqlx::query(
        "INSERT INTO replies (id, spot_id, parent_reply_id, author_id, author_name, body, created_at)
         VALUES ($1, $2, $3, 'replier', 'Replier', 'body of ' || $1, NOW())",
    )
    .bind(id)
    .bind(spot_id)
    .bind(parent)
    .execute(db)
    .await
    .unwrap();
}

async fn seed_handle(db: &PgPool, user_id: &str, handle: &str) {
    seed_user_profile(db, user_id, "Profile Name").await;
    sqlx::query("UPDATE user_profiles SET handle = $2 WHERE user_id = $1")
        .bind(user_id)
        .bind(handle)
        .execute(db)
        .await
        .unwrap();
}

async fn hide(state: &AppState, target_type: &str, target_id: &str) {
    hide_moderation_target(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Json(DirectHideInput {
            target_type: target_type.into(),
            target_id: target_id.into(),
            note: Some("seen in the feed".into()),
            notify_author: None,
            rule: Some("spam".into()),
            legal_basis: None,
        }),
    )
    .await
    .unwrap();
}

#[tokio::test]
async fn content_reads_are_admin_only() {
    let db = PgPoolOptions::new()
        .connect_lazy("postgres://bespotted:test@127.0.0.1:1/test")
        .unwrap();
    let state = test_state(db);
    for kind in ["spot", "reply"] {
        assert!(matches!(
            read(&state, "viewer", kind, "any").await,
            Err(ApiError::Forbidden(_))
        ));
    }
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn operator_reads_a_visible_and_a_followers_only_spot() {
    let db = setup_test_db().await;
    seed_handle(&db, "poster", "poster_handle").await;
    seed_spot(&db, "public-spot", "poster", false, "public").await;
    seed_spot(&db, "followers-spot", "poster", false, "followers").await;
    let state = test_state(db);

    let spot = read(&state, "admin", "spot", "public-spot").await.unwrap();
    assert_eq!(spot["content"], "caption of public-spot");
    assert_eq!(spot["authorId"], "poster");
    assert_eq!(spot["authorHandle"], "poster_handle");
    assert_eq!(spot["authorName"], "Author Name");
    assert_eq!(spot["hidden"], Value::Null);
    assert_eq!(spot["authorRestricted"], false);
    assert!(
        spot["mediaUrl"]
            .as_str()
            .unwrap()
            .starts_with("/uploads/public-spot.jpg?")
    );

    let followers = read(&state, "admin", "spot", "followers-spot")
        .await
        .unwrap();
    assert_eq!(followers["visibility"], "followers");
    assert_eq!(followers["content"], "caption of followers-spot");
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn operator_reads_a_hidden_reply_with_its_ground_and_post() {
    let db = setup_test_db().await;
    seed_spot(&db, "post", "poster", false, "public").await;
    seed_reply(&db, "root", "post", None).await;
    seed_reply(&db, "child", "post", Some("root")).await;
    let state = test_state(db);
    hide(&state, "reply", "root").await;

    let reply = read(&state, "admin", "reply", "child").await.unwrap();
    assert_eq!(reply["content"], "body of child");
    assert_eq!(reply["authorId"], "replier");
    assert_eq!(reply["authorName"], "Replier");
    assert_eq!(reply["parentReplyId"], "root");
    assert_eq!(reply["hidden"]["targetType"], "reply");
    assert_eq!(reply["hidden"]["targetId"], "root");
    assert_eq!(reply["hidden"]["rule"], "spam");
    assert_eq!(reply["hidden"]["reviewerNote"], "seen in the feed");
    assert_eq!(reply["hidden"]["authorNotified"], true);
    assert_eq!(reply["spot"]["id"], "post");
    assert_eq!(reply["spot"]["hidden"], Value::Null);

    hide(&state, "spot", "post").await;
    let spot = read(&state, "admin", "spot", "post").await.unwrap();
    assert_eq!(spot["hidden"]["targetId"], "post");
    assert_eq!(spot["content"], "caption of post");
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn operator_reads_content_of_a_banned_author() {
    let db = setup_test_db().await;
    register_authenticated_account(&db, AUTHOR).await.unwrap();
    seed_spot(&db, "banned-spot", AUTHOR, false, "public").await;
    let mut state = test_state(db);
    state.account_restrictions_solo_operator = true;
    ban_content_author(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Json(DirectBanInput {
            target_type: "spot".into(),
            target_id: "banned-spot".into(),
            reason: "repeated spam".into(),
            note: "seen in the feed".into(),
            kind: None,
            rule: Some("threats_harassment".into()),
            legal_basis: None,
        }),
    )
    .await
    .unwrap();

    let spot = read(&state, "admin", "spot", "banned-spot").await.unwrap();
    assert_eq!(spot["content"], "caption of banned-spot");
    assert_eq!(spot["authorRestricted"], true);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn anonymous_spot_shows_the_author_id_like_the_queues_and_nothing_more() {
    let db = setup_test_db().await;
    seed_handle(&db, AUTHOR, "secret_handle").await;
    seed_spot(&db, "anon-spot", AUTHOR, true, "public").await;
    seed_reply(&db, "reply", "anon-spot", None).await;
    let state = test_state(db);

    let spot = read(&state, "admin", "spot", "anon-spot").await.unwrap();
    assert_eq!(spot["isAnonymous"], true);
    assert_eq!(spot["authorId"], AUTHOR);
    assert_eq!(spot["authorHandle"], Value::Null);
    assert_eq!(spot["authorName"], Value::Null);
    let text = spot.to_string();
    assert!(!text.contains("secret_handle"));
    assert!(!text.contains("Author Name"));
    assert!(!text.contains("Profile Name"));

    let reply = read(&state, "admin", "reply", "reply").await.unwrap();
    assert_eq!(reply["spot"]["authorHandle"], Value::Null);
    assert!(!reply.to_string().contains("secret_handle"));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn unknown_or_deleted_content_is_not_found() {
    let db = setup_test_db().await;
    seed_spot(&db, "gone", "poster", false, "public").await;
    seed_reply(&db, "gone-reply", "gone", None).await;
    let state = test_state(db);
    for (kind, id) in [("spot", "missing"), ("reply", "missing")] {
        assert!(matches!(
            read(&state, "admin", kind, id).await,
            Err(ApiError::NotFound(_))
        ));
    }
    sqlx::query("DELETE FROM spots WHERE id = 'gone'")
        .execute(&state.db)
        .await
        .unwrap();
    for (kind, id) in [("spot", "gone"), ("reply", "gone-reply")] {
        assert!(matches!(
            read(&state, "admin", kind, id).await,
            Err(ApiError::NotFound(_))
        ));
    }
}
