use super::*;
use crate::routes::spot_cities::*;

fn spot(id: &str, latitude: f64, longitude: f64, minutes_ago: i64) -> PlacedSpot {
    PlacedSpot {
        id: id.into(),
        latitude,
        longitude,
        created_at: DateTime::<Utc>::from_timestamp(1_800_000_000 - minutes_ago * 60, 0).unwrap(),
        is_meetup: false,
        start_day: None,
        mine: false,
    }
}

#[test]
fn posts_count_toward_their_nearest_city_within_reach() {
    let event = |id: &str, start_day: Option<i32>| PlacedSpot {
        is_meetup: true,
        start_day,
        ..spot(id, 51.11, 17.04, 30)
    };
    let counts = count_by_city(vec![
        spot("old", 51.10, 17.03, 60),
        PlacedSpot {
            mine: true,
            ..spot("new", 51.12, 17.05, 1)
        },
        event("today", Some(0)),
        event("this-week", Some(6)),
        event("later", Some(7)),
        event("past", Some(-1)),
        event("text-date", None),
        // Not an event, so its start day counts for nothing.
        PlacedSpot {
            start_day: Some(0),
            ..spot("plain", 51.11, 17.04, 30)
        },
        // Between Gdańsk and Gdynia, a little closer to Gdynia.
        spot("coast", 54.45, 18.57, 5),
        // Madrid: no listed city within reach.
        spot("abroad", 40.4, -3.7, 5),
    ]);

    let names: Vec<&str> = counts.iter().map(|count| count.city.name).collect();
    assert_eq!(names, ["Gdynia", "Wrocław"]);
    let wroclaw = &counts[1];
    assert_eq!(wroclaw.count, 8);
    assert_eq!(wroclaw.events_today, 1);
    assert_eq!(wroclaw.events_week, 2);
    assert_eq!(wroclaw.newest_id, "new");
    assert!(wroclaw.newest_mine);
}

#[test]
fn the_newest_post_of_a_city_breaks_a_time_tie_by_id() {
    let counts = count_by_city(vec![
        spot("b", 51.1, 17.0, 10),
        spot("c", 51.1, 17.0, 10),
        spot("a", 51.1, 17.0, 10),
    ]);
    assert_eq!(counts[0].newest_id, "c");
}
