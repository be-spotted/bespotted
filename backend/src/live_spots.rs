//! Live map. A database trigger reports every spot change on the
//! `spot_changes` channel with its place rounded to about a kilometre. One
//! listener per API process drops the cached spot lists and passes the places
//! on as server-sent events. A client reloads its list through the normal,
//! visibility-checked routes, so an event never says which post changed.
use std::{
    convert::Infallible,
    net::{IpAddr, SocketAddr},
    sync::Mutex as StdMutex,
    sync::atomic::{AtomicUsize, Ordering},
};

use axum::extract::ConnectInfo;
use futures_util::StreamExt;

use axum::response::sse::{Event, KeepAlive, Sse};
use serde_json::json;
use sqlx::postgres::PgListener;
use tokio::sync::{broadcast, watch};

use crate::ip_rate_limit::{IpRateLimiter, client_ip, enforce_public_ip_limit, rate_limit_key};
use crate::*;

const CHANNEL: &str = "spot_changes";
// Changes this close together go out as one event.
const BATCH_WINDOW: StdDuration = StdDuration::from_millis(300);
// More places than this in one batch: the client reloads whatever it shows.
const MAX_PLACES_PER_EVENT: usize = 50;
const MAX_CONNECTIONS: usize = 2_000;
// One address must not take every stream. A campus network or a mobile carrier
// (CGNAT) can put many people behind one address, so the share is generous.
pub(crate) const MAX_CONNECTIONS_PER_CLIENT: usize = 500;
// Under the 100 s idle limit of the Cloudflare tunnel.
const KEEP_ALIVE: StdDuration = StdDuration::from_secs(20);
const RECONNECT_DELAY: StdDuration = StdDuration::from_secs(5);

#[derive(Clone)]
pub(crate) struct LiveSpots {
    events: broadcast::Sender<LiveEvent>,
    shutdown: watch::Sender<bool>,
    connections: Arc<AtomicUsize>,
    per_client: Arc<StdMutex<HashMap<IpAddr, usize>>>,
}

#[derive(Clone, Debug, PartialEq)]
pub(crate) enum LiveEvent {
    Places(Vec<[f64; 2]>),
    Resync,
}

impl Default for LiveSpots {
    fn default() -> Self {
        Self {
            events: broadcast::channel(64).0,
            shutdown: watch::channel(false).0,
            connections: Arc::default(),
            per_client: Arc::default(),
        }
    }
}

impl LiveSpots {
    pub(crate) fn publish(&self, event: LiveEvent) {
        // No open stream is not an error.
        let _ = self.events.send(event);
    }

    pub(crate) fn subscribe(&self) -> broadcast::Receiver<LiveEvent> {
        self.events.subscribe()
    }

    /// Ends every open stream, so a graceful shutdown does not wait on them.
    pub(crate) fn close(&self) {
        // Stored even with no stream open, so a stream opened later ends at once.
        self.shutdown.send_replace(true);
    }
}

struct ConnectionSlot {
    connections: Arc<AtomicUsize>,
    per_client: Arc<StdMutex<HashMap<IpAddr, usize>>>,
    client: Option<IpAddr>,
}

impl Drop for ConnectionSlot {
    fn drop(&mut self) {
        self.connections.fetch_sub(1, Ordering::Relaxed);
        if let Some(client) = self.client {
            release_client(&self.per_client, client);
        }
    }
}

pub(crate) fn release_client(per_client: &StdMutex<HashMap<IpAddr, usize>>, client: IpAddr) {
    let mut counts = per_client
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    if let Some(count) = counts.get_mut(&client) {
        *count = count.saturating_sub(1);
        if *count == 0 {
            counts.remove(&client);
        }
    }
}

/// Takes one stream for the client, or `false` when it already holds its share.
pub(crate) fn claim_client(per_client: &StdMutex<HashMap<IpAddr, usize>>, client: IpAddr) -> bool {
    let mut counts = per_client
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    let count = counts.entry(client).or_insert(0);
    if *count >= MAX_CONNECTIONS_PER_CLIENT {
        return false;
    }
    *count += 1;
    true
}

#[derive(Deserialize)]
struct SpotChange {
    lat: f64,
    lng: f64,
}

pub(crate) fn live_spots_router() -> anyhow::Result<Router<AppState>> {
    // No request timeout here: the stream stays open.
    Ok(Router::new()
        .route("/api/live/spots", get(stream_spot_changes))
        .layer(middleware::from_fn_with_state(
            Arc::new(IpRateLimiter::from_env()?),
            enforce_public_ip_limit,
        )))
}

async fn stream_spot_changes(
    State(state): State<AppState>,
    request: Request,
) -> Result<Response, ApiError> {
    let live = state.live_spots;
    let client = request
        .extensions()
        .get::<ConnectInfo<SocketAddr>>()
        .map(|info| rate_limit_key(client_ip(info.0.ip(), request.headers())));
    if let Some(client) = client
        && !claim_client(&live.per_client, client)
    {
        return Err(ApiError::TooManyRequests(
            "Za dużo otwartych połączeń na żywo.".into(),
        ));
    }
    if live.connections.fetch_add(1, Ordering::Relaxed) >= MAX_CONNECTIONS {
        live.connections.fetch_sub(1, Ordering::Relaxed);
        if let Some(client) = client {
            release_client(&live.per_client, client);
        }
        return Err(ApiError::TooManyRequests(
            "Za dużo otwartych połączeń na żywo.".into(),
        ));
    }
    let slot = ConnectionSlot {
        connections: live.connections.clone(),
        per_client: live.per_client.clone(),
        client,
    };
    let events = live.subscribe();
    let shutdown = live.shutdown.subscribe();
    let stream = futures_util::stream::unfold(
        (events, shutdown, slot),
        |(mut events, mut shutdown, slot)| async move {
            if *shutdown.borrow() {
                return None;
            }
            let event = tokio::select! {
                received = events.recv() => match received {
                    Ok(event) => event,
                    Err(broadcast::error::RecvError::Lagged(_)) => LiveEvent::Resync,
                    Err(broadcast::error::RecvError::Closed) => return None,
                },
                _ = shutdown.changed() => return None,
            };
            Some((
                Ok::<_, Infallible>(sse_event(&event)),
                (events, shutdown, slot),
            ))
        },
    );
    // The Cloudflare tunnel holds the response headers until the first body
    // byte, so without this the stream opens only at the first keep-alive.
    let opened =
        futures_util::stream::once(async { Ok::<_, Infallible>(Event::default().comment("open")) });
    Ok(Sse::new(opened.chain(stream))
        .keep_alive(KeepAlive::new().interval(KEEP_ALIVE))
        .into_response())
}

pub(crate) fn sse_event(event: &LiveEvent) -> Event {
    match event {
        LiveEvent::Places(places) => Event::default()
            .event("spots")
            .data(json!({ "places": places }).to_string()),
        LiveEvent::Resync => Event::default().event("resync").data("{}"),
    }
}

/// The places in one batch of notification payloads, without repeats.
pub(crate) fn batch_event(payloads: &[String]) -> LiveEvent {
    let mut places: Vec<[f64; 2]> = Vec::new();
    for payload in payloads {
        let Ok(change) = serde_json::from_str::<SpotChange>(payload) else {
            return LiveEvent::Resync;
        };
        let place = [change.lat, change.lng];
        if !places.contains(&place) {
            if places.len() == MAX_PLACES_PER_EVENT {
                return LiveEvent::Resync;
            }
            places.push(place);
        }
    }
    LiveEvent::Places(places)
}

pub(crate) fn spawn_live_spot_listener(state: AppState) {
    let (heard, batches) = tokio::sync::mpsc::unbounded_channel();
    tokio::spawn(batch_changes(state.clone(), batches));
    tokio::spawn(async move {
        loop {
            match PgListener::connect_with(&state.db).await {
                Ok(mut listener) => match listener.listen(CHANNEL).await {
                    Ok(()) => {
                        // Changes made before this point were not heard.
                        let _ = heard.send(Heard::Lost);
                        listen(&mut listener, &heard).await;
                    }
                    Err(error) => tracing::warn!(%error, "live spots: LISTEN failed"),
                },
                Err(error) => tracing::warn!(%error, "live spots: no listener connection"),
            }
            tokio::time::sleep(RECONNECT_DELAY).await;
        }
    });
}

enum Heard {
    Change(String),
    Lost,
}

// `try_recv` is never cut short here, so no notification is half read.
async fn listen(listener: &mut PgListener, heard: &tokio::sync::mpsc::UnboundedSender<Heard>) {
    loop {
        let item = match listener.try_recv().await {
            Ok(Some(notification)) => Heard::Change(notification.payload().to_owned()),
            // The connection dropped and reconnects on the next call.
            Ok(None) => Heard::Lost,
            Err(error) => {
                tracing::warn!(%error, "live spots: listener failed");
                return;
            }
        };
        if heard.send(item).is_err() {
            return;
        }
    }
}

async fn batch_changes(state: AppState, mut heard: tokio::sync::mpsc::UnboundedReceiver<Heard>) {
    while let Some(first) = heard.recv().await {
        let mut items = vec![first];
        let deadline = tokio::time::Instant::now() + BATCH_WINDOW;
        while let Ok(Some(item)) = tokio::time::timeout_at(deadline, heard.recv()).await {
            items.push(item);
        }
        let mut payloads = Vec::new();
        let mut lost = false;
        for item in items {
            match item {
                Heard::Change(payload) => payloads.push(payload),
                Heard::Lost => lost = true,
            }
        }
        let event = if lost {
            LiveEvent::Resync
        } else {
            batch_event(&payloads)
        };
        changed(&state, event).await;
    }
}

async fn changed(state: &AppState, event: LiveEvent) {
    // Cleared before anyone is told, so the reload cannot get the old list.
    clear_spot_list_cache(state).await;
    state.live_spots.publish(event);
}
