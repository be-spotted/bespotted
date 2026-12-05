use crate::*;
use aws_credential_types::Credentials;
use aws_sdk_s3::{
    Client,
    config::{Builder, Region},
    presigning::PresigningConfig,
    primitives::ByteStream,
};
use axum::http::{HeaderValue, header};
use sha2::{Digest, Sha256};
use std::{
    collections::HashSet,
    path::Path,
    sync::OnceLock,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

static MEDIA_STORE: OnceLock<Option<Arc<R2Store>>> = OnceLock::new();

#[derive(Clone)]
pub(crate) struct R2Store {
    client: Client,
    bucket: String,
}

pub(crate) async fn initialize_media_storage() -> Result<()> {
    let configured = match env::var("MEDIA_STORAGE_BACKEND")
        .unwrap_or_else(|_| "local".into())
        .trim()
        .to_ascii_lowercase()
        .as_str()
    {
        "local" => None,
        "r2" => Some(Arc::new(R2Store::from_env()?)),
        other => anyhow::bail!("MEDIA_STORAGE_BACKEND must be local or r2, got {other:?}"),
    };
    if let Some(store) = configured.as_deref() {
        store.verify_access().await?;
    }
    MEDIA_STORE
        .set(configured)
        .map_err(|_| anyhow::anyhow!("Media storage was already initialized"))
}

pub(crate) fn media_store() -> Option<&'static Arc<R2Store>> {
    MEDIA_STORE.get().and_then(Option::as_ref)
}

impl R2Store {
    pub(crate) fn from_env() -> Result<Self> {
        let endpoint = required_env("R2_ENDPOINT")?;
        let parsed_endpoint = reqwest::Url::parse(&endpoint)?;
        let is_eu_r2_endpoint = parsed_endpoint
            .host_str()
            .is_some_and(|host| host.ends_with(".eu.r2.cloudflarestorage.com"));
        if parsed_endpoint.scheme() != "https"
            || !is_eu_r2_endpoint
            || parsed_endpoint.path() != "/"
            || parsed_endpoint.query().is_some()
            || parsed_endpoint.fragment().is_some()
            || !parsed_endpoint.username().is_empty()
            || parsed_endpoint.password().is_some()
        {
            anyhow::bail!("R2_ENDPOINT must be an HTTPS EU Cloudflare R2 S3 endpoint");
        }
        let bucket = required_env("R2_BUCKET")?;
        let access_key = required_env("R2_ACCESS_KEY_ID")?;
        let secret_key = required_secret_file("R2_SECRET_ACCESS_KEY_FILE")?;
        Ok(Self::new(&parsed_endpoint, bucket, access_key, secret_key))
    }

    pub(crate) fn new(
        endpoint: &reqwest::Url,
        bucket: String,
        access_key: String,
        secret_key: String,
    ) -> Self {
        let credentials = Credentials::new(access_key, secret_key, None, None, "bespotted-r2");
        let config = Builder::new()
            .behavior_version_latest()
            .region(Region::new("auto"))
            .endpoint_url(endpoint.to_string())
            .credentials_provider(credentials)
            .force_path_style(true)
            .build();
        Self {
            client: Client::from_conf(config),
            bucket,
        }
    }

    pub(crate) async fn put(&self, key: &str, bytes: Vec<u8>, content_type: &str) -> Result<()> {
        self.client
            .put_object()
            .bucket(&self.bucket)
            .key(key)
            .content_type(content_type)
            .body(ByteStream::from(bytes))
            .send()
            .await?;
        Ok(())
    }

    async fn verify_access(&self) -> Result<()> {
        self.client
            .list_objects_v2()
            .bucket(&self.bucket)
            .max_keys(1)
            .send()
            .await?;
        Ok(())
    }

    pub(crate) async fn put_file(&self, key: &str, path: &Path, content_type: &str) -> Result<()> {
        let bytes = tokio::fs::read(path).await?;
        self.put(key, bytes, content_type).await
    }

    pub(crate) async fn verify_file(&self, key: &str, path: &Path) -> Result<()> {
        let local = tokio::fs::read(path).await?;
        let remote = self
            .client
            .get_object()
            .bucket(&self.bucket)
            .key(key)
            .send()
            .await?
            .body
            .collect()
            .await?
            .into_bytes();
        let local_hash = Sha256::digest(&local);
        let remote_hash = Sha256::digest(&remote);
        if local_hash.as_slice() != remote_hash.as_slice() {
            anyhow::bail!("R2 checksum did not match after upload");
        }
        Ok(())
    }

    pub(crate) async fn exists(&self, key: &str) -> Result<bool> {
        let head = self
            .client
            .head_object()
            .bucket(&self.bucket)
            .key(key)
            .send()
            .await;
        match head {
            Ok(_) => Ok(true),
            Err(error) if error.as_service_error().is_some_and(|e| e.is_not_found()) => Ok(false),
            Err(error) => Err(error.into()),
        }
    }

    pub(crate) async fn get(&self, key: &str) -> Result<Option<Vec<u8>>> {
        let object = self
            .client
            .get_object()
            .bucket(&self.bucket)
            .key(key)
            .send()
            .await;
        match object {
            Ok(object) => Ok(Some(object.body.collect().await?.into_bytes().to_vec())),
            Err(error) if error.as_service_error().is_some_and(|e| e.is_no_such_key()) => Ok(None),
            Err(error) => Err(error.into()),
        }
    }

    pub(crate) async fn list_keys(&self) -> Result<HashSet<String>> {
        let mut keys = HashSet::new();
        let mut continuation = None;
        loop {
            let mut request = self.client.list_objects_v2().bucket(&self.bucket);
            if let Some(token) = continuation.as_deref() {
                request = request.continuation_token(token);
            }
            let page = request.send().await?;
            keys.extend(
                page.contents()
                    .iter()
                    .filter_map(|o| o.key().map(str::to_owned)),
            );
            if !page.is_truncated().unwrap_or(false) {
                return Ok(keys);
            }
            continuation = page.next_continuation_token().map(str::to_owned);
            if continuation.is_none() {
                anyhow::bail!("R2 object listing was truncated without a continuation token");
            }
        }
    }

    pub(crate) async fn delete(&self, key: &str) -> Result<()> {
        self.client
            .delete_object()
            .bucket(&self.bucket)
            .key(key)
            .send()
            .await?;
        Ok(())
    }

    pub(crate) async fn list_orphans(
        &self,
        referenced: &HashSet<String>,
        grace: Duration,
        now: SystemTime,
    ) -> Result<(usize, Vec<String>)> {
        let cutoff = now
            .duration_since(UNIX_EPOCH)?
            .as_secs()
            .saturating_sub(grace.as_secs()) as i64;
        let mut continuation = None;
        let mut listed = 0;
        let mut orphans = Vec::new();
        loop {
            let mut request = self.client.list_objects_v2().bucket(&self.bucket);
            if let Some(token) = continuation.as_deref() {
                request = request.continuation_token(token);
            }
            let page = request.send().await?;
            for object in page.contents() {
                let Some(key) = object.key() else { continue };
                listed += 1;
                let Some(modified_at) = object.last_modified().map(|date| date.secs()) else {
                    continue;
                };
                if modified_at < cutoff && !referenced.contains(key) {
                    orphans.push(key.to_owned());
                }
            }
            if !page.is_truncated().unwrap_or(false) {
                break;
            }
            continuation = page.next_continuation_token().map(str::to_owned);
            if continuation.is_none() {
                anyhow::bail!("R2 object listing was truncated without a continuation token");
            }
        }
        Ok((listed, orphans))
    }

    pub(crate) async fn presigned_read_url(
        &self,
        key: &str,
        link: SignedLinkTime,
    ) -> Result<String> {
        let request = self
            .client
            .get_object()
            .bucket(&self.bucket)
            .key(key)
            .response_cache_control(r2_cache_control(link))
            .presigned(r2_presigning(link)?)
            .await?;
        Ok(request.uri().to_string())
    }

    pub(crate) async fn presigned_head_url(
        &self,
        key: &str,
        link: SignedLinkTime,
    ) -> Result<String> {
        let request = self
            .client
            .head_object()
            .bucket(&self.bucket)
            .key(key)
            .response_cache_control(r2_cache_control(link))
            .presigned(r2_presigning(link)?)
            .await?;
        Ok(request.uri().to_string())
    }
}

pub(crate) async fn store_video_files(
    id: &str,
    video_path: &Path,
    thumbnail_path: &Path,
) -> Result<()> {
    let Some(store) = media_store() else {
        return Ok(());
    };
    let key = format!("media/{id}.mp4");
    let upload = async {
        store.put_file(&key, video_path, "video/mp4").await?;
        store
            .put_file(
                &format!("media/{id}-thumbnail.jpg"),
                thumbnail_path,
                "image/jpeg",
            )
            .await
    }
    .await;
    if let Err(error) = upload {
        let _ = store.delete(&key).await;
        let _ = tokio::fs::remove_file(video_path).await;
        let _ = tokio::fs::remove_file(thumbnail_path).await;
        return Err(error);
    }
    tokio::fs::remove_file(video_path).await?;
    tokio::fs::remove_file(thumbnail_path).await?;
    Ok(())
}

// Signing parameters are part of the R2 URL, so they may not change during
// the link's life; the cache lifetime is fixed for the same reason.
fn r2_presigning(link: SignedLinkTime) -> Result<PresigningConfig> {
    Ok(PresigningConfig::builder()
        .start_time(link.presigned_at_time())
        .expires_in(link.presigned_lifetime())
        .build()?)
}

fn r2_cache_control(link: SignedLinkTime) -> String {
    format!("private, max-age={}", link.presigned_lifetime().as_secs())
}

pub(crate) async fn redirect_to_r2_media(
    key: &str,
    link: SignedLinkTime,
    head: bool,
) -> Result<Response> {
    let store = media_store().context("R2 storage is not configured")?;
    let location = if head {
        store.presigned_head_url(key, link).await?
    } else {
        store.presigned_read_url(key, link).await?
    };
    media_redirect(&location, link)
}

// The redirect is cached like the bytes behind it. It differs from the CORS
// answer to the same URL, so the cache must keep the two apart by Origin.
pub(crate) fn media_redirect(location: &str, link: SignedLinkTime) -> Result<Response> {
    let mut response = StatusCode::TEMPORARY_REDIRECT.into_response();
    let headers = response.headers_mut();
    headers.insert(header::LOCATION, HeaderValue::from_str(location)?);
    headers.insert(
        header::CACHE_CONTROL,
        media_cache_control(link.remaining().as_secs()),
    );
    headers.append(header::VARY, HeaderValue::from_static("origin"));
    headers.insert(
        header::X_CONTENT_TYPE_OPTIONS,
        HeaderValue::from_static("nosniff"),
    );
    Ok(response)
}

// Only a picture is passed through, so a video or a large file still goes
// straight from R2.
pub(crate) fn is_proxied_picture(content_type: Option<&str>, length: Option<i64>) -> bool {
    content_type.is_some_and(|value| value.starts_with("image/"))
        && length.is_some_and(|value| (0..=MAX_IMAGE_UPLOAD_BYTES as i64).contains(&value))
}

pub(crate) async fn proxy_r2_picture(key: &str, link: SignedLinkTime) -> Result<Response> {
    let store = media_store().context("R2 storage is not configured")?;
    let object = store
        .client
        .get_object()
        .bucket(&store.bucket)
        .key(key)
        .send()
        .await?;
    let content_type = object.content_type().map(str::to_owned);
    if !is_proxied_picture(content_type.as_deref(), object.content_length()) {
        drop(object);
        return redirect_to_r2_media(key, link, false).await;
    }
    let bytes = object.body.collect().await?.into_bytes();
    let mut response = Response::new(Body::from(bytes));
    let headers = response.headers_mut();
    headers.insert(
        header::CONTENT_TYPE,
        HeaderValue::from_str(content_type.as_deref().unwrap_or_default())?,
    );
    headers.insert(
        header::CACHE_CONTROL,
        media_cache_control(link.remaining().as_secs()),
    );
    headers.append(header::VARY, HeaderValue::from_static("origin"));
    headers.insert(
        header::X_CONTENT_TYPE_OPTIONS,
        HeaderValue::from_static("nosniff"),
    );
    Ok(response)
}

pub(crate) fn required_env(name: &str) -> Result<String> {
    env::var(name)
        .ok()
        .map(|value| value.trim().to_owned())
        .filter(|value| !value.is_empty())
        .ok_or_else(|| anyhow::anyhow!("MEDIA_STORAGE_BACKEND=r2 requires {name}"))
}

fn required_secret_file(name: &str) -> Result<String> {
    let path = required_env(name)?;
    let value = std::fs::read_to_string(&path)
        .with_context(|| format!("Could not read secret file configured by {name}"))?;
    let value = value.trim().to_owned();
    if value.is_empty() {
        anyhow::bail!("Secret file configured by {name} is empty");
    }
    Ok(value)
}

pub(crate) async fn sweep_r2_orphans(
    referenced: &HashSet<String>,
    grace: StdDuration,
    now: SystemTime,
) -> Result<u64> {
    let Some(store) = media_store() else {
        return Ok(0);
    };
    let (listed, orphans) = store.list_orphans(referenced, grace, now).await?;
    if !approve_orphan_sweep("r2", referenced, listed, orphans.len()) {
        return Ok(0);
    }
    for key in &orphans {
        forget_stored_variant(key);
        store.delete(key).await?;
    }
    Ok(orphans.len() as u64)
}
