use crate::*;
use std::collections::BTreeSet;

pub(crate) async fn migrate_referenced_uploads(prune_local: bool) -> Result<()> {
    let database_url = required_env("DATABASE_URL")?;
    let pool = PgPoolOptions::new()
        .max_connections(2)
        .connect(&database_url)
        .await?;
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
    .fetch_all(&pool)
    .await?;
    pool.close().await;

    let keys: BTreeSet<String> = urls
        .into_iter()
        .filter_map(|url| normalize_local_upload_url(&url))
        .filter_map(|url| url.strip_prefix("/uploads/").map(str::to_owned))
        .collect();
    if keys.is_empty() {
        println!("No referenced local uploads found.");
        return Ok(());
    }

    let store = R2Store::from_env()?;
    let uploads_root = tokio::fs::canonicalize("uploads").await?;
    let mut verified_paths = Vec::with_capacity(keys.len());
    for key in &keys {
        let path = tokio::fs::canonicalize(uploads_root.join(key)).await?;
        if !path.starts_with(&uploads_root) || !path.is_file() {
            anyhow::bail!("Referenced local upload is unsafe; no objects were removed");
        }
        let content_type = match path.extension().and_then(|ext| ext.to_str()) {
            Some("jpg" | "jpeg") => "image/jpeg",
            Some("png") => "image/png",
            Some("webp") => "image/webp",
            Some("mp4") => "video/mp4",
            Some("mov") => "video/quicktime",
            Some("webm") => "video/webm",
            Some("mkv") => "video/x-matroska",
            _ => "application/octet-stream",
        };
        store.put_file(key, &path, content_type).await?;
        store.verify_file(key, &path).await?;
        verified_paths.push(path);
    }
    if prune_local {
        for path in &verified_paths {
            tokio::fs::remove_file(path).await?;
        }
    }
    println!(
        "Uploaded and SHA-256 verified {} referenced objects. Local copies {}.",
        keys.len(),
        if prune_local {
            "were removed"
        } else {
            "were preserved"
        }
    );
    Ok(())
}
