use crate::*;

pub(crate) const SPOT_ANONYMOUS_AUTHOR_NAME: &str = "Anonimowy wpis";
// About 110 m. A fixed grid, not random noise: many posts from one place would
// average random noise back to the real position.
const ANONYMOUS_COORDINATE_SCALE: f64 = 1_000.0;

pub(crate) fn round_anonymous_coordinate(value: f64) -> f64 {
    (value * ANONYMOUS_COORDINATE_SCALE).round() / ANONYMOUS_COORDINATE_SCALE
}

pub(crate) fn ensure_anonymous_spot_is_public(
    is_anonymous: bool,
    visibility: &str,
) -> Result<(), ApiError> {
    if is_anonymous && visibility != "public" {
        return Err(ApiError::BadRequest(
            "Anonimowy wpis musi być publiczny.".into(),
        ));
    }
    Ok(())
}

pub(crate) fn anonymize_spot_author(spot: &mut Spot) {
    if !spot.is_anonymous {
        return;
    }
    spot.author_id = String::new();
    spot.author_handle = String::new();
    spot.author_name = SPOT_ANONYMOUS_AUTHOR_NAME.to_owned();
    spot.author_avatar = None;
}
