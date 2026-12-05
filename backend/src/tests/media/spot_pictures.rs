use crate::tests::duplicate_submit::*;
use crate::tests::*;
use axum::extract::FromRequest;
use image::{DynamicImage, ImageFormat, Rgb, RgbImage};
use std::io::Cursor;
use std::path::Path as FilePath;

const BOUNDARY: &str = "bespotted-pictures-boundary";

pub(super) fn sized_png(width: u32, height: u32, color: u8) -> Vec<u8> {
    let mut output = Cursor::new(Vec::new());
    DynamicImage::ImageRgb8(RgbImage::from_pixel(width, height, Rgb([color, 40, 90])))
        .write_to(&mut output, ImageFormat::Png)
        .unwrap();
    output.into_inner()
}

/// A post form whose files are all named `media`, each with its own type.
pub(super) async fn picture_form(
    state: &AppState,
    fields: &[(&str, &str)],
    files: &[(&str, &[u8])],
) -> Multipart {
    let mut body = Vec::new();
    for (name, value) in fields {
        body.extend_from_slice(
            format!(
                "--{BOUNDARY}\r\nContent-Disposition: form-data; name=\"{name}\"\r\n\r\n{value}\r\n"
            )
            .as_bytes(),
        );
    }
    for (content_type, bytes) in files {
        body.extend_from_slice(
            format!(
                "--{BOUNDARY}\r\nContent-Disposition: form-data; name=\"media\"; filename=\"f\"\r\nContent-Type: {content_type}\r\n\r\n"
            )
            .as_bytes(),
        );
        body.extend_from_slice(bytes);
        body.extend_from_slice(b"\r\n");
    }
    body.extend_from_slice(format!("--{BOUNDARY}--\r\n").as_bytes());
    let request = Request::builder()
        .method("POST")
        .uri("/api/spots")
        .header(
            header::CONTENT_TYPE,
            format!("multipart/form-data; boundary={BOUNDARY}"),
        )
        .body(Body::from(body))
        .unwrap();
    Multipart::from_request(request, state).await.unwrap()
}

pub(super) async fn post_pictures(
    state: &AppState,
    user: &str,
    caption: &str,
    pictures: &[Vec<u8>],
) -> Result<(StatusCode, Json<Spot>), ApiError> {
    let files: Vec<(&str, &[u8])> = pictures
        .iter()
        .map(|bytes| ("image/png", bytes.as_slice()))
        .collect();
    let form = picture_form(state, &spot_fields(caption, "52.2297"), &files).await;
    create_spot(State(state.clone()), as_user(user), form).await
}

pub(super) fn as_user(user: &str) -> Extension<UserId> {
    Extension(UserId(user.to_owned()))
}

/// The storage key of a signed or raw `/uploads/...` link.
pub(super) fn upload_key(url: &str) -> String {
    url.split('?')
        .next()
        .unwrap()
        .trim_start_matches("/uploads/")
        .to_owned()
}

/// A picture's original and its three copies.
pub(super) fn picture_keys(url: &str) -> Vec<String> {
    let key = upload_key(url);
    let mut keys = vec![key.clone()];
    keys.extend(image_variant_keys(&key));
    keys
}

pub(super) async fn stored(key: &str) -> bool {
    tokio::fs::try_exists(FilePath::new("uploads").join(key))
        .await
        .unwrap()
}

pub(super) async fn remove_all(spot: &Spot) {
    for picture in &spot.pictures {
        remove_uploaded_file(Some(&format!("/uploads/{}", upload_key(&picture.url)))).await;
    }
}

fn expiry(url: &str) -> &str {
    url.split("expires=")
        .nth(1)
        .and_then(|rest| rest.split('&').next())
        .unwrap()
}

fn assert_signed_like_first(spot: &Spot, route: &str) {
    assert_eq!(spot.pictures.len(), 3, "{route}");
    let first = &spot.pictures[0];
    assert_eq!(Some(&first.url), spot.image_url.as_ref(), "{route}");
    assert_eq!(
        Some(&first.medium_url),
        spot.image.image_medium_url.as_ref(),
        "{route}"
    );
    let until = expiry(spot.image_url.as_deref().unwrap());
    for picture in &spot.pictures {
        for link in [
            &picture.url,
            &picture.small_url,
            &picture.thumb_url,
            &picture.medium_url,
        ] {
            assert_eq!(expiry(link), until, "{route}: {link}");
        }
    }
}

fn any_query() -> Query<SpotQuery> {
    Query(serde_json::from_value(serde_json::json!({})).unwrap())
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn several_pictures_keep_their_order_and_the_old_fields_name_the_first() {
    let state = spot_state(&["author"]).await;
    let pictures = vec![
        sized_png(30, 20, 1),
        sized_png(20, 40, 2),
        sized_png(50, 10, 3),
    ];

    let (status, Json(spot)) = post_pictures(&state, "author", "Trzy zdjęcia", &pictures)
        .await
        .unwrap();

    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(spot.media_kind.as_deref(), Some("image"));
    assert_eq!(spot.media_url, spot.image_url);
    assert_eq!(
        (spot.image.image_width, spot.image.image_height),
        (Some(30), Some(20))
    );
    let sizes: Vec<(Option<i32>, Option<i32>)> = spot
        .pictures
        .iter()
        .map(|picture| (picture.width, picture.height))
        .collect();
    assert_eq!(
        sizes,
        vec![
            (Some(30), Some(20)),
            (Some(20), Some(40)),
            (Some(50), Some(10))
        ]
    );
    assert_eq!(
        Some(&spot.pictures[0].small_url),
        spot.image.image_small_url.as_ref()
    );
    for picture in &spot.pictures {
        for key in picture_keys(&picture.url) {
            assert!(stored(&key).await, "{key} must be stored");
        }
    }
    let stored_list: Value = sqlx::query_scalar("SELECT extra_pictures FROM spots WHERE id = $1")
        .bind(&spot.id)
        .fetch_one(&state.db)
        .await
        .unwrap();
    let urls: Vec<String> = stored_list
        .as_array()
        .unwrap()
        .iter()
        .map(|item| format!("/uploads/{}", upload_key(item["url"].as_str().unwrap())))
        .collect();
    assert_eq!(
        urls,
        vec![
            format!("/uploads/{}", upload_key(&spot.pictures[1].url)),
            format!("/uploads/{}", upload_key(&spot.pictures[2].url)),
        ]
    );

    // A second read goes through the card cache and the same signer.
    let Json(again) = get_spot(
        State(state.clone()),
        as_user("author"),
        Path(spot.id.clone()),
    )
    .await
    .unwrap();
    assert_eq!(again.pictures, spot.pictures);

    let keys: Vec<String> = spot
        .pictures
        .iter()
        .flat_map(|picture| picture_keys(&picture.url))
        .collect();
    let deleted = delete_spot(
        State(state.clone()),
        as_user("author"),
        Path(spot.id.clone()),
    )
    .await
    .unwrap();
    assert_eq!(deleted, StatusCode::NO_CONTENT);
    for key in keys {
        assert!(!stored(&key).await, "{key} must be removed with the post");
    }
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_fifth_picture_or_a_video_among_pictures_is_refused_before_any_work() {
    let state = spot_state(&["author"]).await;
    let five: Vec<Vec<u8>> = (0..5).map(|color| sized_png(4, 4, color)).collect();
    let result = post_pictures(&state, "author", "Pięć zdjęć", &five).await;
    assert!(matches!(result, Err(ApiError::BadRequest(_))));

    let picture = sized_png(4, 4, 9);
    let video = b"\x00\x00\x00\x18ftypmp42not-really-a-video".to_vec();
    let form = picture_form(
        &state,
        &spot_fields("Film i zdjęcie", "52.2297"),
        &[("image/png", &picture), ("video/mp4", &video)],
    )
    .await;
    let mixed = create_spot(State(state.clone()), as_user("author"), form).await;
    assert!(matches!(mixed, Err(ApiError::BadRequest(message)) if message.contains("Film")));

    assert_eq!(count(&state.db, "SELECT COUNT(*) FROM spots").await, 0);
    assert_eq!(
        count(
            &state.db,
            "SELECT COUNT(*) FROM rate_limit_events WHERE action = 'spot_create'"
        )
        .await,
        0,
        "a refused form spends no create slot"
    );
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_post_with_several_pictures_spends_one_create_slot() {
    let state = spot_state(&["author"]).await;
    let pictures: Vec<Vec<u8>> = (10..14).map(|color| sized_png(4, 4, color)).collect();
    let (_, Json(spot)) = post_pictures(&state, "author", "Cztery", &pictures)
        .await
        .unwrap();
    assert_eq!(spot.pictures.len(), 4);
    assert_eq!(
        count(
            &state.db,
            "SELECT COUNT(*) FROM rate_limit_events WHERE action = 'spot_create'"
        )
        .await,
        1
    );
    remove_all(&spot).await;
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn pictures_are_signed_like_the_first_on_every_route_and_hidden_where_it_is() {
    let state = spot_state(&["author", "viewer"]).await;
    let pictures: Vec<Vec<u8>> = (20..23).map(|color| sized_png(6, 4, color)).collect();
    let (_, Json(public)) = post_pictures(&state, "author", "Publiczny", &pictures)
        .await
        .unwrap();
    let id = public.id.clone();

    let viewer_list = list_spots(State(state.clone()), as_user("viewer"), any_query())
        .await
        .unwrap()
        .0;
    let guest_list = list_public_spots(State(state.clone()), any_query())
        .await
        .unwrap()
        .0;
    let profile = list_user_spots(
        State(state.clone()),
        as_user("viewer"),
        Path("author".into()),
        any_query(),
    )
    .await
    .unwrap()
    .0;
    let guest_profile =
        list_public_user_spots(State(state.clone()), Path("author".into()), any_query())
            .await
            .unwrap()
            .0;
    let one = get_spot(State(state.clone()), as_user("viewer"), Path(id.clone()))
        .await
        .unwrap()
        .0;
    let guest_one = get_public_spot(State(state.clone()), Path(id.clone()))
        .await
        .unwrap()
        .0;
    for (route, spots) in [
        ("list", viewer_list),
        ("public list", guest_list),
        ("profile", profile),
        ("public profile", guest_profile),
        ("one", vec![one]),
        ("public one", vec![guest_one]),
    ] {
        let spot = spots.iter().find(|spot| spot.id == id).expect(route);
        assert_signed_like_first(spot, route);
    }

    // Followers only: a guest and a stranger get no post, so no picture link.
    sqlx::query("UPDATE spots SET visibility = 'followers' WHERE id = $1")
        .bind(&id)
        .execute(&state.db)
        .await
        .unwrap();
    clear_spot_cards(&state).await;
    clear_response_cache(&state).await;
    assert!(
        get_public_spot(State(state.clone()), Path(id.clone()))
            .await
            .is_err()
    );
    assert!(
        get_spot(State(state.clone()), as_user("viewer"), Path(id.clone()))
            .await
            .is_err()
    );
    let guest_list = list_public_spots(State(state.clone()), any_query())
        .await
        .unwrap()
        .0;
    assert!(guest_list.iter().all(|spot| spot.id != id));
    remove_all(&public).await;
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn a_video_or_a_text_post_has_no_pictures_and_one_photo_has_one() {
    let state = spot_state(&["author"]).await;
    let (_, Json(text)) = submit_spot(&state, "author", &spot_fields("Tekst", "52.1"), None)
        .await
        .unwrap();
    assert!(text.pictures.is_empty());
    let photo = sized_png(8, 6, 30);
    let (_, Json(single)) = submit_spot(
        &state,
        "author",
        &spot_fields("Jedno", "52.2"),
        Some(&photo),
    )
    .await
    .unwrap();
    assert_eq!(single.pictures.len(), 1);
    assert_eq!(Some(&single.pictures[0].url), single.image_url.as_ref());
    remove_all(&single).await;
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn map_points_keep_one_small_picture_the_first() {
    let state = spot_state(&["author", "viewer"]).await;
    let pictures: Vec<Vec<u8>> = (40..42).map(|color| sized_png(6, 6, color)).collect();
    let (_, Json(spot)) = post_pictures(&state, "author", "Na mapie", &pictures)
        .await
        .unwrap();
    let query: SpotPointsQuery = serde_json::from_value(serde_json::json!({
        "west": 20.9, "south": 52.1, "east": 21.1, "north": 52.3
    }))
    .unwrap();
    let points = load_spot_points(&state, "viewer", query).await.unwrap();
    let point = points
        .points
        .iter()
        .find(|point| point.id == spot.id)
        .unwrap();
    assert_eq!(point.picture.as_ref(), Some(&spot.pictures[0].small_url));
    remove_all(&spot).await;
}
