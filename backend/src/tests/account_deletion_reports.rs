use super::*;

async fn seed_report(db: &PgPool, id: &str, reporter: &str, target: (&str, &str), status: &str) {
    sqlx::query(
        "INSERT INTO reports
            (id, reporter_user_id, target_type, target_id, reason, status, created_at)
         VALUES ($1, $2, $3, $4, 'Spam', $5, NOW())",
    )
    .bind(id)
    .bind(reporter)
    .bind(target.0)
    .bind(target.1)
    .bind(status)
    .execute(db)
    .await
    .unwrap();
}

async fn report_row(db: &PgPool, id: &str) -> Option<(String, String)> {
    sqlx::query_as("SELECT reporter_user_id, target_id FROM reports WHERE id = $1")
        .bind(id)
        .fetch_optional(db)
        .await
        .unwrap()
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn deleting_an_account_keeps_open_reports_without_the_persons_id() {
    let db = setup_test_db().await;
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, author_id, author_name, created_at)
         VALUES ('leaver-spot', 51.1, 17.0, 'Treść autora', '', FALSE, 'leaver', 'Leaver', NOW())",
    )
    .execute(&db)
    .await
    .unwrap();
    seed_report(
        &db,
        "filed-open",
        "leaver",
        ("spot", "other-spot"),
        "pending",
    )
    .await;
    seed_report(
        &db,
        "filed-closed",
        "leaver",
        ("spot", "other-spot-2"),
        "dismissed",
    )
    .await;
    seed_report(
        &db,
        "about-spot-open",
        "other",
        ("spot", "leaver-spot"),
        "pending",
    )
    .await;
    seed_report(
        &db,
        "about-user-open",
        "other",
        ("user", "leaver"),
        "reviewing",
    )
    .await;
    seed_report(
        &db,
        "about-spot-closed",
        "other",
        ("spot", "leaver-spot"),
        "dismissed",
    )
    .await;
    seed_report(
        &db,
        "about-user-closed",
        "other",
        ("user", "leaver"),
        "actioned",
    )
    .await;
    seed_report(
        &db,
        "filed-free-text",
        "leaver",
        ("spot", "other-spot-3"),
        "pending",
    )
    .await;
    sqlx::query("UPDATE reports SET reason = 'Pisze Jan Testowy' WHERE id = 'filed-free-text'")
        .execute(&db)
        .await
        .unwrap();
    sqlx::query(
        "UPDATE reports SET reason = 'To Adam Testowy', reviewer_note = 'Adam Testowy'
         WHERE id IN ('about-user-open', 'about-spot-open')",
    )
    .execute(&db)
    .await
    .unwrap();
    let state = test_state(db.clone());

    let deleted =
        delete_current_user_data(State(state.clone()), Extension(UserId("leaver".into())))
            .await
            .expect("deletion must succeed");
    assert_eq!(deleted.0["dataDeleted"].as_bool(), Some(true));

    assert_eq!(
        report_row(&db, "filed-open").await.unwrap(),
        ("deleted-reporter:filed-open".into(), "other-spot".into())
    );
    assert_eq!(
        report_row(&db, "filed-closed").await.unwrap().0,
        "deleted-reporter:filed-closed"
    );
    assert_eq!(
        report_row(&db, "about-spot-open").await.unwrap(),
        ("other".into(), "leaver-spot".into())
    );
    assert_eq!(
        report_row(&db, "about-user-open").await.unwrap(),
        ("other".into(), "deleted-account:about-user-open".into())
    );
    let reasons: Vec<(String, String)> =
        sqlx::query_as("SELECT id, reason FROM reports WHERE id LIKE 'filed-%' ORDER BY id")
            .fetch_all(&db)
            .await
            .unwrap();
    assert_eq!(
        reasons,
        [
            ("filed-closed".to_string(), "Spam".to_string()),
            ("filed-free-text".to_string(), "Inne".to_string()),
            ("filed-open".to_string(), "Spam".to_string()),
        ]
    );
    let about_person: Vec<(String, Option<String>)> = sqlx::query_as(
        "SELECT reason, reviewer_note FROM reports
         WHERE id IN ('about-user-open', 'about-spot-open')",
    )
    .fetch_all(&db)
    .await
    .unwrap();
    assert_eq!(about_person, vec![("Inne".to_string(), None); 2]);
    assert!(report_row(&db, "about-spot-closed").await.is_none());
    assert!(report_row(&db, "about-user-closed").await.is_none());

    let mentions_person: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM reports WHERE reporter_user_id = 'leaver' OR target_id = 'leaver'",
    )
    .fetch_one(&db)
    .await
    .unwrap();
    assert_eq!(mentions_person, 0);
    let content_left: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM spots WHERE id = 'leaver-spot'")
            .fetch_one(&db)
            .await
            .unwrap();
    assert_eq!(content_left, 0, "the content itself is still deleted");

    let queue = list_admin_reports(
        State(state),
        Extension(UserId("admin".into())),
        Query(serde_json::from_value(serde_json::json!({"limit": 10})).unwrap()),
    )
    .await
    .unwrap();
    let bytes = axum::body::to_bytes(queue.into_body(), 64 * 1024)
        .await
        .unwrap();
    let queue: Vec<Value> = serde_json::from_slice(&bytes).unwrap();
    let ids: Vec<&str> = queue
        .iter()
        .filter_map(|item| item["id"].as_str())
        .collect();
    assert_eq!(queue.len(), 4, "{ids:?}");
    for item in &queue {
        if item["id"] == "about-spot-open" || item["id"] == "about-user-open" {
            assert_eq!(item["targetExists"], false, "{item}");
            assert!(item["targetContent"].is_null() || item["targetContent"] == "");
        }
    }
}
