use super::*;
use image::{DynamicImage, ImageFormat};
use std::io::Cursor;

fn encoded_image(format: ImageFormat) -> Vec<u8> {
    let mut output = Cursor::new(Vec::new());
    DynamicImage::new_rgb8(2, 2)
        .write_to(&mut output, format)
        .unwrap();
    output.into_inner()
}

#[test]
fn validate_image_upload_accepts_supported_signatures() {
    let jpeg = validate_image_upload("image/jpeg", encoded_image(ImageFormat::Jpeg));
    let png = validate_image_upload("image/png; charset=binary", encoded_image(ImageFormat::Png));
    let webp = validate_image_upload("image/webp", encoded_image(ImageFormat::WebP));

    assert!(jpeg.is_ok());
    assert!(png.is_ok());
    assert!(webp.is_ok());
}

#[test]
fn validate_image_upload_rejects_mismatched_or_unsupported_content() {
    let disguised = validate_image_upload("image/jpeg", b"not a jpeg".to_vec());
    let svg = validate_image_upload("image/svg+xml", b"<svg/>".to_vec());
    let empty = validate_image_upload("image/png", Vec::new());

    assert!(matches!(disguised, Err(ApiError::BadRequest(_))));
    assert!(matches!(svg, Err(ApiError::BadRequest(_))));
    assert!(matches!(empty, Err(ApiError::BadRequest(_))));
}

#[test]
fn validate_image_upload_rejects_oversized_content() {
    let result = validate_image_upload(
        "image/jpeg",
        vec![0xff; MAX_IMAGE_UPLOAD_BYTES.saturating_add(1)],
    );

    assert!(matches!(result, Err(ApiError::BadRequest(_))));
}

fn jpeg_with_orientation_and_private_metadata() -> Vec<u8> {
    let mut jpeg = encoded_image_with_dimensions(ImageFormat::Jpeg, 4, 2);
    let mut exif = vec![
        b'E', b'x', b'i', b'f', 0, 0, b'I', b'I', 42, 0, 8, 0, 0, 0, 1, 0, 0x12, 0x01, 3, 0, 1, 0,
        0, 0, 6, 0, 0, 0, 0, 0, 0, 0,
    ];
    exif.extend_from_slice(b"GPS=52.0,21.0;XMP=private");
    let segment_length = u16::try_from(exif.len() + 2).unwrap();
    let mut output = Vec::with_capacity(jpeg.len() + exif.len() + 4);
    output.extend_from_slice(&jpeg[..2]);
    output.extend_from_slice(&[0xff, 0xe1]);
    output.extend_from_slice(&segment_length.to_be_bytes());
    output.append(&mut exif);
    output.extend_from_slice(&jpeg.split_off(2));
    output
}

fn encoded_image_with_dimensions(format: ImageFormat, width: u32, height: u32) -> Vec<u8> {
    let mut output = Cursor::new(Vec::new());
    DynamicImage::new_rgb8(width, height)
        .write_to(&mut output, format)
        .unwrap();
    output.into_inner()
}

#[tokio::test]
async fn image_is_oriented_resized_and_reencoded_without_metadata() {
    let upload = validate_image_upload("image/jpeg", jpeg_with_orientation_and_private_metadata())
        .expect("oriented JPEG should be accepted");
    assert_eq!(upload.mime(), "image/jpeg");
    let url = store_image_upload(upload, None).await.unwrap();
    assert!(url.ends_with(".jpg"));
    let bytes = tokio::fs::read(url.trim_start_matches('/')).await.unwrap();
    assert!(bytes.starts_with(&[0xff, 0xd8, 0xff]));
    assert!(!bytes.windows(4).any(|window| window == b"Exif"));
    assert!(!bytes.windows(3).any(|window| window == b"GPS"));
    assert!(!bytes.windows(3).any(|window| window == b"XMP"));
    let dimensions = image::ImageReader::new(Cursor::new(&bytes))
        .with_guessed_format()
        .unwrap()
        .into_dimensions()
        .unwrap();
    assert_eq!(dimensions, (2, 4));
    remove_uploaded_file(Some(&url)).await;

    let large = validate_image_upload(
        "image/png",
        encoded_image_with_dimensions(ImageFormat::Png, 3_000, 4),
    )
    .unwrap();
    let large_url = store_image_upload(large, None).await.unwrap();
    let large_bytes = tokio::fs::read(large_url.trim_start_matches('/'))
        .await
        .unwrap();
    let (width, height) = image::ImageReader::new(Cursor::new(large_bytes))
        .with_guessed_format()
        .unwrap()
        .into_dimensions()
        .unwrap();
    assert_eq!(width, 2_048);
    assert!(height <= 2_048);
    remove_uploaded_file(Some(&large_url)).await;
}

#[tokio::test]
async fn image_processing_runs_while_a_slot_is_free() {
    let semaphore = Arc::new(Semaphore::new(1));
    let upload = process_image_upload(
        &semaphore,
        "image/png".into(),
        encoded_image(ImageFormat::Png),
    )
    .await;

    assert!(upload.is_ok());
    assert_eq!(semaphore.available_permits(), 1);
}

#[tokio::test]
async fn image_processing_answers_429_when_every_slot_stays_busy() {
    let semaphore = Arc::new(Semaphore::new(1));
    let _held = semaphore.clone().acquire_owned().await.unwrap();

    let result = process_image_upload_within(
        &semaphore,
        StdDuration::from_millis(20),
        "image/png".into(),
        encoded_image(ImageFormat::Png),
    )
    .await;

    assert!(matches!(result, Err(ApiError::TooManyRequests(_))));
}
