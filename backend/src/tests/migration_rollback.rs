use super::*;

const FUTURE_MIGRATION_VERSION: i64 = 99_991_231_235_959;

async fn mark_future_migration_applied(db: &PgPool) {
    sqlx::query(
        "INSERT INTO _sqlx_migrations
            (version, description, success, checksum, execution_time)
         VALUES ($1, 'from a newer binary', TRUE, '\\x00'::bytea, 0)",
    )
    .bind(FUTURE_MIGRATION_VERSION)
    .execute(db)
    .await
    .unwrap();
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn older_binary_starts_on_newer_database_only_with_the_flag() {
    let db = setup_isolated_test_db().await;
    run_migrations(&db, false).await.unwrap();
    mark_future_migration_applied(&db).await;

    let refused = run_migrations(&db, false)
        .await
        .expect_err("an unknown applied migration must stop startup by default");
    assert!(
        refused
            .to_string()
            .contains(&FUTURE_MIGRATION_VERSION.to_string()),
        "{refused}"
    );
    run_migrations(&db, true)
        .await
        .expect("the rollback flag must accept newer applied migrations");
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn migrations_ignore_the_pooled_statement_timeout() {
    let database_url = env::var("TEST_DATABASE_URL").expect("TEST_DATABASE_URL is required");
    let schema = format!("test_{}", Uuid::new_v4().simple());
    let bootstrap = PgPoolOptions::new()
        .max_connections(1)
        .connect(&database_url)
        .await
        .unwrap();
    sqlx::query(&format!("CREATE SCHEMA {schema}"))
        .execute(&bootstrap)
        .await
        .unwrap();
    bootstrap.close().await;
    let db = PgPoolOptions::new()
        .max_connections(2)
        .after_connect(move |conn, _meta| {
            let schema = schema.clone();
            Box::pin(async move {
                sqlx::query(&format!("SET search_path TO {schema}"))
                    .execute(&mut *conn)
                    .await?;
                set_statement_timeout(conn, 25).await
            })
        })
        .connect(&database_url)
        .await
        .unwrap();

    let slow = sqlx::query("SELECT pg_sleep(0.5)").execute(&db).await;
    assert!(slow.is_err(), "pooled connections must enforce the timeout");
    run_migrations(&db, false)
        .await
        .expect("migrations must run without the pooled statement timeout");
}
