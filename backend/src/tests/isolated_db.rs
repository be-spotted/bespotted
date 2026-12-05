use super::super::*;

// Each test gets its own schema in the shared test database.
pub(super) async fn setup_isolated_test_db() -> PgPool {
    let database_url = env::var("TEST_DATABASE_URL").expect(
        "TEST_DATABASE_URL is required for PostgreSQL integration tests, e.g. postgres://bespotted:password@127.0.0.1:5432/bespotted_test",
    );
    let schema = format!("test_{}", Uuid::new_v4().simple());
    let bootstrap = PgPoolOptions::new()
        .max_connections(1)
        .connect(&database_url)
        .await
        .expect("Could not connect to test database");
    sqlx::query(&format!("CREATE SCHEMA {schema}"))
        .execute(&bootstrap)
        .await
        .expect("Could not create isolated test schema");
    bootstrap.close().await;

    let search_path = schema.clone();
    PgPoolOptions::new()
        .max_connections(5)
        .after_connect(move |conn, _meta| {
            let search_path = search_path.clone();
            Box::pin(async move {
                sqlx::query(&format!("SET search_path TO {search_path}"))
                    .execute(&mut *conn)
                    .await?;
                Ok(())
            })
        })
        .connect(&database_url)
        .await
        .expect("Could not create isolated test database pool")
}
