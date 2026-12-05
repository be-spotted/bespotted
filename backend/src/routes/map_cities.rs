//! The one list of Polish cities the backend names places by: the operator's
//! content view and the web map's country level both read it. Voivodeship
//! capitals and other big cities, at their GeoNames city points rounded to four
//! decimals. Posts keep only coordinates, so nothing calls a geocoder.

pub(crate) struct MapCity {
    pub(crate) name: &'static str,
    pub(crate) latitude: f64,
    pub(crate) longitude: f64,
}

const fn city(name: &'static str, latitude: f64, longitude: f64) -> MapCity {
    MapCity {
        name,
        latitude,
        longitude,
    }
}

pub(crate) const MAP_CITIES: &[MapCity] = &[
    city("Warszawa", 52.2297, 21.0122),
    city("Kraków", 50.0647, 19.9450),
    city("Wrocław", 51.1079, 17.0385),
    city("Łódź", 51.7592, 19.4560),
    city("Poznań", 52.4064, 16.9252),
    city("Gdańsk", 54.3520, 18.6466),
    city("Gdynia", 54.5189, 18.5305),
    city("Szczecin", 53.4285, 14.5528),
    city("Bydgoszcz", 53.1235, 18.0084),
    city("Lublin", 51.2465, 22.5684),
    city("Białystok", 53.1325, 23.1688),
    city("Katowice", 50.2649, 19.0238),
    city("Gliwice", 50.2945, 18.6714),
    city("Częstochowa", 50.8118, 19.1203),
    city("Dąbrowa Górnicza", 50.3217, 19.1949),
    city("Radom", 51.4027, 21.1471),
    city("Toruń", 53.0138, 18.5984),
    city("Kielce", 50.8661, 20.6286),
    city("Rzeszów", 50.0412, 21.9991),
    city("Olsztyn", 53.7784, 20.4801),
    city("Opole", 50.6751, 17.9213),
    city("Zielona Góra", 51.9356, 15.5062),
    city("Gorzów Wielkopolski", 52.7368, 15.2288),
    city("Legnica", 51.2070, 16.1553),
    city("Wałbrzych", 50.7714, 16.2843),
    city("Jelenia Góra", 50.9044, 15.7194),
    city("Koszalin", 54.1944, 16.1722),
    city("Słupsk", 54.4641, 17.0287),
    city("Bielsko-Biała", 49.8224, 19.0469),
    city("Rybnik", 50.0971, 18.5463),
    city("Tarnów", 50.0121, 20.9858),
    city("Płock", 52.5463, 19.7065),
    city("Elbląg", 54.1522, 19.4088),
    city("Kalisz", 51.7611, 18.0910),
];

/// `cities(name, lat, lng)` for a WITH clause.
pub(crate) fn cities_cte() -> String {
    let rows: Vec<String> = MAP_CITIES
        .iter()
        .map(|city| {
            format!(
                "('{}', {:.4}::float8, {:.4}::float8)",
                city.name.replace('\'', "''"),
                city.latitude,
                city.longitude
            )
        })
        .collect();
    format!("cities(name, lat, lng) AS (VALUES {})", rows.join(", "))
}

/// Kilometres between two points in SQL, flat at city scale.
pub(crate) fn distance_km_sql(lat: &str, lng: &str, other_lat: &str, other_lng: &str) -> String {
    format!(
        "sqrt(power(({lat} - {other_lat}) * 111.32, 2)
            + power(({lng} - {other_lng}) * 111.32 * cos(radians({other_lat})), 2))"
    )
}
