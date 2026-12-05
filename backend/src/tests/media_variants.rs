use super::*;
use axum::{
    body::to_bytes,
    http::{HeaderMap, Method},
};
use image::{DynamicImage, ImageFormat, Rgb, RgbImage};
use std::io::Cursor;

pub(super) fn photo(width: u32, height: u32) -> Vec<u8> {
    let mut output = Cursor::new(Vec::new());
    DynamicImage::ImageRgb8(RgbImage::from_fn(width, height, |x, y| {
        Rgb([(x % 251) as u8, (y % 241) as u8, 90])
    }))
    .write_to(&mut output, ImageFormat::Jpeg)
    .unwrap();
    output.into_inner()
}

pub(super) fn stored_size(key: &str) -> (u32, u32) {
    image::ImageReader::open(format!("uploads/{key}"))
        .unwrap()
        .into_dimensions()
        .unwrap()
}

fn state_without_database() -> AppState {
    test_state(
        PgPoolOptions::new()
            .connect_lazy("postgres://bespotted:test@127.0.0.1:1/test")
            .unwrap(),
    )
}

fn expires_of(url: &str) -> &str {
    url.split("expires=")
        .nth(1)
        .unwrap()
        .split('&')
        .next()
        .unwrap()
}

#[test]
fn only_a_stored_jpeg_has_copies_and_a_copy_names_its_original() {
    assert_eq!(
        image_variant_path("/uploads/media/a-thumbnail.jpg", ImageVariant::Thumb).as_deref(),
        Some("/uploads/media/a-thumbnail.thumb.jpg")
    );
    assert_eq!(
        image_variant_keys("avatars/b.jpg"),
        [
            "avatars/b.medium.jpg",
            "avatars/b.thumb.jpg",
            "avatars/b.small.jpg",
            "avatars/b.pin.jpg"
        ]
    );
    assert_eq!(
        original_for_variant("avatars/b.small.jpg").as_deref(),
        Some("avatars/b.jpg")
    );
    assert_eq!(original_for_variant("avatars/b.jpg"), None);
    assert_eq!(
        image_variant_path("avatars/b.small.jpg", ImageVariant::Thumb),
        None
    );
    assert_eq!(image_variant_path("legacy.png", ImageVariant::Thumb), None);
    assert_eq!(image_variant_path("media/c.mp4", ImageVariant::Thumb), None);
    assert_eq!(original_for_variant("dir/.thumb.jpg"), None);
    assert_eq!(
        original_for_variant("media/p.pin.jpg").as_deref(),
        Some("media/p.jpg")
    );
}

#[test]
fn sizes_fit_their_box_and_never_enlarge() {
    assert_eq!(ImageVariant::Small.size_for(2048, 1536), (213, 160));
    assert_eq!(ImageVariant::Small.size_for(512, 512), (160, 160));
    assert_eq!(ImageVariant::Thumb.size_for(1536, 2048), (240, 320));
    assert_eq!(ImageVariant::Medium.size_for(2048, 1024), (1080, 540));
    assert_eq!(ImageVariant::Medium.size_for(1536, 2048), (1080, 1440));
    assert_eq!(ImageVariant::Medium.size_for(683, 2048), (480, 1440));
    assert_eq!(ImageVariant::Medium.size_for(800, 600), (800, 600));
    assert_eq!(ImageVariant::Small.size_for(2048, 100), (2048, 100));
    assert_eq!(ImageVariant::Pin.size_for(2048, 1536), (96, 96));
    assert_eq!(ImageVariant::Pin.size_for(40, 300), (40, 40));
}

#[test]
fn a_pin_copy_is_the_middle_square() {
    let wide = RgbImage::from_fn(300, 100, |x, _| {
        if (100..200).contains(&x) {
            Rgb([200, 30, 30])
        } else {
            Rgb([20, 20, 220])
        }
    });
    let files = render_image_variants(&wide).unwrap();
    let pin = files
        .iter()
        .find(|file| file.variant == ImageVariant::Pin)
        .unwrap();
    let decoded = image::load_from_memory(&pin.bytes).unwrap().to_rgb8();
    assert_eq!(decoded.dimensions(), (96, 96));
    for (x, y) in [(2, 2), (93, 2), (2, 93), (93, 93), (48, 48)] {
        let [red, _, blue] = decoded.get_pixel(x, y).0;
        assert!(red > 150 && blue < 100, "{x},{y} is outside the middle");
    }
}

#[tokio::test]
async fn an_upload_stores_its_copies_and_removing_it_removes_them() {
    let upload = process_image_upload(
        &Arc::new(Semaphore::new(1)),
        "image/jpeg".into(),
        photo(1600, 1200),
    )
    .await
    .unwrap();
    assert_eq!(upload.dimensions(), (1600, 1200));
    let url = store_image_upload(upload, Some("avatars")).await.unwrap();
    let key = url.strip_prefix("/uploads/").unwrap();
    let copies = image_variant_keys(key);
    let sizes: Vec<_> = copies.iter().map(|copy| stored_size(copy)).collect();
    assert_eq!(sizes, [(1080, 810), (320, 240), (213, 160), (96, 96)]);

    remove_uploaded_file(Some(&url)).await;
    for copy in copies.iter().chain([key.to_owned()].iter()) {
        assert!(
            !tokio::fs::try_exists(format!("uploads/{copy}"))
                .await
                .unwrap()
        );
    }
}

async fn serve_copy(state: AppState, original: &str, copy: &str) -> axum::body::Bytes {
    let signed = sign_image_variant(
        &state.media_url_signer,
        Some(original),
        ImageVariant::Thumb,
        None,
    )
    .unwrap();
    assert!(signed.starts_with(&format!("/uploads/{copy}?expires=")));
    let query = signed.split_once('?').unwrap().1;
    let (expires, signature) = query.split_once("&signature=").unwrap();
    let response = serve_signed_media(
        State(state),
        Path(copy.to_owned()),
        Query(SignedMediaQuery {
            expires: Some(expires.trim_start_matches("expires=").to_owned()),
            signature: Some(signature.to_owned()),
        }),
        Method::GET,
        HeaderMap::new(),
    )
    .await;
    assert_eq!(response.status(), StatusCode::OK);
    to_bytes(response.into_body(), 64).await.unwrap()
}

#[tokio::test]
async fn a_copy_link_serves_the_copy_or_else_its_original() {
    let state = state_without_database();
    let stem = format!("test-{}", Uuid::new_v4());
    tokio::fs::create_dir_all("uploads").await.unwrap();
    tokio::fs::write(format!("uploads/{stem}.jpg"), b"original")
        .await
        .unwrap();
    let copy = format!("{stem}.thumb.jpg");
    let original = format!("/uploads/{stem}.jpg");

    assert_eq!(
        serve_copy(state.clone(), &original, &copy).await.as_ref(),
        b"original"
    );
    tokio::fs::write(format!("uploads/{copy}"), b"copy")
        .await
        .unwrap();
    assert_eq!(serve_copy(state, &original, &copy).await.as_ref(), b"copy");
    remove_uploaded_file(Some(&original)).await;
    assert!(
        !tokio::fs::try_exists(format!("uploads/{copy}"))
            .await
            .unwrap()
    );
}

#[tokio::test]
async fn a_missing_pin_copy_is_not_answered_with_its_original() {
    let state = state_without_database();
    let stem = format!("test-{}", Uuid::new_v4());
    tokio::fs::create_dir_all("uploads").await.unwrap();
    tokio::fs::write(format!("uploads/{stem}.jpg"), b"original")
        .await
        .unwrap();
    let original = format!("/uploads/{stem}.jpg");
    let signed = sign_image_variant(
        &state.media_url_signer,
        Some(&original),
        ImageVariant::Pin,
        None,
    )
    .unwrap();
    let query = signed.split_once('?').unwrap().1;
    let (expires, signature) = query.split_once("&signature=").unwrap();
    let response = serve_signed_media(
        State(state),
        Path(format!("{stem}.pin.jpg")),
        Query(SignedMediaQuery {
            expires: Some(expires.trim_start_matches("expires=").to_owned()),
            signature: Some(signature.to_owned()),
        }),
        Method::GET,
        HeaderMap::new(),
    )
    .await;
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
    remove_uploaded_file(Some(&original)).await;
}

#[tokio::test]
async fn copy_links_end_with_their_post_like_the_original() {
    let state = state_without_database();
    let mut spot = super::duplicate_submit::test_spot("sized", "author", Some("/uploads/p.jpg"));
    spot.image_url = Some("/uploads/p.jpg".into());
    spot.author_avatar = Some("https://img.clerk.com/avatar".into());
    spot.expires_at = Utc::now() + ChronoDuration::seconds(90);
    sign_spot_media(&state, &mut spot);

    let image = spot.image_url.as_deref().unwrap();
    let thumb = spot.image.image_thumb_url.as_deref().unwrap();
    let medium = spot.image.image_medium_url.as_deref().unwrap();
    assert!(thumb.starts_with("/uploads/p.thumb.jpg?expires="));
    let small = spot.image.image_small_url.as_deref().unwrap();
    assert!(small.starts_with("/uploads/p.small.jpg?expires="));
    assert!(medium.starts_with("/uploads/p.medium.jpg?expires="));
    assert_eq!(expires_of(thumb), expires_of(image));
    assert_eq!(expires_of(medium), expires_of(image));
    assert_eq!(
        spot.image.author_avatar_small_url.as_deref(),
        Some("https://img.clerk.com/avatar")
    );
    let pin = spot.image.pin_picture_url.as_deref().unwrap();
    assert!(pin.starts_with("/uploads/p.pin.jpg?expires="));
    assert_eq!(expires_of(pin), expires_of(image));

    let mut picture = Some("/uploads/p.jpg".to_owned());
    sign_spot_point_picture(&state, &mut picture, ImageVariant::Small, spot.expires_at);
    let picture = picture.unwrap();
    assert!(picture.starts_with("/uploads/p.small.jpg?expires="));
    assert_eq!(expires_of(&picture), expires_of(image));
}

#[test]
fn a_pin_shows_the_photo_else_the_named_author() {
    let mut spot = super::duplicate_submit::test_spot("pin", "author", None);
    spot.author_avatar = Some("/uploads/avatars/a.jpg".into());
    assert_eq!(
        pin_picture_of(&spot).as_deref(),
        Some("/uploads/avatars/a.jpg")
    );
    spot.image_url = Some("/uploads/media/p.jpg".into());
    assert_eq!(
        pin_picture_of(&spot).as_deref(),
        Some("/uploads/media/p.jpg")
    );
    spot.image_url = None;
    spot.is_anonymous = true;
    assert_eq!(pin_picture_of(&spot), None);
}
