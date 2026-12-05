use crate::*;

// Every write in this process drops its card, so this only bounds changes made
// outside the API. A short value would refill every active card once per period.
const SPOT_CARD_TTL: StdDuration = StdDuration::from_secs(600);
const SPOT_CARD_MAX_ENTRIES: usize = 20_000;
const SPOT_CARD_MAX_FORGOTTEN: usize = 4_096;

pub(crate) struct CachedSpotCard {
    spot: Spot,
    expires_at: Instant,
}

#[derive(Default)]
pub(crate) struct SpotCardStore {
    pub(crate) entries: HashMap<String, CachedSpotCard>,
    pub(crate) generation: u64,
    last_full_clear: u64,
    forgotten: HashMap<String, u64>,
}

#[derive(Debug, FromRow)]
pub(crate) struct SpotPick {
    pub(crate) id: String,
    pub(crate) mine: bool,
}

#[derive(Default)]
struct ViewerSpotFlags {
    liked: HashSet<String>,
    saved: HashSet<String>,
    shadowed_spots: HashSet<String>,
    shadowed_replies: HashMap<String, i64>,
}

// A card is what every viewer sees of a spot: content, author and counts. Which
// spots a viewer may see is always decided live by the query that picks the ids,
// so a block, a hide or an expiry never waits for a card to age out. Card counts
// leave out shadowbanned replies; the replies this viewer may still see (their
// own, or all of them for the operator) are added back per viewer.
pub(crate) async fn spot_cards_for_viewer(
    state: &AppState,
    viewer_id: &str,
    picks: &[(String, bool)],
) -> Result<HashMap<String, Spot>, ApiError> {
    let ids: Vec<String> = picks.iter().map(|(id, _)| id.clone()).collect();
    let mut cards = HashMap::with_capacity(ids.len());
    let mut missing = Vec::new();
    let generation = {
        let store = state.spot_cards.read().await;
        let now = Instant::now();
        for id in &ids {
            match store.entries.get(id) {
                Some(entry) if entry.expires_at > now => {
                    cards.insert(id.clone(), entry.spot.clone());
                }
                _ => missing.push(id.clone()),
            }
        }
        store.generation
    };
    if !missing.is_empty() {
        let loaded = load_spot_cards(&state.db, &missing).await?;
        remember_spot_cards(state, generation, &loaded).await;
        cards.extend(loaded.into_iter().map(|spot| (spot.id.clone(), spot)));
    }

    let operator = sees_shadowed_content(state, viewer_id);
    let flags = viewer_spot_flags(&state.db, viewer_id, &ids, operator).await?;
    for (id, card) in &mut cards {
        card.liked = flags.liked.contains(id);
        card.saved = flags.saved.contains(id);
        card.author_shadowed = flags.shadowed_spots.contains(id);
        card.replies_count += flags.shadowed_replies.get(id).copied().unwrap_or(0);
    }
    for (id, mine) in picks {
        if let Some(card) = cards.get_mut(id) {
            card.mine = *mine;
        }
    }
    crate::routes::mentions::drop_blocked_mentions(&state.db, viewer_id, &mut cards).await?;
    Ok(cards)
}

async fn load_spot_cards(db: &PgPool, ids: &[String]) -> Result<Vec<Spot>, ApiError> {
    sqlx::query_as::<_, Spot>(
        "SELECT
            s.id,
            s.latitude,
            s.longitude,
            s.caption,
            s.topics,
            s.is_meetup,
            s.meetup_at,
            s.meetup_starts_at,
            s.image_url,
            s.media_kind,
            s.media_url,
            s.media_mime,
            s.image_width,
            s.image_height,
            s.extra_pictures,
            s.is_anonymous,
            CASE WHEN s.is_anonymous THEN '' ELSE s.author_id END AS author_id,
            CASE WHEN s.is_anonymous THEN 'anonimowy' ELSE COALESCE(up.handle, 'u_' || substr(md5(s.author_id), 1, 18)) END AS author_handle,
            CASE WHEN s.is_anonymous THEN 'Anonimowy wpis' ELSE COALESCE(up.display_name, s.author_name) END AS author_name,
            CASE WHEN s.is_anonymous THEN NULL ELSE COALESCE(up.avatar_url, s.author_avatar) END AS author_avatar,
            s.created_at,
            s.expires_at,
            s.visibility,
            FALSE AS mine,
            (SELECT COUNT(*) FROM likes lc
             WHERE lc.spot_id = s.id
               AND lc.user_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)) AS likes_count,
            (SELECT COUNT(*) FROM spot_saves sc
             WHERE sc.spot_id = s.id
               AND sc.user_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)) AS saves_count,
            (SELECT COUNT(*) FROM replies rc
             WHERE rc.spot_id = s.id AND rc.moderation_hidden_at IS NULL
               AND rc.author_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
               AND rc.author_id NOT IN (SELECT user_id FROM bespotted_shadowed_accounts)) AS replies_count,
            FALSE AS liked,
            FALSE AS saved,
            FALSE AS author_shadowed,
            bespotted_mentions_json(s.id, NULL) AS mentions
         FROM spots s
         LEFT JOIN user_profiles up ON up.user_id = s.author_id
         WHERE s.id = ANY($1)",
    )
    .bind(ids)
    .fetch_all(db)
    .await
    .map_err(ApiError::internal)
}

async fn viewer_spot_flags(
    db: &PgPool,
    viewer_id: &str,
    ids: &[String],
    operator: bool,
) -> Result<ViewerSpotFlags, ApiError> {
    let rows: Vec<(String, String)> = sqlx::query_as(
        "SELECT spot_id, 'liked' FROM likes
         WHERE user_id = $1 AND spot_id = ANY($2)
           AND user_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
         UNION ALL
         SELECT spot_id, 'saved' FROM spot_saves
         WHERE user_id = $1 AND spot_id = ANY($2)
           AND user_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
         UNION ALL
         SELECT r.spot_id, 'shadowed_reply'
         FROM bespotted_shadowed_accounts shadowed
         JOIN replies r ON r.author_id = shadowed.user_id
         WHERE (shadowed.user_id = $1 OR $3)
           AND r.spot_id = ANY($2) AND r.moderation_hidden_at IS NULL
           AND r.author_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
         UNION ALL
         SELECT s.id, 'shadowed_spot'
         FROM bespotted_shadowed_accounts shadowed
         JOIN spots s ON s.author_id = shadowed.user_id
         WHERE $3 AND s.id = ANY($2)",
    )
    .bind(viewer_id)
    .bind(ids)
    .bind(operator)
    .fetch_all(db)
    .await
    .map_err(ApiError::internal)?;
    let mut flags = ViewerSpotFlags::default();
    for (id, flag) in rows {
        match flag.as_str() {
            "liked" => {
                flags.liked.insert(id);
            }
            "saved" => {
                flags.saved.insert(id);
            }
            "shadowed_spot" => {
                flags.shadowed_spots.insert(id);
            }
            _ => *flags.shadowed_replies.entry(id).or_default() += 1,
        }
    }
    Ok(flags)
}

// A card read before a concurrent write must not outlive that write's
// invalidation. Only the spots written since the read are dropped: under steady
// writes a store-wide check would reject almost every load and the cache would
// never fill, which is worst exactly when the database is slowest.
pub(crate) async fn remember_spot_cards(state: &AppState, generation: u64, spots: &[Spot]) {
    let mut store = state.spot_cards.write().await;
    if generation < store.last_full_clear {
        return;
    }
    let now = Instant::now();
    if store.entries.len() + spots.len() > SPOT_CARD_MAX_ENTRIES {
        store.entries.retain(|_, entry| entry.expires_at > now);
        if store.entries.len() + spots.len() > SPOT_CARD_MAX_ENTRIES {
            store.entries.clear();
        }
    }
    for spot in spots {
        if store
            .forgotten
            .get(&spot.id)
            .is_some_and(|forgotten_at| *forgotten_at > generation)
        {
            continue;
        }
        store.entries.insert(
            spot.id.clone(),
            CachedSpotCard {
                spot: spot.clone(),
                expires_at: now + SPOT_CARD_TTL,
            },
        );
    }
}

pub(crate) async fn forget_spot_card(state: &AppState, spot_id: &str) {
    let mut store = state.spot_cards.write().await;
    store.entries.remove(spot_id);
    store.generation += 1;
    let generation = store.generation;
    if store.forgotten.len() >= SPOT_CARD_MAX_FORGOTTEN {
        store.forgotten.clear();
        store.last_full_clear = generation;
    }
    store.forgotten.insert(spot_id.to_owned(), generation);
}

// Anonymous cards carry no profile data and an empty author, so they stay.
pub(crate) async fn forget_spot_cards_by_author(state: &AppState, author_id: &str) {
    let mut store = state.spot_cards.write().await;
    store
        .entries
        .retain(|_, entry| entry.spot.author_id != author_id);
    mark_full_clear(&mut store);
}

pub(crate) async fn clear_spot_cards(state: &AppState) {
    let mut store = state.spot_cards.write().await;
    store.entries.clear();
    mark_full_clear(&mut store);
}

fn mark_full_clear(store: &mut SpotCardStore) {
    store.generation += 1;
    store.last_full_clear = store.generation;
    store.forgotten.clear();
}
