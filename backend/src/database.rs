use crate::server::bounded_env_u64;
use crate::*;
use sqlx::{PgConnection, migrate::Migrator};

const EMBEDDED_MIGRATIONS: Migrator = sqlx::migrate!("./migrations");
#[cfg(test)]
pub(crate) static MIGRATOR: Migrator = EMBEDDED_MIGRATIONS;

pub(crate) const DEFAULT_DATABASE_STATEMENT_TIMEOUT_MS: u64 = 10_000;

// A warning, not a refusal: a database restored in an incident must still start.
pub(crate) async fn warn_if_database_role_is_superuser(db: &PgPool) -> Result<()> {
    let superuser: bool =
        sqlx::query_scalar("SELECT rolsuper FROM pg_roles WHERE rolname = current_user")
            .fetch_one(db)
            .await?;
    if superuser && is_production_environment() {
        tracing::warn!("DATABASE_URL is a PostgreSQL superuser; see deploy/create-app-db-role.sh.");
    }
    Ok(())
}

pub(crate) async fn connect_database_pool(database_url: &str) -> Result<PgPool> {
    let max_connections = env::var("DATABASE_MAX_CONNECTIONS")
        .ok()
        .and_then(|value| value.parse::<u32>().ok())
        .unwrap_or(10)
        .clamp(2, 30);
    let acquire_timeout = StdDuration::from_millis(bounded_env_u64(
        "DATABASE_ACQUIRE_TIMEOUT_MS",
        5_000,
        250,
        30_000,
    )?);
    let statement_timeout_ms = bounded_env_u64(
        "DATABASE_STATEMENT_TIMEOUT_MS",
        DEFAULT_DATABASE_STATEMENT_TIMEOUT_MS,
        1_000,
        120_000,
    )?;
    PgPoolOptions::new()
        .max_connections(max_connections)
        .acquire_timeout(acquire_timeout)
        .after_connect(move |conn, _meta| {
            Box::pin(async move { set_statement_timeout(conn, statement_timeout_ms).await })
        })
        .connect(database_url)
        .await
        .map_err(Into::into)
}

pub(crate) async fn set_statement_timeout(
    conn: &mut PgConnection,
    millis: u64,
) -> sqlx::Result<()> {
    sqlx::query("SELECT set_config('statement_timeout', $1, FALSE)")
        .bind(millis.to_string())
        .execute(conn)
        .await?;
    Ok(())
}

pub(crate) fn allow_newer_migrations_from_env() -> bool {
    env::var("DATABASE_ALLOW_NEWER_MIGRATIONS").is_ok_and(|value| parse_bool(&value))
}

pub(crate) async fn run_database_migrations(db: &PgPool) -> Result<()> {
    run_migrations(db, allow_newer_migrations_from_env()).await
}

// Migrations run on a connection taken out of the pool, with the pooled
// statement_timeout switched off, so a slow index build cannot abort startup.
pub(crate) async fn run_migrations(db: &PgPool, allow_newer: bool) -> Result<()> {
    let mut migrator = EMBEDDED_MIGRATIONS;
    migrator.set_ignore_missing(allow_newer);
    if allow_newer {
        tracing::warn!(
            "DATABASE_ALLOW_NEWER_MIGRATIONS is on: starting even if the database has migrations this binary does not know."
        );
    }
    let mut conn = db.acquire().await?.detach();
    set_statement_timeout(&mut conn, 0).await?;
    let result = migrator.run_direct(&mut conn).await;
    let _ = sqlx::Connection::close(conn).await;
    result.map_err(Into::into)
}
