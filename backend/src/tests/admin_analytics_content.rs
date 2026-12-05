use super::*;
use crate::routes::admin_analytics_content::*;
use crate::routes::admin_audience::AnalyticsRange;
use serde_json::json;

async fn content_state() -> AppState {
    let db = setup_isolated_test_db().await;
    run_database_migrations(&db).await.unwrap();
    test_state(db)
}

async fn report(state: &AppState) -> Value {
    let response = get_content_analytics(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Query(AnalyticsRange { days: Some(7) }),
    )
    .await
    .unwrap();
    assert_eq!(response.headers()[header::CACHE_CONTROL], "no-store");
    let body = axum::body::to_bytes(response.into_body(), 1 << 20)
        .await
        .unwrap();
    serde_json::from_slice(&body).unwrap()
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn the_operator_sees_content_counts_without_the_team() {
    let state = content_state().await;
    for user in ["ola", "piotr", "admin"] {
        seed_current_legal_acceptance(&state.db, user).await;
    }
    sqlx::raw_sql(
        "UPDATE legal_acceptances SET analytics_consent = TRUE WHERE user_id = 'ola';
         INSERT INTO place_hub_overrides (id, kind, name, latitude, longitude, radius_meters, created_by)
         VALUES ('c13', 'custom', 'C-13', 51.1075, 17.0590, 200, 'admin');
         INSERT INTO spots (id, latitude, longitude, caption, topics, is_meetup, is_anonymous,
                            media_kind, author_id, author_name, created_at)
         VALUES
            ('campus', 51.1076, 17.0592, 'Kawa?', 'kawa', FALSE, FALSE, NULL, 'ola', 'Ola',
             NOW() - INTERVAL '2 hours'),
            ('party', 51.1100, 17.0300, 'Impreza', 'impreza', TRUE, TRUE, NULL, 'piotr', 'Piotr',
             NOW() - INTERVAL '3 hours'),
            ('krakow', 50.0600, 19.9400, 'Rynek', 'kawa', FALSE, FALSE, NULL, 'piotr', 'Piotr',
             NOW() - INTERVAL '1 hour'),
            ('sea', 55.5000, 15.0000, 'Morze', '', FALSE, FALSE, NULL, 'ola', 'Ola',
             NOW() - INTERVAL '1 hour'),
            ('team', 51.1076, 17.0592, 'Wydarzenie', 'kawa', TRUE, FALSE, NULL, 'admin', 'Team',
             NOW() - INTERVAL '1 hour'),
            ('old', 51.1076, 17.0592, 'Dawno', 'kawa', FALSE, FALSE, NULL, 'ola', 'Ola',
             NOW() - INTERVAL '30 days');
         UPDATE spots SET media_kind = 'image', media_url = 'm/c.webp', media_mime = 'image/webp',
                          image_url = 'm/c.webp' WHERE id = 'campus';
         UPDATE spots SET media_kind = 'video', media_url = 'm/k.mp4', media_mime = 'video/mp4',
                          image_url = 'm/k.webp' WHERE id = 'krakow';
         INSERT INTO spot_topics (spot_id, topic) VALUES
            ('campus', 'kawa'), ('krakow', 'kawa'), ('party', 'impreza'), ('team', 'kawa');
         INSERT INTO replies (id, spot_id, parent_reply_id, author_id, author_name, body, created_at)
         VALUES
            ('answer', 'campus', NULL, 'piotr', 'Piotr', 'Ja!', NOW() - INTERVAL '90 minutes'),
            ('self', 'party', NULL, 'piotr', 'Piotr', 'Halo?', NOW() - INTERVAL '2 hours'),
            ('team-answer', 'party', NULL, 'admin', 'Team', 'Witaj', NOW() - INTERVAL '2 hours'),
            ('late', 'krakow', NULL, 'ola', 'Ola', 'Super', NOW() - INTERVAL '30 minutes');
         INSERT INTO spot_views (spot_id, kind, viewer_key, created_at)
         VALUES
            ('campus', 'impression', 'u:piotr', NOW() - INTERVAL '1 hour'),
            ('campus', 'open', 'u:piotr', NOW() - INTERVAL '1 hour'),
            ('team', 'impression', 'u:ola', NOW() - INTERVAL '1 hour');",
    )
    .execute(&state.db)
    .await
    .unwrap();

    let body = report(&state).await;
    let totals = &body["totals"];
    assert_eq!(
        totals["posts"], 4,
        "the team's post and the old one are left out"
    );
    assert_eq!(totals["replies"], 3, "the team's reply is left out");
    assert_eq!(totals["events"], 1);
    assert_eq!(totals["normalPosts"], 3);
    assert_eq!(totals["anonymousPosts"], 1);
    assert_eq!(totals["signedPosts"], 3);
    assert_eq!(totals["photoPosts"], 1);
    assert_eq!(totals["videoPosts"], 1);
    assert_eq!(totals["answeredPosts"], 2, "a self reply does not answer");
    assert_eq!(totals["medianMinutesToFirstReply"], 30.0);
    assert_eq!(totals["impressions"], 1, "team post views are left out");
    assert_eq!(totals["opens"], 1);

    assert_eq!(
        body["cities"],
        json!([
            { "name": "Wrocław", "posts": 2, "replies": 2 },
            { "name": "Kraków", "posts": 1, "replies": 1 },
            { "name": "other", "posts": 1, "replies": 0 },
        ])
    );
    assert_eq!(
        body["places"],
        json!([{ "name": "C-13", "posts": 1, "replies": 1 }])
    );
    assert_eq!(
        body["topics"],
        json!([{ "topic": "kawa", "posts": 2 }, { "topic": "impreza", "posts": 1 }])
    );
    assert_eq!(body["hours"].as_array().unwrap().len(), 24);
    assert_eq!(body["weekdays"].as_array().unwrap().len(), 7);
    let hour_sum: i64 = body["hours"]
        .as_array()
        .unwrap()
        .iter()
        .map(|h| h["posts"].as_i64().unwrap())
        .sum();
    let weekday_sum: i64 = body["weekdays"]
        .as_array()
        .unwrap()
        .iter()
        .map(|d| d["posts"].as_i64().unwrap())
        .sum();
    assert_eq!((hour_sum, weekday_sum), (4, 4));
    assert_eq!(
        body["accounts"],
        json!({ "accounts": 2, "analyticsConsentSaved": 1 })
    );
    assert_eq!(body["teamAccountsExcluded"], 3);

    let refused = get_content_analytics(
        State(state),
        Extension(UserId("ola".into())),
        Query(AnalyticsRange { days: Some(7) }),
    )
    .await;
    assert!(matches!(refused, Err(ApiError::Forbidden(_))));
}
