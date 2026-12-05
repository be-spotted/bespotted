use super::*;

async fn seed_report(db: &PgPool, id: &str, target: (&str, &str), status: &str) {
    sqlx::query(
        "INSERT INTO reports
            (id, reporter_user_id, target_type, target_id, reason, status, created_at)
         VALUES ($1, $2, $3, $4, 'Spam', $5, NOW())",
    )
    .bind(id)
    .bind(format!("reporter-{id}"))
    .bind(target.0)
    .bind(target.1)
    .bind(status)
    .execute(db)
    .await
    .unwrap();
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn hiding_a_target_actions_every_open_report_on_it() {
    let db = setup_test_db().await;
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup,
             author_id, author_name, created_at)
         VALUES ('bad-spot', 51.1, 17.0, 'Spam', '', FALSE, 'author', 'Author', NOW()),
                ('other-spot', 51.1, 17.0, 'Fine', '', FALSE, 'author', 'Author', NOW())",
    )
    .execute(&db)
    .await
    .unwrap();
    seed_report(&db, "first", ("spot", "bad-spot"), "reviewing").await;
    seed_report(&db, "second", ("spot", "bad-spot"), "pending").await;
    seed_report(&db, "third", ("spot", "bad-spot"), "reviewing").await;
    seed_report(&db, "earlier", ("spot", "bad-spot"), "dismissed").await;
    seed_report(&db, "elsewhere", ("spot", "other-spot"), "pending").await;
    let state = test_state(db.clone());

    let hidden = hide_report_target(
        &state.db,
        "first",
        "admin",
        "confirmed spam",
        true,
        &HideGround {
            rule: "spam".into(),
            legal_basis: None,
        },
    )
    .await
    .unwrap();
    assert_eq!(hidden.status, "actioned");

    let statuses: Vec<(String, String)> =
        sqlx::query_as("SELECT id, status FROM reports ORDER BY id")
            .fetch_all(&db)
            .await
            .unwrap();
    assert_eq!(
        statuses,
        [
            ("earlier".to_string(), "dismissed".to_string()),
            ("elsewhere".to_string(), "pending".to_string()),
            ("first".to_string(), "actioned".to_string()),
            ("second".to_string(), "actioned".to_string()),
            ("third".to_string(), "actioned".to_string()),
        ]
    );
    let told: Vec<String> = sqlx::query_scalar(
        "SELECT target_id FROM notifications WHERE kind = $1 ORDER BY target_id",
    )
    .bind(REPORT_OUTCOME_KIND)
    .fetch_all(&db)
    .await
    .unwrap();
    assert_eq!(told, ["first", "second", "third"]);
    let actions: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM moderation_actions")
        .fetch_one(&db)
        .await
        .unwrap();
    assert_eq!(actions, 1, "one target is hidden once");
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn hiding_a_spot_from_a_case_actions_reports_on_it_and_its_replies() {
    let db = setup_test_db().await;
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup,
             author_id, author_name, created_at)
         VALUES ('bad-spot', 51.1, 17.0, 'Threat', '', FALSE, 'author', 'Author', NOW()),
                ('other-spot', 51.1, 17.0, 'Fine', '', FALSE, 'author', 'Author', NOW())",
    )
    .execute(&db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO replies (id, spot_id, author_id, author_name, body, created_at)
         VALUES ('under-bad', 'bad-spot', 'replier', 'R', 'rude', NOW()),
                ('under-other', 'other-spot', 'replier', 'R', 'rude', NOW())",
    )
    .execute(&db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO moderation_cases
            (id, actor_user_id, subject_type, subject_id, field, content, content_hash,
             source, status, target_id, created_at, updated_at)
         VALUES ('case', 'author', 'spot', 'bad-spot', 'caption', 'Threat',
                 repeat('a', 64), 'model_alert', 'reviewing', 'bad-spot', NOW(), NOW())",
    )
    .execute(&db)
    .await
    .unwrap();
    seed_report(&db, "on-spot", ("spot", "bad-spot"), "pending").await;
    seed_report(&db, "on-reply", ("reply", "under-bad"), "reviewing").await;
    seed_report(&db, "other-reply", ("reply", "under-other"), "pending").await;

    hide_case_target(
        &db,
        "case",
        "admin",
        "confirmed threat",
        true,
        &HideGround {
            rule: "threats_harassment".into(),
            legal_basis: None,
        },
    )
    .await
    .unwrap();

    let statuses: Vec<(String, String)> =
        sqlx::query_as("SELECT id, status FROM reports ORDER BY id")
            .fetch_all(&db)
            .await
            .unwrap();
    assert_eq!(
        statuses,
        [
            ("on-reply".to_string(), "actioned".to_string()),
            ("on-spot".to_string(), "actioned".to_string()),
            ("other-reply".to_string(), "pending".to_string()),
        ]
    );
    let told: Vec<String> = sqlx::query_scalar(
        "SELECT target_id FROM notifications WHERE kind = $1 ORDER BY target_id",
    )
    .bind(REPORT_OUTCOME_KIND)
    .fetch_all(&db)
    .await
    .unwrap();
    assert_eq!(told, ["on-reply", "on-spot"]);
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn banning_an_account_actions_every_open_report_on_it() {
    let db = setup_test_db().await;
    register_authenticated_account(&db, "abuser").await.unwrap();
    seed_user_profile(&db, "abuser", "Abuser").await;
    seed_report(&db, "first", ("user", "abuser"), "reviewing").await;
    seed_report(&db, "second", ("user", "abuser"), "pending").await;
    seed_report(&db, "elsewhere", ("user", "someone-else"), "pending").await;
    sqlx::query("UPDATE reports SET reviewer_user_id = 'admin' WHERE id = 'first'")
        .execute(&db)
        .await
        .unwrap();

    let decision = RestrictionDecision {
        kind: RestrictionKind::Ban,
        reason: "harassment",
        note: "two reports",
        ground: &test_ban_ground(),
    };
    solo_ban_account(&db, "first", "admin", &HashSet::new(), decision)
        .await
        .unwrap();

    let statuses: Vec<(String, String)> =
        sqlx::query_as("SELECT id, status FROM reports ORDER BY id")
            .fetch_all(&db)
            .await
            .unwrap();
    assert_eq!(
        statuses,
        [
            ("elsewhere".to_string(), "pending".to_string()),
            ("first".to_string(), "actioned".to_string()),
            ("second".to_string(), "actioned".to_string()),
        ]
    );
    let told: Vec<String> = sqlx::query_scalar(
        "SELECT target_id FROM notifications WHERE kind = $1 ORDER BY target_id",
    )
    .bind(REPORT_OUTCOME_KIND)
    .fetch_all(&db)
    .await
    .unwrap();
    assert_eq!(told, ["first", "second"]);
}
