//! Read-only HogQL queries against one PostHog project, for the operator
//! panel only. The personal API key stays in this process: it is read from a
//! secret file at startup and never sent to a browser. Callers pass fixed SQL
//! written in the backend; nothing from a request reaches the query text
//! except a range number checked against a fixed list.
use crate::secrets::load_optional_secret;
use crate::*;
use std::collections::VecDeque;

pub(crate) const DEFAULT_POSTHOG_API_HOST: &str = "https://eu.posthog.com";
const CACHE_TTL: StdDuration = StdDuration::from_secs(15 * 60);
// The Query API allows 240 requests a minute, 2400 an hour and 3 running
// queries per project. Half of that leaves room for the owner's own PostHog
// use, and one panel load sends about a dozen queries.
const MAX_PER_MINUTE: usize = 120;
const MAX_PER_HOUR: usize = 1200;
const MAX_CONCURRENT: usize = 2;
// PostHog stops a query after 10 s of execution; a full slot queue can add more.
const DEFAULT_QUERY_TIMEOUT: StdDuration = StdDuration::from_secs(15);
const DEFAULT_RETRY_AFTER_SECONDS: u64 = 60;

pub(crate) type HogqlRows = Vec<Vec<Value>>;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) enum QueryFailure {
    Timeout,
    RateLimited,
    Error,
}

struct PosthogTarget {
    query_url: String,
    key: String,
}

#[derive(Default)]
struct RequestLog {
    sent: VecDeque<Instant>,
    paused_until: Option<Instant>,
}

pub(crate) struct PosthogQueries {
    target: Option<PosthogTarget>,
    http: reqwest::Client,
    timeout: StdDuration,
    slots: Semaphore,
    cache: RwLock<HashMap<String, (Instant, Arc<HogqlRows>)>>,
    log: Mutex<RequestLog>,
}

impl PosthogQueries {
    pub(crate) fn disabled() -> Self {
        Self::build(None, reqwest::Client::new(), DEFAULT_QUERY_TIMEOUT)
    }

    pub(crate) fn new(
        host: &str,
        project_id: &str,
        key: String,
        http: reqwest::Client,
        timeout: StdDuration,
    ) -> Self {
        let query_url = format!(
            "{}/api/projects/{project_id}/query/",
            host.trim_end_matches('/')
        );
        Self::build(Some(PosthogTarget { query_url, key }), http, timeout)
    }

    fn build(target: Option<PosthogTarget>, http: reqwest::Client, timeout: StdDuration) -> Self {
        Self {
            target,
            http,
            timeout,
            slots: Semaphore::new(MAX_CONCURRENT),
            cache: RwLock::new(HashMap::new()),
            log: Mutex::new(RequestLog::default()),
        }
    }

    /// Missing key or project id leaves the panel's analytics "not
    /// connected". A malformed id or host stops startup, like other settings.
    pub(crate) fn from_env(http: reqwest::Client) -> Result<Self> {
        let key =
            load_optional_secret("POSTHOG_PERSONAL_API_KEY", "POSTHOG_PERSONAL_API_KEY_FILE")?;
        let project_id = env::var("POSTHOG_PROJECT_ID")
            .ok()
            .map(|value| value.trim().to_owned())
            .filter(|value| !value.is_empty());
        let (Some(key), Some(project_id)) = (key, project_id) else {
            return Ok(Self::disabled());
        };
        if !project_id.chars().all(|c| c.is_ascii_digit()) || project_id.len() > 20 {
            anyhow::bail!("POSTHOG_PROJECT_ID must be the numeric project id");
        }
        let host = env::var("POSTHOG_API_HOST")
            .ok()
            .map(|value| value.trim().to_owned())
            .filter(|value| !value.is_empty())
            .unwrap_or_else(|| DEFAULT_POSTHOG_API_HOST.into());
        if is_production_environment() {
            require_https("POSTHOG_API_HOST", Some(&host))?;
        } else {
            reqwest::Url::parse(&host).context("POSTHOG_API_HOST must be a URL")?;
        }
        Ok(Self::new(
            &host,
            &project_id,
            key,
            http,
            DEFAULT_QUERY_TIMEOUT,
        ))
    }

    pub(crate) fn is_configured(&self) -> bool {
        self.target.is_some()
    }

    /// Runs one fixed query. `name` is the cache key, so it must name both the
    /// query and its range. Only successful answers are cached.
    pub(crate) async fn run(&self, name: &str, sql: &str) -> Result<Arc<HogqlRows>, QueryFailure> {
        let Some(target) = &self.target else {
            return Err(QueryFailure::Error);
        };
        if let Some(rows) = self.cached(name).await {
            return Ok(rows);
        }
        let attempt = async {
            let _slot = self
                .slots
                .acquire()
                .await
                .map_err(|_| QueryFailure::Error)?;
            if let Some(rows) = self.cached(name).await {
                return Ok(rows);
            }
            self.reserve().await?;
            let rows = Arc::new(self.send(target, name, sql).await?);
            self.cache
                .write()
                .await
                .insert(name.to_owned(), (Instant::now() + CACHE_TTL, rows.clone()));
            Ok(rows)
        };
        tokio::time::timeout(self.timeout, attempt)
            .await
            .unwrap_or(Err(QueryFailure::Timeout))
    }

    async fn cached(&self, name: &str) -> Option<Arc<HogqlRows>> {
        let cache = self.cache.read().await;
        cache
            .get(name)
            .filter(|(expires_at, _)| *expires_at > Instant::now())
            .map(|(_, rows)| rows.clone())
    }

    async fn reserve(&self) -> Result<(), QueryFailure> {
        let now = Instant::now();
        let mut log = self.log.lock().await;
        if log.paused_until.is_some_and(|until| until > now) {
            return Err(QueryFailure::RateLimited);
        }
        while log
            .sent
            .front()
            .is_some_and(|sent| now.duration_since(*sent) >= StdDuration::from_secs(3600))
        {
            log.sent.pop_front();
        }
        let last_minute = log
            .sent
            .iter()
            .rev()
            .take_while(|sent| now.duration_since(**sent) < StdDuration::from_secs(60))
            .count();
        if last_minute >= MAX_PER_MINUTE || log.sent.len() >= MAX_PER_HOUR {
            return Err(QueryFailure::RateLimited);
        }
        log.sent.push_back(now);
        Ok(())
    }

    async fn pause(&self, seconds: u64) {
        let until = Instant::now() + StdDuration::from_secs(seconds.clamp(1, 3600));
        self.log.lock().await.paused_until = Some(until);
    }

    async fn send(
        &self,
        target: &PosthogTarget,
        name: &str,
        sql: &str,
    ) -> Result<HogqlRows, QueryFailure> {
        let response = self
            .http
            .post(&target.query_url)
            .bearer_auth(&target.key)
            .json(&serde_json::json!({
                "query": { "kind": "HogQLQuery", "query": sql },
                "name": format!("bespotted_operator_{name}"),
                "refresh": "blocking",
            }))
            .send()
            .await
            .map_err(|error| {
                if error.is_timeout() {
                    QueryFailure::Timeout
                } else {
                    tracing::warn!(query = name, "PostHog query request failed");
                    QueryFailure::Error
                }
            })?;
        let status = response.status();
        if status == StatusCode::TOO_MANY_REQUESTS {
            let retry_after = response
                .headers()
                .get(header::RETRY_AFTER)
                .and_then(|value| value.to_str().ok())
                .and_then(|value| value.trim().parse::<u64>().ok())
                .unwrap_or(DEFAULT_RETRY_AFTER_SECONDS);
            tracing::warn!(query = name, retry_after, "PostHog query rate limited");
            self.pause(retry_after).await;
            return Err(QueryFailure::RateLimited);
        }
        if !status.is_success() {
            tracing::warn!(
                query = name,
                status = status.as_u16(),
                "PostHog query refused"
            );
            return Err(QueryFailure::Error);
        }
        let body: Value = response.json().await.map_err(|error| {
            if error.is_timeout() {
                QueryFailure::Timeout
            } else {
                QueryFailure::Error
            }
        })?;
        parse_results(&body).ok_or_else(|| {
            tracing::warn!(query = name, "PostHog query answer has no results");
            QueryFailure::Error
        })
    }
}

fn parse_results(body: &Value) -> Option<HogqlRows> {
    body.get("results")?
        .as_array()?
        .iter()
        .map(|row| row.as_array().cloned())
        .collect()
}
