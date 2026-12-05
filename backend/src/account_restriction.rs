use crate::*;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) struct AccountRestrictionConfig {
    pub(crate) enabled: bool,
    pub(crate) solo_operator: bool,
}

pub(crate) fn parse_account_restriction_config(
    enabled: Option<&str>,
    solo_operator: Option<&str>,
    admin_user_ids_count: usize,
) -> Result<AccountRestrictionConfig> {
    let enabled = match enabled.map(str::trim) {
        None => true,
        Some("true") => true,
        Some("false") => false,
        Some(_) => anyhow::bail!("ACCOUNT_RESTRICTIONS_ENABLED must be exactly true or false"),
    };
    let solo_operator = match solo_operator.map(str::trim) {
        None | Some("false") => false,
        Some("true") => true,
        Some(_) => {
            anyhow::bail!("ACCOUNT_RESTRICTIONS_SOLO_OPERATOR must be exactly true or false")
        }
    };
    if solo_operator && !enabled {
        anyhow::bail!(
            "ACCOUNT_RESTRICTIONS_SOLO_OPERATOR=true requires ACCOUNT_RESTRICTIONS_ENABLED=true"
        );
    }
    if solo_operator && admin_user_ids_count != 1 {
        anyhow::bail!(
            "ACCOUNT_RESTRICTIONS_SOLO_OPERATOR=true requires exactly one ADMIN_USER_IDS entry"
        );
    }
    Ok(AccountRestrictionConfig {
        enabled,
        solo_operator,
    })
}

pub(crate) fn read_account_restriction_config(
    admin_user_ids_count: usize,
) -> Result<AccountRestrictionConfig> {
    let read = |name: &str| match env::var(name) {
        Ok(value) => Ok(Some(value)),
        Err(env::VarError::NotPresent) => Ok(None),
        Err(error) => Err(anyhow::Error::from(error)),
    };
    parse_account_restriction_config(
        read("ACCOUNT_RESTRICTIONS_ENABLED")?.as_deref(),
        read("ACCOUNT_RESTRICTIONS_SOLO_OPERATOR")?.as_deref(),
        admin_user_ids_count,
    )
}

pub(crate) fn restricted_write_message() -> String {
    format!(
        "Konto jest ograniczone. Nadal możesz czytać, zgłaszać, eksportować i usunąć swoje dane. Jeśli to pomyłka, napisz na {CONTACT_EMAIL}."
    )
}

const KNOWN_ACCOUNTS_MAX: usize = 200_000;

// Every authenticated request lands here. The row is never deleted, so one insert
// per account per process is enough and saves a database round trip per request.
pub(crate) async fn register_account_once(state: &AppState, user_id: &str) -> Result<(), ApiError> {
    if state.known_accounts.read().await.contains(user_id) {
        return Ok(());
    }
    register_authenticated_account(&state.db, user_id).await?;
    let mut known = state.known_accounts.write().await;
    if known.len() >= KNOWN_ACCOUNTS_MAX {
        known.clear();
    }
    known.insert(user_id.to_owned());
    Ok(())
}

pub(crate) async fn register_authenticated_account(
    db: &PgPool,
    user_id: &str,
) -> Result<(), ApiError> {
    sqlx::query(
        "INSERT INTO user_account_states (user_id, created_at, updated_at)
         VALUES ($1, NOW(), NOW())
         ON CONFLICT (user_id) DO NOTHING",
    )
    .bind(user_id)
    .execute(db)
    .await
    .map_err(ApiError::internal)?;
    Ok(())
}

pub(crate) async fn require_account_unrestricted(
    db: &PgPool,
    user_id: &str,
) -> Result<(), ApiError> {
    let restricted: bool = sqlx::query_scalar("SELECT bespotted_account_is_restricted($1)")
        .bind(user_id)
        .fetch_one(db)
        .await
        .map_err(ApiError::internal)?;
    if restricted {
        Err(ApiError::AccountRestricted(restricted_write_message()))
    } else {
        Ok(())
    }
}

pub(crate) async fn lock_account_moderation_state(
    transaction: &mut sqlx::Transaction<'_, Postgres>,
    user_id: &str,
) -> Result<(), ApiError> {
    sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))")
        .bind(format!("bespotted-account:{user_id}"))
        .execute(&mut **transaction)
        .await
        .map_err(ApiError::internal)?;
    Ok(())
}

// Same indexed arms as ensure_user_exists; see the note there.
pub(crate) async fn ensure_known_account_for_moderation(
    transaction: &mut sqlx::Transaction<'_, Postgres>,
    user_id: &str,
) -> Result<(), ApiError> {
    let known: bool = sqlx::query_scalar(
        "SELECT
            EXISTS(SELECT 1 FROM user_account_states WHERE user_id = $1)
            OR EXISTS(SELECT 1 FROM user_profiles WHERE user_id = $1)
            OR EXISTS(SELECT 1 FROM spots WHERE author_id = $1)
            OR EXISTS(SELECT 1 FROM replies WHERE author_id = $1)
            OR EXISTS(SELECT 1 FROM legal_acceptances WHERE user_id = $1)
            OR EXISTS(SELECT 1 FROM spot_saves WHERE user_id = $1)
            OR EXISTS(SELECT 1 FROM follows WHERE follower_id = $1)
            OR EXISTS(SELECT 1 FROM follows WHERE following_id = $1)
            OR EXISTS(SELECT 1 FROM blocks WHERE blocker_id = $1)
            OR EXISTS(SELECT 1 FROM blocks WHERE blocked_id = $1)
            OR EXISTS(SELECT 1 FROM reports WHERE reporter_user_id = $1)
            OR EXISTS(SELECT 1 FROM notifications WHERE user_id = $1)",
    )
    .bind(user_id)
    .fetch_one(&mut **transaction)
    .await
    .map_err(ApiError::internal)?;
    if !known {
        return Err(ApiError::NotFound("Nie znaleziono użytkownika.".into()));
    }
    sqlx::query(
        "INSERT INTO user_account_states (user_id, created_at, updated_at)
         VALUES ($1, NOW(), NOW()) ON CONFLICT (user_id) DO NOTHING",
    )
    .bind(user_id)
    .execute(&mut **transaction)
    .await
    .map_err(ApiError::internal)?;
    Ok(())
}

pub(crate) fn map_account_write_error(error: sqlx::Error) -> ApiError {
    if matches!(
        &error,
        sqlx::Error::Database(database_error)
            if database_error.message() == "bespotted_account_restricted"
    ) {
        ApiError::AccountRestricted(restricted_write_message())
    } else {
        ApiError::internal(error)
    }
}

pub(crate) async fn allow_restricted_account_cleanup(
    transaction: &mut sqlx::Transaction<'_, Postgres>,
) -> Result<(), ApiError> {
    sqlx::query("SELECT set_config('bespotted.restriction_bypass', 'on', TRUE)")
        .execute(&mut **transaction)
        .await
        .map_err(ApiError::internal)?;
    Ok(())
}
