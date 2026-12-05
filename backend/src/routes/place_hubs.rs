use crate::*;
use axum::http::HeaderValue;

// A handful of rows in practice; the cap keeps the public list small.
pub(crate) const MAX_PLACE_HUB_OVERRIDES: i64 = 200;
const MAX_NAME_CHARS: usize = 80;
const MAX_SOURCE_NAME_CHARS: usize = 120;
const MIN_RADIUS_METERS: i32 = 30;
const MAX_RADIUS_METERS: i32 = 1000;
const PUBLIC_CACHE_CONTROL: &str = "public, max-age=60";
const COLUMNS: &str = "id, kind, name, source_name, latitude, longitude, radius_meters, updated_at";

#[derive(Debug, FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PlaceHubOverride {
    pub(crate) id: String,
    pub(crate) kind: String,
    pub(crate) name: Option<String>,
    pub(crate) source_name: Option<String>,
    pub(crate) latitude: f64,
    pub(crate) longitude: f64,
    pub(crate) radius_meters: Option<i32>,
    pub(crate) updated_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct NewPlaceHubOverride {
    pub(crate) kind: String,
    pub(crate) name: Option<String>,
    pub(crate) source_name: Option<String>,
    pub(crate) latitude: f64,
    pub(crate) longitude: f64,
    pub(crate) radius_meters: Option<i32>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PlaceHubOverrideChange {
    pub(crate) name: Option<String>,
    pub(crate) latitude: Option<f64>,
    pub(crate) longitude: Option<f64>,
    pub(crate) radius_meters: Option<i32>,
}

pub(crate) fn place_hub_admin_router() -> Router<AppState> {
    Router::new()
        .route("/api/admin/place-hubs", post(create_place_hub_override))
        .route(
            "/api/admin/place-hubs/{id}",
            patch(update_place_hub_override).delete(delete_place_hub_override),
        )
}

pub(crate) async fn list_place_hub_overrides(
    State(state): State<AppState>,
) -> Result<Response, ApiError> {
    let rows = sqlx::query_as::<_, PlaceHubOverride>(&format!(
        "SELECT {COLUMNS} FROM place_hub_overrides ORDER BY created_at, id LIMIT $1"
    ))
    .bind(MAX_PLACE_HUB_OVERRIDES)
    .fetch_all(&state.db)
    .await
    .map_err(ApiError::internal)?;
    let mut response = Json(rows).into_response();
    response.headers_mut().insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static(PUBLIC_CACHE_CONTROL),
    );
    Ok(response)
}

pub(crate) async fn create_place_hub_override(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Json(input): Json<NewPlaceHubOverride>,
) -> Result<Response, ApiError> {
    require_admin(&state, &user)?;
    let kind = input.kind.trim();
    let (name, source_name, radius) = match kind {
        "custom" => {
            reject_field(input.source_name.is_some(), "sourceName")?;
            (
                Some(clean_text(input.name.as_deref(), MAX_NAME_CHARS, "name")?),
                None,
                Some(valid_radius(input.radius_meters)?),
            )
        }
        "rename" => {
            reject_field(input.radius_meters.is_some(), "radiusMeters")?;
            (
                Some(clean_text(input.name.as_deref(), MAX_NAME_CHARS, "name")?),
                Some(source_text(input.source_name.as_deref())?),
                None,
            )
        }
        "hidden" => {
            reject_field(input.name.is_some(), "name")?;
            reject_field(input.radius_meters.is_some(), "radiusMeters")?;
            (None, Some(source_text(input.source_name.as_deref())?), None)
        }
        _ => return Err(ApiError::BadRequest("Nieznany rodzaj miejsca.".into())),
    };
    let (latitude, longitude) = valid_point(input.latitude, input.longitude)?;
    let row = sqlx::query_as::<_, PlaceHubOverride>(&format!(
        "INSERT INTO place_hub_overrides
            (id, kind, name, source_name, latitude, longitude, radius_meters, created_by)
         SELECT $1, $2, $3, $4, $5, $6, $7, $8
         WHERE (SELECT COUNT(*) FROM place_hub_overrides) < $9
         RETURNING {COLUMNS}"
    ))
    .bind(Uuid::new_v4().to_string())
    .bind(kind)
    .bind(name)
    .bind(source_name)
    .bind(latitude)
    .bind(longitude)
    .bind(radius)
    .bind(&user.0)
    .bind(MAX_PLACE_HUB_OVERRIDES)
    .fetch_optional(&state.db)
    .await
    .map_err(ApiError::internal)?
    .ok_or_else(|| ApiError::Conflict("Osiągnięto limit miejsc.".into()))?;
    Ok((StatusCode::CREATED, no_store(row)).into_response())
}

pub(crate) async fn update_place_hub_override(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(id): Path<String>,
    Json(input): Json<PlaceHubOverrideChange>,
) -> Result<Response, ApiError> {
    require_admin(&state, &user)?;
    let current = sqlx::query_as::<_, PlaceHubOverride>(&format!(
        "SELECT {COLUMNS} FROM place_hub_overrides WHERE id = $1"
    ))
    .bind(&id)
    .fetch_optional(&state.db)
    .await
    .map_err(ApiError::internal)?
    .ok_or_else(|| ApiError::NotFound("Nie znaleziono miejsca.".into()))?;
    let custom = current.kind == "custom";
    reject_field(!custom && input.radius_meters.is_some(), "radiusMeters")?;
    reject_field(current.kind == "hidden" && input.name.is_some(), "name")?;
    let name = match input.name.as_deref() {
        Some(raw) => Some(clean_text(Some(raw), MAX_NAME_CHARS, "name")?),
        None => current.name,
    };
    let radius = match input.radius_meters {
        Some(value) => Some(valid_radius(Some(value))?),
        None => current.radius_meters,
    };
    let (latitude, longitude) = valid_point(
        input.latitude.unwrap_or(current.latitude),
        input.longitude.unwrap_or(current.longitude),
    )?;
    let row = sqlx::query_as::<_, PlaceHubOverride>(&format!(
        "UPDATE place_hub_overrides
         SET name = $2, latitude = $3, longitude = $4, radius_meters = $5, updated_at = NOW()
         WHERE id = $1
         RETURNING {COLUMNS}"
    ))
    .bind(&id)
    .bind(name)
    .bind(latitude)
    .bind(longitude)
    .bind(radius)
    .fetch_optional(&state.db)
    .await
    .map_err(ApiError::internal)?
    .ok_or_else(|| ApiError::NotFound("Nie znaleziono miejsca.".into()))?;
    Ok(no_store(row))
}

pub(crate) async fn delete_place_hub_override(
    State(state): State<AppState>,
    Extension(user): Extension<UserId>,
    Path(id): Path<String>,
) -> Result<StatusCode, ApiError> {
    require_admin(&state, &user)?;
    let deleted = sqlx::query("DELETE FROM place_hub_overrides WHERE id = $1")
        .bind(&id)
        .execute(&state.db)
        .await
        .map_err(ApiError::internal)?
        .rows_affected();
    if deleted == 0 {
        return Err(ApiError::NotFound("Nie znaleziono miejsca.".into()));
    }
    Ok(StatusCode::NO_CONTENT)
}

fn reject_field(present: bool, field: &str) -> Result<(), ApiError> {
    if present {
        return Err(ApiError::BadRequest(format!(
            "Pole {field} nie pasuje do tego rodzaju miejsca."
        )));
    }
    Ok(())
}

fn clean_text(raw: Option<&str>, max_chars: usize, field: &str) -> Result<String, ApiError> {
    let value = raw.unwrap_or_default().trim();
    if value.is_empty() || value.chars().count() > max_chars || value.chars().any(char::is_control)
    {
        return Err(ApiError::BadRequest(format!(
            "Pole {field} musi mieć od 1 do {max_chars} znaków, bez znaków sterujących."
        )));
    }
    Ok(value.to_owned())
}

fn source_text(raw: Option<&str>) -> Result<String, ApiError> {
    clean_text(raw, MAX_SOURCE_NAME_CHARS, "sourceName")
}

fn valid_radius(value: Option<i32>) -> Result<i32, ApiError> {
    value
        .filter(|radius| (MIN_RADIUS_METERS..=MAX_RADIUS_METERS).contains(radius))
        .ok_or_else(|| {
            ApiError::BadRequest(format!(
                "Promień musi mieć od {MIN_RADIUS_METERS} do {MAX_RADIUS_METERS} m."
            ))
        })
}

fn valid_point(latitude: f64, longitude: f64) -> Result<(f64, f64), ApiError> {
    if latitude.is_finite()
        && longitude.is_finite()
        && (-90.0..=90.0).contains(&latitude)
        && (-180.0..=180.0).contains(&longitude)
    {
        Ok((latitude, longitude))
    } else {
        Err(ApiError::BadRequest("Nieprawidłowe współrzędne.".into()))
    }
}

fn no_store(value: impl Serialize) -> Response {
    let mut response = Json(value).into_response();
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response
}
