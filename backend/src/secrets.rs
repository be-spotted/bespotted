use crate::*;

pub(crate) fn load_optional_secret(
    value_env: &str,
    file_env: &str,
) -> anyhow::Result<Option<String>> {
    if let Some(value) = env::var(value_env)
        .ok()
        .map(|value| value.trim().to_owned())
        .filter(|value| !value.is_empty())
    {
        return Ok(Some(value));
    }
    let Some(path) = env::var(file_env)
        .ok()
        .map(|path| path.trim().to_owned())
        .filter(|path| !path.is_empty())
    else {
        return Ok(None);
    };
    read_secret_file(std::path::Path::new(&path))
        .with_context(|| format!("Could not load {value_env} from the configured credential file"))
}

fn read_secret_file(path: &std::path::Path) -> anyhow::Result<Option<String>> {
    let metadata = std::fs::metadata(path)?;
    if metadata.len() > 16 * 1024 {
        anyhow::bail!("Credential file is unexpectedly large");
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        if !secret_file_mode_is_acceptable(path, metadata.permissions().mode()) {
            anyhow::bail!("Credential file permissions are unsafe");
        }
    }
    let secret = std::fs::read_to_string(path)?.trim().to_owned();
    Ok((!secret.is_empty()).then_some(secret))
}

#[cfg(unix)]
pub(crate) fn secret_file_mode_is_acceptable(path: &std::path::Path, mode: u32) -> bool {
    let is_compose_secret = path.parent() == Some(std::path::Path::new("/run/secrets"));
    if is_compose_secret {
        // File-backed Docker Compose secrets are mounted read-only as 0444 and
        // are scoped to services that explicitly request them.
        mode & 0o222 == 0
    } else {
        mode & 0o077 == 0
    }
}
