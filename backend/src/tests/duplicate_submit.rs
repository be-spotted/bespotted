use super::*;

use crate::routes::duplicate_submit::*;

use axum::extract::FromRequest;

use image::{DynamicImage, ImageFormat, Rgb, RgbImage};

use std::io::Cursor;

const BOUNDARY: &str = "bespotted-duplicate-boundary";

pub(super) fn png(color: u8) -> Vec<u8> {
    let mut output = Cursor::new(Vec::new());
    DynamicImage::ImageRgb8(RgbImage::from_pixel(4, 4, Rgb([color, 10, 20])))
        .write_to(&mut output, ImageFormat::Png)
        .unwrap();
    output.into_inner()
}

pub(super) async fn multipart(
    state: &AppState,
    fields: &[(&str, &str)],
    media: Option<&[u8]>,
) -> Multipart {
    let files: Vec<(&str, &[u8])> = media.map(|bytes| ("media", bytes)).into_iter().collect();
    multipart_files(state, fields, &files).await
}

pub(super) async fn multipart_files(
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
    for (name, bytes) in files {
        body.extend_from_slice(
            format!(
                "--{BOUNDARY}\r\nContent-Disposition: form-data; name=\"{name}\"; filename=\"a.png\"\r\nContent-Type: image/png\r\n\r\n"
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

pub(super) fn spot_fields<'a>(caption: &'a str, latitude: &'a str) -> Vec<(&'a str, &'a str)> {
    vec![
        ("latitude", latitude),
        ("longitude", "21.0122"),
        ("caption", caption),
    ]
}

pub(super) async fn submit_spot(
    state: &AppState,
    user: &str,
    fields: &[(&str, &str)],
    media: Option<&[u8]>,
) -> Result<(StatusCode, Json<Spot>), ApiError> {
    let form = multipart(state, fields, media).await;
    create_spot(
        State(state.clone()),
        Extension(UserId(user.to_owned())),
        form,
    )
    .await
}

pub(super) async fn submit_reply(
    state: &AppState,
    user: &str,
    spot_id: &str,
    body: &str,
    parent: Option<&str>,
) -> Result<(StatusCode, Json<Reply>), ApiError> {
    create_reply(
        State(state.clone()),
        Extension(UserId(user.to_owned())),
        Path(spot_id.to_owned()),
        Json(NewReply {
            body: body.to_owned(),
            author_name: "Ignored".to_owned(),
            parent_reply_id: parent.map(str::to_owned),
        }),
    )
    .await
}

pub(super) async fn count(db: &PgPool, sql: &str) -> i64 {
    sqlx::query_scalar(sql).fetch_one(db).await.unwrap()
}

pub(super) async fn spot_state(users: &[&str]) -> AppState {
    let state = test_state(setup_test_db().await);
    for user in users {
        seed_user_profile(&state.db, user, user).await;
        seed_current_legal_acceptance(&state.db, user).await;
    }
    state
}

pub(super) async fn seed_reply_spot(db: &PgPool) {
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup,
             author_id, author_name, created_at)
         VALUES ('reply-spot', 52.0, 21.0, 'Test', '', FALSE, 'creator', 'Creator', NOW())",
    )
    .execute(db)
    .await
    .unwrap();
}

pub(super) async fn backdate(db: &PgPool, table: &str, interval: &str) {
    sqlx::query(&format!(
        "UPDATE {table} SET created_at = NOW() - INTERVAL '{interval}'"
    ))
    .execute(db)
    .await
    .unwrap();
}

#[test]
fn spot_fingerprint_separates_every_identity_field() {
    let base = SpotSubmission {
        latitude: 52.0,
        longitude: 21.0,
        caption: "opis",
        topics: "kawa",
        is_meetup: false,
        meetup_at: None,
        is_anonymous: false,
        ttl_hours: 24,
        visibility: "public",
        media_digest: "",
    };
    let same = SpotSubmission { ..base };
    assert_eq!(base.fingerprint(), same.fingerprint());

    let variants = [
        SpotSubmission {
            latitude: 52.0001,
            ..base
        },
        SpotSubmission {
            longitude: 21.0001,
            ..base
        },
        SpotSubmission {
            caption: "inny",
            ..base
        },
        SpotSubmission {
            topics: "park",
            ..base
        },
        SpotSubmission {
            is_meetup: true,
            ..base
        },
        SpotSubmission {
            meetup_at: Some("18:00"),
            ..base
        },
        SpotSubmission {
            is_anonymous: true,
            ..base
        },
        SpotSubmission {
            ttl_hours: 48,
            ..base
        },
        SpotSubmission {
            visibility: "followers",
            ..base
        },
        SpotSubmission {
            media_digest: "photo-a",
            ..base
        },
    ];
    let mut seen = HashSet::from([base.fingerprint()]);
    for variant in variants {
        assert!(seen.insert(variant.fingerprint()));
    }
    let other_photo = SpotSubmission {
        media_digest: "photo-b",
        ..base
    };
    assert!(seen.insert(other_photo.fingerprint()));
}

pub(super) fn test_spot(id: &str, author: &str, media_url: Option<&str>) -> Spot {
    Spot {
        id: id.into(),
        latitude: 52.0,
        longitude: 21.0,
        caption: "Race".into(),
        topics: String::new(),
        is_meetup: false,
        meetup_at: None,
        meetup_starts_at: None,
        image_url: media_url.map(str::to_owned),
        media_kind: media_url.map(|_| "image".to_owned()),
        media_url: media_url.map(str::to_owned),
        media_mime: media_url.map(|_| "image/jpeg".to_owned()),
        is_anonymous: false,
        author_id: author.into(),
        author_handle: String::new(),
        author_name: "Author".into(),
        author_avatar: None,
        created_at: Utc::now(),
        expires_at: Utc::now() + ChronoDuration::hours(24),
        visibility: "public".into(),
        mine: true,
        likes_count: 0,
        saves_count: 0,
        replies_count: 0,
        liked: false,
        saved: false,
        author_shadowed: false,
        mentions: Default::default(),
        image: Default::default(),
        extra_pictures: Default::default(),
        pictures: Vec::new(),
    }
}

pub(super) fn upload_path(url: &str) -> std::path::PathBuf {
    std::path::Path::new("uploads").join(url.trim_start_matches("/uploads/"))
}
