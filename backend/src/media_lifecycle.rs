use crate::*;
use std::{
    collections::HashSet,
    path::{Component, Path as FilePath, PathBuf},
    time::SystemTime,
};

const DEFAULT_SWEEP_SECONDS: u64 = 900;
const DEFAULT_ORPHAN_GRACE_SECONDS: u64 = 600;
const ORPHAN_SWEEP_ABORT_MIN_COUNT: usize = 50;
const ORPHAN_SWEEP_ABORT_MIN_PERCENT: usize = 20;

#[derive(Clone)]
pub(crate) struct MediaLifecycleConfig {
    root: PathBuf,
    sweep_interval: StdDuration,
    orphan_grace: StdDuration,
}

#[derive(Debug, Default)]
pub(crate) struct MediaSweepStats {
    pub(crate) avatar_snapshots_repaired: u64,
    pub(crate) orphan_files_removed: u64,
    pub(crate) orphan_objects_removed: u64,
}

impl MediaLifecycleConfig {
    pub(crate) fn from_env() -> Self {
        let sweep_seconds =
            env_duration("MEDIA_LIFECYCLE_SWEEP_SECONDS", DEFAULT_SWEEP_SECONDS).clamp(10, 3_600);
        let grace_seconds =
            env_duration("MEDIA_ORPHAN_GRACE_SECONDS", DEFAULT_ORPHAN_GRACE_SECONDS)
                .clamp(120, 86_400);
        Self {
            root: PathBuf::from("uploads"),
            sweep_interval: StdDuration::from_secs(sweep_seconds),
            orphan_grace: StdDuration::from_secs(grace_seconds),
        }
    }
}

pub(crate) fn spawn_media_lifecycle_worker(state: AppState, config: MediaLifecycleConfig) {
    tokio::spawn(async move {
        loop {
            match sweep_media_lifecycle(&state.db, &config.root, config.orphan_grace).await {
                Ok(stats) => {
                    if stats.avatar_snapshots_repaired > 0 {
                        clear_response_cache(&state).await;
                        clear_spot_cards(&state).await;
                    }
                    if stats.avatar_snapshots_repaired > 0
                        || stats.orphan_files_removed > 0
                        || stats.orphan_objects_removed > 0
                    {
                        tracing::info!(
                            avatar_snapshots_repaired = stats.avatar_snapshots_repaired,
                            orphan_files_removed = stats.orphan_files_removed,
                            orphan_objects_removed = stats.orphan_objects_removed,
                            "Media lifecycle sweep completed"
                        );
                    }
                }
                Err(error) => tracing::error!(%error, "Media lifecycle sweep failed"),
            }
            tokio::time::sleep(config.sweep_interval).await;
        }
    });
}

pub(crate) async fn sweep_media_lifecycle(
    db: &PgPool,
    root: &FilePath,
    orphan_grace: StdDuration,
) -> Result<MediaSweepStats> {
    let mut transaction = db.begin().await?;
    sqlx::query("SELECT set_config('bespotted.restriction_bypass', 'on', TRUE)")
        .execute(&mut *transaction)
        .await?;
    let repaired = sqlx::query(
        "UPDATE spots s
         SET author_avatar = up.avatar_url
         FROM user_profiles up
         WHERE s.author_id = up.user_id
           AND s.author_avatar IS DISTINCT FROM up.avatar_url",
    )
    .execute(&mut *transaction)
    .await?
    .rows_affected();
    transaction.commit().await?;

    let referenced = referenced_upload_paths(db).await?;
    let removed = remove_orphan_files(root, &referenced, orphan_grace, SystemTime::now()).await?;
    let removed_objects = sweep_r2_orphans(&referenced, orphan_grace, SystemTime::now()).await?;
    Ok(MediaSweepStats {
        avatar_snapshots_repaired: repaired,
        orphan_files_removed: removed,
        orphan_objects_removed: removed_objects,
    })
}

async fn referenced_upload_paths(db: &PgPool) -> Result<HashSet<String>> {
    let urls: Vec<String> = sqlx::query_scalar(&format!(
        "SELECT url FROM (
            SELECT image_url AS url FROM spots
            UNION SELECT media_url AS url FROM spots
            UNION SELECT image_url AS url FROM scheduled_spots
            UNION SELECT media_url AS url FROM scheduled_spots
            UNION {}
            UNION {}
            UNION SELECT author_avatar AS url FROM spots
            UNION SELECT avatar_url AS url FROM user_profiles
            UNION SELECT cover_url AS url FROM user_profiles
         ) media_urls
         WHERE url LIKE '/uploads/%'",
        extra_picture_urls_sql("spots", "TRUE"),
        extra_picture_urls_sql("scheduled_spots", "TRUE"),
    ))
    .fetch_all(db)
    .await?;
    Ok(urls
        .into_iter()
        .filter_map(|url| normalize_local_upload_url(&url))
        .filter_map(|url| url.strip_prefix("/uploads/").map(str::to_owned))
        .flat_map(|key| {
            let variants = image_variant_keys(&key);
            std::iter::once(key).chain(variants)
        })
        .collect())
}

// An empty or wrong database makes every stored object look orphaned, so a sweep
// that would delete a large share of storage is refused as a whole.
pub(crate) fn orphan_sweep_is_safe(referenced: usize, listed: usize, orphans: usize) -> bool {
    if orphans == 0 {
        return true;
    }
    // No stored object is referenced: the database does not describe this storage.
    if referenced == 0 || orphans >= listed {
        return false;
    }
    !(orphans > ORPHAN_SWEEP_ABORT_MIN_COUNT
        && orphans * 100 > listed * ORPHAN_SWEEP_ABORT_MIN_PERCENT)
}

pub(crate) fn approve_orphan_sweep(
    store: &str,
    referenced: &HashSet<String>,
    listed: usize,
    orphans: usize,
) -> bool {
    let safe = orphan_sweep_is_safe(referenced.len(), listed, orphans);
    if !safe && env::var("MEDIA_ORPHAN_SWEEP_ALLOW_LARGE").is_ok_and(|value| parse_bool(&value)) {
        tracing::warn!(
            store,
            orphans,
            "MEDIA_ORPHAN_SWEEP_ALLOW_LARGE is on: deleting a large share of storage"
        );
        return true;
    }
    if !safe {
        tracing::error!(
            store,
            referenced = referenced.len(),
            listed,
            orphans,
            "Media orphan sweep aborted: too many unreferenced objects, nothing was deleted"
        );
    }
    safe
}

pub(crate) async fn remove_orphan_files(
    root: &FilePath,
    referenced: &HashSet<String>,
    grace: StdDuration,
    now: SystemTime,
) -> Result<u64> {
    let (listed, orphans) = list_orphan_files(root, referenced, grace, now).await?;
    if !approve_orphan_sweep("local", referenced, listed, orphans.len()) {
        return Ok(0);
    }
    let mut removed = 0_u64;
    for path in orphans {
        match tokio::fs::remove_file(&path).await {
            Ok(()) => removed += 1,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(error) => {
                tracing::warn!(%error, path = %path.display(), "Could not remove orphan upload")
            }
        }
    }
    Ok(removed)
}

async fn list_orphan_files(
    root: &FilePath,
    referenced: &HashSet<String>,
    grace: StdDuration,
    now: SystemTime,
) -> Result<(usize, Vec<PathBuf>)> {
    let mut stack = vec![root.to_path_buf()];
    let mut listed = 0_usize;
    let mut orphans = Vec::new();
    while let Some(directory) = stack.pop() {
        let mut entries = match tokio::fs::read_dir(&directory).await {
            Ok(entries) => entries,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => continue,
            Err(error) => return Err(error.into()),
        };
        while let Some(entry) = entries.next_entry().await? {
            let file_type = entry.file_type().await?;
            if file_type.is_dir() {
                stack.push(entry.path());
                continue;
            }
            listed += 1;
            let Some(relative) = safe_relative_path(root, &entry.path()) else {
                continue;
            };
            if referenced.contains(&relative) {
                continue;
            }
            let metadata = entry.metadata().await?;
            let old_enough = metadata
                .modified()
                .ok()
                .and_then(|modified| now.duration_since(modified).ok())
                .is_some_and(|age| age >= grace);
            if old_enough {
                orphans.push(entry.path());
            }
        }
    }
    Ok((listed, orphans))
}

fn safe_relative_path(root: &FilePath, path: &FilePath) -> Option<String> {
    let relative = path.strip_prefix(root).ok()?;
    let mut parts = Vec::new();
    for component in relative.components() {
        let Component::Normal(value) = component else {
            return None;
        };
        parts.push(value.to_str()?.to_owned());
    }
    (!parts.is_empty()).then(|| parts.join("/"))
}

fn env_duration(name: &str, fallback: u64) -> u64 {
    env::var(name)
        .ok()
        .and_then(|value| value.trim().parse::<u64>().ok())
        .unwrap_or(fallback)
}
