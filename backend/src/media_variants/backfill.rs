use super::{
    image_variant_keys, image_variant_path, size_stored_jpeg_blocking, store_variant_file,
};
use crate::*;
use std::collections::BTreeSet;
use std::path::Path as FilePath;

pub(crate) const BACKFILL_IMAGE_SIZES_FLAG: &str = "--backfill-image-sizes";
const DEFAULT_PICTURES_PER_SECOND: f64 = 2.0;
const PROGRESS_EVERY: usize = 25;

// Only pictures a viewer can still be shown get copies. A hidden post or a
// restricted account may hold material kept for the authorities, which must
// not be copied; restored, such a picture is served from its original.
const SHOWN_SPOTS: &str = "moderation_hidden_at IS NULL
    AND author_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)";
const SHOWN_SCHEDULED: &str =
    "author_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)";
const SHOWN_PROFILES: &str = "user_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)";

pub(crate) struct BackfillOptions {
    pub(crate) pictures_per_second: f64,
    pub(crate) limit: Option<usize>,
    pub(crate) dry_run: bool,
}

#[derive(Debug, Default)]
pub(crate) struct BackfillStats {
    pub(crate) pictures: usize,
    pub(crate) copies_stored: usize,
    pub(crate) dimensions_recorded: u64,
    pub(crate) originals_missing: usize,
    pub(crate) failed: usize,
}

fn parse_options(args: &[String]) -> Result<BackfillOptions> {
    let mut options = BackfillOptions {
        pictures_per_second: DEFAULT_PICTURES_PER_SECOND,
        limit: None,
        dry_run: false,
    };
    for argument in args {
        if let Some(value) = argument.strip_prefix("--rate=") {
            options.pictures_per_second = value
                .parse::<f64>()
                .ok()
                .filter(|rate| (0.1..=20.0).contains(rate))
                .context("--rate takes pictures per second, from 0.1 to 20")?;
        } else if let Some(value) = argument.strip_prefix("--limit=") {
            options.limit = Some(value.parse().context("--limit takes a number")?);
        } else if argument == "--dry-run" {
            options.dry_run = true;
        }
    }
    Ok(options)
}

async fn picture_keys(pool: &PgPool, query: &str) -> Result<Vec<String>> {
    let urls: Vec<String> = sqlx::query_scalar(&format!(
        "SELECT url FROM ({query}) pictures (url) WHERE url LIKE '/uploads/%'"
    ))
    .fetch_all(pool)
    .await?;
    Ok(urls
        .into_iter()
        .filter_map(|url| normalize_local_upload_url(&url))
        .filter_map(|url| url.strip_prefix("/uploads/").map(str::to_owned))
        .filter(|key| !image_variant_keys(key).is_empty())
        .collect())
}

async fn object_exists(stored: Option<&HashSet<String>>, key: &str) -> bool {
    match stored {
        Some(keys) => keys.contains(key),
        None => tokio::fs::try_exists(FilePath::new("uploads").join(key))
            .await
            .unwrap_or(false),
    }
}

async fn read_original(key: &str) -> Result<Option<Vec<u8>>> {
    if let Some(path) = resolve_upload_file(FilePath::new("uploads"), key).await {
        return Ok(Some(tokio::fs::read(path).await?));
    }
    match media_store() {
        Some(store) => store.get(key).await,
        None => Ok(None),
    }
}

async fn record_dimensions(pool: &PgPool, key: &str, width: u32, height: u32) -> Result<u64> {
    let url = format!("/uploads/{key}");
    let mut recorded = 0;
    for table in ["spots", "scheduled_spots"] {
        recorded += sqlx::query(&format!(
            "UPDATE {table} SET image_width = $2, image_height = $3
             WHERE image_url = $1 AND image_width IS NULL"
        ))
        .bind(&url)
        .bind(i32::try_from(width)?)
        .bind(i32::try_from(height)?)
        .execute(pool)
        .await?
        .rows_affected();
    }
    Ok(recorded)
}

/// Makes the missing sized copies of every stored picture and records missing
/// post picture sizes. It only adds copies: an original is never written,
/// moved or removed. Safe to stop and to run again, it skips finished work.
pub(crate) async fn backfill_image_sizes(args: &[String]) -> Result<()> {
    let options = parse_options(args)?;
    let pool = PgPoolOptions::new()
        .max_connections(2)
        .connect(&required_env("DATABASE_URL")?)
        .await?;
    initialize_media_storage().await?;
    let stats = run_image_size_backfill(&pool, &options).await;
    pool.close().await;
    let stats = stats?;
    if stats.failed > 0 {
        anyhow::bail!(
            "{} pictures failed; run the same command again to retry them",
            stats.failed
        );
    }
    Ok(())
}

pub(crate) async fn run_image_size_backfill(
    pool: &PgPool,
    options: &BackfillOptions,
) -> Result<BackfillStats> {
    let pictures: BTreeSet<String> = picture_keys(
        pool,
        &format!(
            "SELECT image_url FROM spots WHERE {SHOWN_SPOTS}
             UNION SELECT author_avatar FROM spots WHERE {SHOWN_SPOTS}
             UNION SELECT image_url FROM scheduled_spots WHERE {SHOWN_SCHEDULED}
             UNION SELECT avatar_url FROM user_profiles WHERE {SHOWN_PROFILES}
             UNION SELECT cover_url FROM user_profiles WHERE {SHOWN_PROFILES}"
        ),
    )
    .await?
    .into_iter()
    .collect();
    let unmeasured: HashSet<String> = picture_keys(
        pool,
        &format!(
            "SELECT image_url FROM spots WHERE image_width IS NULL AND {SHOWN_SPOTS}
             UNION SELECT image_url FROM scheduled_spots
             WHERE image_width IS NULL AND {SHOWN_SCHEDULED}"
        ),
    )
    .await?
    .into_iter()
    .collect();
    let stored = match media_store() {
        Some(store) => Some(store.list_keys().await?),
        None => None,
    };

    let mut work = Vec::new();
    for key in pictures.iter() {
        let mut missing = Vec::new();
        for variant in image_variant_keys(key) {
            if !object_exists(stored.as_ref(), &variant).await {
                missing.push(variant);
            }
        }
        if !missing.is_empty() || unmeasured.contains(key) {
            work.push((key.clone(), missing));
        }
    }
    if let Some(limit) = options.limit {
        work.truncate(limit);
    }
    let copies: usize = work.iter().map(|(_, missing)| missing.len()).sum();
    println!(
        "{} stored pictures, {} need work: {} storage reads, {} copies to store.",
        pictures.len(),
        work.len(),
        work.len(),
        copies
    );
    if options.dry_run {
        println!("Dry run: nothing was stored.");
        return Ok(BackfillStats::default());
    }

    let pause = StdDuration::from_secs_f64(1.0 / options.pictures_per_second);
    let mut stats = BackfillStats::default();
    let total = work.len();
    for (index, (key, missing)) in work.into_iter().enumerate() {
        let started = Instant::now();
        stats.pictures += 1;
        size_one(pool, &key, &missing, &mut stats).await;
        if (index + 1) % PROGRESS_EVERY == 0 || index + 1 == total {
            println!(
                "{}/{total} pictures: {} copies stored, {} sizes recorded, {} originals missing, {} failed.",
                index + 1,
                stats.copies_stored,
                stats.dimensions_recorded,
                stats.originals_missing,
                stats.failed
            );
        }
        tokio::time::sleep(pause.saturating_sub(started.elapsed())).await;
    }
    println!("Done. No original was changed.");
    Ok(stats)
}

async fn size_one(pool: &PgPool, key: &str, missing: &[String], stats: &mut BackfillStats) {
    let bytes = match read_original(key).await {
        Ok(Some(bytes)) => bytes,
        Ok(None) => {
            stats.originals_missing += 1;
            return;
        }
        Err(error) => {
            eprintln!("Could not read a stored picture: {error}");
            stats.failed += 1;
            return;
        }
    };
    let Some(sized) = size_stored_jpeg_blocking(bytes).await else {
        eprintln!("Could not decode a stored picture.");
        stats.failed += 1;
        return;
    };
    for file in sized.variants {
        let Some(copy_key) = image_variant_path(key, file.variant) else {
            continue;
        };
        if !missing.contains(&copy_key) {
            continue;
        }
        match store_variant_file(&copy_key, file.bytes).await {
            Ok(()) => stats.copies_stored += 1,
            Err(error) => {
                eprintln!("Could not store a sized copy: {error}");
                stats.failed += 1;
                return;
            }
        }
    }
    match record_dimensions(pool, key, sized.width, sized.height).await {
        Ok(recorded) => stats.dimensions_recorded += recorded,
        Err(error) => {
            eprintln!("Could not record a picture size: {error}");
            stats.failed += 1;
        }
    }
}
