use super::*;
use axum::{body::to_bytes, http::HeaderMap};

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
async fn public_read_exposes_only_public_visible_content() {
    let db = setup_test_db().await;
    let state = test_state(db);
    register_authenticated_account(&state.db, "author")
        .await
        .unwrap();
    seed_user_profile(&state.db, "author", "Public Author").await;
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup,
             author_id, author_name, created_at, visibility)
         VALUES
            ('public-spot', 52, 21, 'Public', '', FALSE, 'author', 'Author', NOW(), 'public'),
            ('followers-spot', 52, 21, 'Private', '', FALSE, 'author', 'Author', NOW(), 'followers')",
    )
    .execute(&state.db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO replies
            (id, spot_id, author_id, author_name, body, created_at)
         VALUES ('public-reply', 'public-spot', 'author', 'Author', 'Visible', NOW())",
    )
    .execute(&state.db)
    .await
    .unwrap();

    let spots = list_public_spots(State(state.clone()), public_spot_query())
        .await
        .unwrap()
        .0;
    assert_eq!(spots.len(), 1);
    assert_eq!(spots[0].id, "public-spot");
    assert!(!spots[0].mine);

    let exact = get_public_spot(State(state.clone()), Path("public-spot".into()))
        .await
        .unwrap()
        .0;
    assert_eq!(exact.id, "public-spot");
    assert!(!exact.mine);

    let private = get_public_spot(State(state.clone()), Path("followers-spot".into())).await;
    assert!(matches!(private, Err(ApiError::NotFound(_))));

    let replies = list_public_replies(
        State(state.clone()),
        Path("public-spot".into()),
        Query(ReplyQuery {
            limit: None,
            cursor_after: None,
            cursor_id: None,
        }),
    )
    .await
    .unwrap()
    .0;
    assert_eq!(replies.len(), 1);
    assert_eq!(replies[0].id, "public-reply");

    let hidden = list_public_replies(
        State(state),
        Path("followers-spot".into()),
        Query(ReplyQuery {
            limit: None,
            cursor_after: None,
            cursor_id: None,
        }),
    )
    .await;
    assert!(matches!(hidden, Err(ApiError::NotFound(_))));
}

const ORIGIN: &str = "https://app.be-spotted.org";

async fn share_page(state: &AppState, id: &str) -> (StatusCode, HeaderMap, String) {
    let response = get_spot_share_preview(State(state.clone()), Path(id.to_owned()))
        .await
        .unwrap();
    let status = response.status();
    let headers = response.headers().clone();
    let bytes = to_bytes(response.into_body(), 64 * 1024).await.unwrap();
    (status, headers, String::from_utf8(bytes.to_vec()).unwrap())
}

#[test]
fn escape_html_escapes_markup_and_quotes() {
    assert_eq!(
        escape_html(r#"<a href="x" title='y'>Tom & Jerry</a>"#),
        "&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;Tom &amp; Jerry&lt;/a&gt;"
    );
    assert_eq!(escape_html("&amp;"), "&amp;amp;");
    assert_eq!(escape_html("zwykły tekst"), "zwykły tekst");
}

#[test]
fn truncate_chars_cuts_on_char_boundaries() {
    assert_eq!(truncate_chars("krótki", 60), "krótki");
    assert_eq!(truncate_chars("żółć żółć", 6), "żółć…");
    assert_eq!(truncate_chars(&"ą".repeat(70), 60).chars().count(), 60);
    assert_eq!(truncate_chars("🙂🙂🙂", 2), "🙂…");
}

#[test]
fn spot_preview_collapses_whitespace_and_falls_back_on_empty_caption() {
    let preview = spot_share_preview(ORIGIN, "abc", "  Kawa\n\n w   parku ");
    assert_eq!(preview.title, "Kawa w parku");
    assert_eq!(preview.url, "https://app.be-spotted.org/spots/abc");

    let empty = spot_share_preview(ORIGIN, "abc", " \n ");
    assert_eq!(empty.title, "Wpis na Bespotted");

    let long = spot_share_preview(ORIGIN, "abc", &"słowo ".repeat(60));
    assert!(long.title.chars().count() <= 60);
    assert!(long.description.chars().count() <= 160);
    assert!(long.title.ends_with('…'));
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn share_preview_shows_only_publicly_readable_spots() {
    let db = setup_test_db().await;
    let state = test_state(db);
    for (id, name) in [("author", "Public Author"), ("gone", "Gone Author")] {
        register_authenticated_account(&state.db, id).await.unwrap();
        seed_user_profile(&state.db, id, name).await;
    }
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup,
             author_id, author_name, created_at, expires_at, visibility)
         VALUES
            ('public-spot', 51.1079, 17.0385, 'Kawa w parku', '', FALSE, 'author', 'Author',
             NOW(), NOW() + INTERVAL '1 day', 'public'),
            ('xss-spot', 51.1079, 17.0385, '\"><script>alert(1)</script> & ''x''', '', FALSE,
             'author', 'Author', NOW(), NOW() + INTERVAL '1 day', 'public'),
            ('followers-spot', 51.1079, 17.0385, 'Tylko dla obserwujących', '', FALSE,
             'author', 'Author', NOW(), NOW() + INTERVAL '1 day', 'followers'),
            ('hidden-spot', 51.1079, 17.0385, 'Ukryty przez moderację', '', FALSE,
             'author', 'Author', NOW(), NOW() + INTERVAL '1 day', 'public'),
            ('expired-spot', 51.1079, 17.0385, 'Stary wpis', '', FALSE,
             'author', 'Author', NOW() - INTERVAL '4 days', NOW() - INTERVAL '1 day', 'public'),
            ('restricted-spot', 51.1079, 17.0385, 'Konto usuwane', '', FALSE,
             'gone', 'Gone', NOW(), NOW() + INTERVAL '1 day', 'public')",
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
    sqlx::query("INSERT INTO account_deletion_requests (user_id) VALUES ('gone')")
        .execute(&state.db)
        .await
        .unwrap();

    let (status, headers, public) = share_page(&state, "public-spot").await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        headers[header::CONTENT_TYPE].to_str().unwrap(),
        "text/html; charset=utf-8"
    );
    assert_eq!(headers[header::CACHE_CONTROL], "no-store");
    assert_eq!(headers["x-robots-tag"], "noindex");
    assert_eq!(headers[header::X_CONTENT_TYPE_OPTIONS], "nosniff");
    assert!(
        headers[header::CONTENT_SECURITY_POLICY]
            .to_str()
            .unwrap()
            .starts_with("default-src 'none'")
    );
    assert!(public.contains(r#"<meta property="og:title" content="Kawa w parku">"#));
    assert!(public.contains(
        r#"<meta property="og:url" content="https://app.be-spotted.org/spots/public-spot">"#
    ));
    assert!(public.contains(
        r#"<meta property="og:image" content="https://app.be-spotted.org/share-card.png">"#
    ));
    assert!(!public.contains("51.1079") && !public.contains("17.0385"));
    assert!(!public.contains("Author"));

    let (_, _, xss) = share_page(&state, "xss-spot").await;
    assert!(!xss.contains("<script>"));
    assert!(xss.contains("&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt; &amp; &#39;x&#39;"));

    let (generic_status, _, generic) = share_page(&state, "missing-spot").await;
    assert_eq!(generic_status, StatusCode::OK);
    assert!(generic.contains(r#"<meta property="og:url" content="https://app.be-spotted.org/">"#));
    for id in [
        "followers-spot",
        "hidden-spot",
        "expired-spot",
        "restricted-spot",
    ] {
        let (status, _, body) = share_page(&state, id).await;
        assert_eq!(status, StatusCode::OK, "{id}");
        assert_eq!(body, generic, "{id}");
    }
}
