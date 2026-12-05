use crate::*;

#[derive(Debug, Deserialize)]
struct Claims {
    sub: String,
    exp: usize,
    azp: Option<String>,
}

const JWKS_MIN_REFRESH_INTERVAL: StdDuration = StdDuration::from_secs(30);
// A key Clerk removed stops working within this time, without an API restart.
const JWKS_MAX_AGE: StdDuration = StdDuration::from_secs(3_600);

pub(crate) async fn authenticate(
    State(state): State<AppState>,
    mut request: Request,
    next: Next,
) -> Result<Response, ApiError> {
    let token = request
        .headers()
        .get(header::AUTHORIZATION)
        .and_then(|h| h.to_str().ok())
        .and_then(|h| h.strip_prefix("Bearer "))
        .ok_or(ApiError::Unauthorized)?;

    let header = decode_header(token).map_err(|_| ApiError::Unauthorized)?;
    let kid = header.kid.ok_or(ApiError::Unauthorized)?;

    refresh_stale_jwks(&state).await;
    let keys = state.jwks.read().await.set.clone();
    let keys = if keys
        .as_ref()
        .and_then(|set| set.keys.iter().find(|key| key.kid == kid))
        .is_none()
    {
        let _refresh_guard = state.jwks_refresh_lock.lock().await;
        let cached = state.jwks.read().await;
        if cached
            .set
            .as_ref()
            .and_then(|set| set.keys.iter().find(|key| key.kid == kid))
            .is_some()
        {
            cached.set.clone()
        } else if jwks_refresh_is_throttled(&cached) {
            return Err(ApiError::Unauthorized);
        } else {
            drop(cached);
            let set = fetch_jwks(&state).await.map_err(ApiError::internal)?;
            let mut cached = state.jwks.write().await;
            cached.set = Some(set);
            cached.refreshed_at = Some(Instant::now());
            cached.set.clone()
        }
    } else {
        keys
    };

    let jwk = keys
        .and_then(|set| set.keys.into_iter().find(|key| key.kid == kid))
        .ok_or(ApiError::Unauthorized)?;
    if jwk.kty != "RSA" {
        return Err(ApiError::Unauthorized);
    }

    let key =
        DecodingKey::from_rsa_components(&jwk.n, &jwk.e).map_err(|_| ApiError::Unauthorized)?;
    let mut validation = Validation::new(Algorithm::RS256);
    validation.set_issuer(&[state.issuer.as_str()]);
    validation.validate_aud = false;
    validation.validate_nbf = true;
    validation.leeway = 5;
    let claims = decode::<Claims>(token, &key, &validation).map_err(|_| ApiError::Unauthorized)?;
    let _ = claims.claims.exp;
    if !authorized_party_allowed(claims.claims.azp.as_deref(), &state.authorized_parties) {
        return Err(ApiError::Unauthorized);
    }
    register_account_once(&state, &claims.claims.sub).await?;
    request.extensions_mut().insert(UserId(claims.claims.sub));
    Ok(next.run(request).await)
}

async fn fetch_jwks(state: &AppState) -> Result<JwkSet, reqwest::Error> {
    state
        .http_client
        .get(format!("{}/.well-known/jwks.json", state.issuer))
        .send()
        .await?
        .error_for_status()?
        .json()
        .await
}

// In the background, so an unreachable Clerk never delays a request that a cached
// key can already verify.
async fn refresh_stale_jwks(state: &AppState) {
    if !jwks_refresh_is_due(&*state.jwks.read().await) {
        return;
    }
    {
        let mut cached = state.jwks.write().await;
        if !jwks_refresh_is_due(&cached) {
            return;
        }
        cached.refresh_attempted_at = Some(Instant::now());
    }
    let state = state.clone();
    tokio::spawn(async move {
        match fetch_jwks(&state).await {
            Ok(set) if !set.keys.is_empty() => {
                let mut cached = state.jwks.write().await;
                cached.set = Some(set);
                cached.refreshed_at = Some(Instant::now());
            }
            Ok(_) => tracing::warn!("Clerk returned an empty JWKS, keeping the cached keys"),
            Err(error) => tracing::warn!(%error, "Could not refresh Clerk JWKS"),
        }
    });
}

pub(crate) fn jwks_refresh_is_due(cached: &CachedJwks) -> bool {
    cached.set.is_some()
        && cached
            .refreshed_at
            .is_none_or(|refreshed| refreshed.elapsed() >= JWKS_MAX_AGE)
        && cached
            .refresh_attempted_at
            .is_none_or(|attempted| attempted.elapsed() >= JWKS_MIN_REFRESH_INTERVAL)
}

pub(crate) fn jwks_refresh_is_throttled(cached: &CachedJwks) -> bool {
    cached.set.is_some()
        && cached
            .refreshed_at
            .is_some_and(|refreshed| refreshed.elapsed() < JWKS_MIN_REFRESH_INTERVAL)
}

pub(crate) fn parse_authorized_parties(raw: &str) -> Result<Vec<String>> {
    raw.split(',')
        .map(str::trim)
        .filter(|party| !party.is_empty())
        .map(|party| {
            if party == "*" || party.len() > 512 || party.chars().any(char::is_control) {
                anyhow::bail!("Invalid CLERK_AUTHORIZED_PARTIES entry");
            }
            Ok(party.to_owned())
        })
        .collect()
}

pub(crate) fn authorized_party_allowed(azp: Option<&str>, allowed: &[String]) -> bool {
    // Clerk only adds `azp` when the token request includes a non-empty Origin.
    // Native Expo tokens do not have that claim. When it is present, keep the
    // strict allowlist check to prevent a token minted for another web origin.
    azp.is_none()
        || allowed.is_empty()
        || azp.is_some_and(|azp| allowed.iter().any(|party| party == azp))
}
