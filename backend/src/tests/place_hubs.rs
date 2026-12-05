use super::*;
use crate::routes::place_hubs::*;

fn lazy_state() -> AppState {
    test_state(
        PgPoolOptions::new()
            .connect_lazy("postgres://unused")
            .unwrap(),
    )
}

async fn migrated_state() -> AppState {
    let db = setup_isolated_test_db().await;
    run_database_migrations(&db).await.unwrap();
    test_state(db)
}

fn admin() -> Extension<UserId> {
    Extension(UserId("admin".into()))
}

fn custom(name: &str, radius: i32) -> NewPlaceHubOverride {
    NewPlaceHubOverride {
        kind: "custom".into(),
        name: Some(name.into()),
        source_name: None,
        latitude: 51.1079,
        longitude: 17.0601,
        radius_meters: Some(radius),
    }
}

fn automatic(kind: &str, name: Option<&str>, source: &str) -> NewPlaceHubOverride {
    NewPlaceHubOverride {
        kind: kind.into(),
        name: name.map(Into::into),
        source_name: Some(source.into()),
        latitude: 51.11,
        longitude: 17.03,
        radius_meters: None,
    }
}

async fn body_of(response: Response) -> Value {
    let bytes = axum::body::to_bytes(response.into_body(), 256 * 1024)
        .await
        .unwrap();
    serde_json::from_slice(&bytes).unwrap()
}

async fn public_list(state: &AppState) -> (axum::http::HeaderMap, Vec<Value>) {
    let response = list_place_hub_overrides(State(state.clone()))
        .await
        .unwrap();
    let headers = response.headers().clone();
    (headers, body_of(response).await.as_array().unwrap().clone())
}

#[tokio::test]
async fn place_hub_writes_need_an_admin() {
    let state = lazy_state();
    let user = || Extension(UserId("user".into()));
    let created =
        create_place_hub_override(State(state.clone()), user(), Json(custom("Pasaż", 200))).await;
    assert!(matches!(created, Err(ApiError::Forbidden(_))));
    let updated = update_place_hub_override(
        State(state.clone()),
        user(),
        Path("any".into()),
        Json(PlaceHubOverrideChange::default()),
    )
    .await;
    assert!(matches!(updated, Err(ApiError::Forbidden(_))));
    let deleted = delete_place_hub_override(State(state), user(), Path("any".into())).await;
    assert!(matches!(deleted, Err(ApiError::Forbidden(_))));
}

#[tokio::test]
async fn place_hub_input_is_validated_before_any_write() {
    let state = lazy_state();
    let long = custom(&"a".repeat(81), 200);
    let control = custom("Pasaż\u{0007}", 200);
    let blank = custom("   ", 200);
    let small = custom("Pasaż", 29);
    let large = custom("Pasaż", 1001);
    let mut no_radius = custom("Pasaż", 200);
    no_radius.radius_meters = None;
    let mut far = custom("Pasaż", 200);
    far.latitude = 91.0;
    let mut nan = custom("Pasaż", 200);
    nan.longitude = f64::NAN;
    let mut custom_with_source = custom("Pasaż", 200);
    custom_with_source.source_name = Some("Galeria".into());
    let rename_without_source = NewPlaceHubOverride {
        source_name: None,
        ..automatic("rename", Some("Nowa"), "x")
    };
    let rename_with_radius = NewPlaceHubOverride {
        radius_meters: Some(100),
        ..automatic("rename", Some("Nowa"), "Galeria")
    };
    let hidden_with_name = automatic("hidden", Some("Nowa"), "Galeria");
    let unknown = automatic("delete", None, "Galeria");
    for input in [
        long,
        control,
        blank,
        small,
        large,
        no_radius,
        far,
        nan,
        custom_with_source,
        rename_without_source,
        rename_with_radius,
        hidden_with_name,
        unknown,
    ] {
        let kind = input.kind.clone();
        let result = create_place_hub_override(State(state.clone()), admin(), Json(input)).await;
        assert!(
            matches!(result, Err(ApiError::BadRequest(_))),
            "expected a validation error for {kind}"
        );
    }
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn admin_manages_place_hubs_and_the_public_list_follows() {
    let state = migrated_state().await;
    let (headers, rows) = public_list(&state).await;
    assert!(rows.is_empty());
    assert_eq!(headers[header::CACHE_CONTROL], "public, max-age=60");

    let response = create_place_hub_override(
        State(state.clone()),
        admin(),
        Json(custom("  Pasaż Grunwaldzki  ", 250)),
    )
    .await
    .unwrap();
    assert_eq!(response.status(), StatusCode::CREATED);
    assert_eq!(response.headers()[header::CACHE_CONTROL], "no-store");
    let created = body_of(response).await;
    assert_eq!(created["kind"], "custom");
    assert_eq!(created["name"], "Pasaż Grunwaldzki");
    assert_eq!(created["radiusMeters"], 250);
    assert!(created.get("createdBy").is_none());
    let custom_id = created["id"].as_str().unwrap().to_owned();

    let renamed = create_place_hub_override(
        State(state.clone()),
        admin(),
        Json(automatic("rename", Some("Wydział W4"), "Budynek C-3")),
    )
    .await
    .unwrap();
    let renamed = body_of(renamed).await;
    assert_eq!(renamed["sourceName"], "Budynek C-3");
    assert!(renamed["radiusMeters"].is_null());
    let hidden = create_place_hub_override(
        State(state.clone()),
        admin(),
        Json(automatic("hidden", None, "Żabka")),
    )
    .await
    .unwrap();
    let hidden_id = body_of(hidden).await["id"].as_str().unwrap().to_owned();

    let (_, rows) = public_list(&state).await;
    let kinds: Vec<_> = rows.iter().map(|row| row["kind"].clone()).collect();
    assert_eq!(kinds, ["custom", "rename", "hidden"]);

    let patched = update_place_hub_override(
        State(state.clone()),
        admin(),
        Path(custom_id.clone()),
        Json(PlaceHubOverrideChange {
            name: Some("Pasaż".into()),
            latitude: Some(51.1),
            longitude: None,
            radius_meters: Some(400),
        }),
    )
    .await
    .unwrap();
    let patched = body_of(patched).await;
    assert_eq!(patched["name"], "Pasaż");
    assert_eq!(patched["radiusMeters"], 400);
    assert_eq!(patched["latitude"], 51.1);
    assert_eq!(patched["longitude"], 17.0601);

    let renamed_id = renamed["id"].as_str().unwrap().to_owned();
    let radius_on_rename = update_place_hub_override(
        State(state.clone()),
        admin(),
        Path(renamed_id),
        Json(PlaceHubOverrideChange {
            radius_meters: Some(100),
            ..Default::default()
        }),
    )
    .await;
    assert!(matches!(radius_on_rename, Err(ApiError::BadRequest(_))));
    let name_on_hidden = update_place_hub_override(
        State(state.clone()),
        admin(),
        Path(hidden_id.clone()),
        Json(PlaceHubOverrideChange {
            name: Some("Nowa".into()),
            ..Default::default()
        }),
    )
    .await;
    assert!(matches!(name_on_hidden, Err(ApiError::BadRequest(_))));
    let missing = update_place_hub_override(
        State(state.clone()),
        admin(),
        Path("missing".into()),
        Json(PlaceHubOverrideChange::default()),
    )
    .await;
    assert!(matches!(missing, Err(ApiError::NotFound(_))));

    let deleted = delete_place_hub_override(State(state.clone()), admin(), Path(hidden_id.clone()))
        .await
        .unwrap();
    assert_eq!(deleted, StatusCode::NO_CONTENT);
    let again = delete_place_hub_override(State(state.clone()), admin(), Path(hidden_id)).await;
    assert!(matches!(again, Err(ApiError::NotFound(_))));
    let (_, rows) = public_list(&state).await;
    assert_eq!(rows.len(), 2);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn place_hub_list_is_capped() {
    let state = migrated_state().await;
    sqlx::query(
        "INSERT INTO place_hub_overrides (id, kind, source_name, latitude, longitude, created_by)
         SELECT 'row-' || n, 'hidden', 'Miejsce ' || n, 51, 17, 'admin'
         FROM generate_series(1, $1) AS n",
    )
    .bind(MAX_PLACE_HUB_OVERRIDES as i32)
    .execute(&state.db)
    .await
    .unwrap();
    let over =
        create_place_hub_override(State(state.clone()), admin(), Json(custom("Nowe", 100))).await;
    assert!(matches!(over, Err(ApiError::Conflict(_))));
    let (_, rows) = public_list(&state).await;
    assert_eq!(rows.len() as i64, MAX_PLACE_HUB_OVERRIDES);
}
