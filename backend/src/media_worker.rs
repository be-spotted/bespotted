//! ffmpeg and ffprobe parse untrusted files. In production they run in a separate
//! container with no network and no secrets, and the API reaches it over a Unix
//! socket. Their output is untrusted too, see `read_worker_output`. A compromised
//! worker can still lie about a video's content, such as moderation frames, but it
//! holds nothing else to steal and cannot reach out.
use crate::*;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path as FilePath, PathBuf};
use std::process::Stdio;
use tokio::{
    io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader},
    net::{UnixListener, UnixStream},
    process::Command,
};

pub(crate) const MEDIA_WORKER_SOCKET_ENV: &str = "MEDIA_WORKER_SOCKET";
const MAX_MESSAGE_BYTES: u64 = 4 * 1024 * 1024;
const MAX_WORKER_JOBS: usize = 4;
const WORKER_JOB_DEADLINE: StdDuration = StdDuration::from_secs(120);

#[derive(Debug, Serialize, Deserialize)]
pub(crate) struct ToolRequest {
    pub(crate) tool: String,
    pub(crate) args: Vec<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub(crate) struct ToolOutput {
    pub(crate) success: bool,
    pub(crate) stdout: String,
    pub(crate) stderr: String,
}

pub(crate) async fn run_tool_process(request: &ToolRequest) -> anyhow::Result<ToolOutput> {
    let tool_path = match request.tool.as_str() {
        "ffmpeg" => media_tool_path("FFMPEG_PATH", "ffmpeg"),
        "ffprobe" => media_tool_path("FFPROBE_PATH", "ffprobe"),
        other => anyhow::bail!("Unknown media tool {other:?}"),
    };
    let mut command = Command::new(tool_path);
    command.args(&request.args).env_clear();
    if let Some(path) = env::var_os("PATH") {
        command.env("PATH", path);
    }
    let output = command
        .kill_on_drop(true)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .output()
        .await?;
    Ok(ToolOutput {
        success: output.status.success(),
        stdout: String::from_utf8_lossy(&output.stdout).into_owned(),
        stderr: String::from_utf8_lossy(&output.stderr)
            .chars()
            .take(1_000)
            .collect(),
    })
}

pub(crate) async fn run_tool_on_worker(
    socket: &FilePath,
    request: &ToolRequest,
) -> anyhow::Result<ToolOutput> {
    let mut stream = UnixStream::connect(socket).await?;
    let mut message = serde_json::to_vec(request)?;
    message.push(b'\n');
    stream.write_all(&message).await?;
    let mut response = Vec::new();
    stream
        .take(MAX_MESSAGE_BYTES)
        .read_to_end(&mut response)
        .await?;
    Ok(serde_json::from_slice(&response)?)
}

/// For the container healthcheck: a socket file alone survives a dead worker.
pub(crate) async fn check_media_worker(socket: &FilePath) -> anyhow::Result<()> {
    let request = ToolRequest {
        tool: "ffprobe".to_owned(),
        args: vec!["-version".to_owned()],
    };
    let output = run_tool_on_worker(socket, &request).await?;
    anyhow::ensure!(output.success, "ffprobe failed on the media worker");
    Ok(())
}

/// Serves until the process stops. Blocks the caller.
pub(crate) async fn run_media_worker(socket: PathBuf) -> anyhow::Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(tracing_subscriber::EnvFilter::from_default_env())
        .init();
    serve_media_worker(socket).await
}

pub(crate) async fn serve_media_worker(socket: PathBuf) -> anyhow::Result<()> {
    match tokio::fs::remove_file(&socket).await {
        Err(error) if error.kind() != std::io::ErrorKind::NotFound => return Err(error.into()),
        _ => {}
    }
    let listener = UnixListener::bind(&socket)?;
    std::fs::set_permissions(&socket, std::fs::Permissions::from_mode(0o600))?;
    let jobs = Arc::new(Semaphore::new(MAX_WORKER_JOBS));
    loop {
        let (stream, _) = listener.accept().await?;
        let permit = jobs.clone().acquire_owned().await?;
        tokio::spawn(async move {
            let _permit = permit;
            if let Err(error) = serve_job(stream).await {
                tracing::warn!(%error, "Media worker job failed");
            }
        });
    }
}

async fn serve_job(stream: UnixStream) -> anyhow::Result<()> {
    let mut reader = BufReader::new(stream);
    let mut line = String::new();
    (&mut reader)
        .take(MAX_MESSAGE_BYTES)
        .read_line(&mut line)
        .await?;
    let request: ToolRequest = serde_json::from_str(&line)?;
    let mut closed = [0u8; 1];
    // A closed connection means the API gave up, so the tool must stop too.
    let output = tokio::select! {
        output = tokio::time::timeout(WORKER_JOB_DEADLINE, run_tool_process(&request)) => output??,
        _ = reader.read(&mut closed) => anyhow::bail!("The API closed the connection"),
    };
    let mut stream = reader.into_inner();
    stream.write_all(&serde_json::to_vec(&output)?).await?;
    stream.shutdown().await?;
    Ok(())
}

/// Opens a file the worker wrote. A compromised worker could leave a symlink to a
/// secret in the API's filesystem, and the API would then publish it as media.
pub(crate) async fn read_worker_output(path: &FilePath) -> Result<Option<Vec<u8>>, ApiError> {
    let opened = tokio::fs::OpenOptions::new()
        .read(true)
        // O_NONBLOCK: opening a FIFO left there would otherwise never return.
        .custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK)
        .open(path)
        .await;
    let file = match opened {
        Ok(file) => file,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(ApiError::internal(error)),
    };
    if !file.metadata().await.map_err(ApiError::internal)?.is_file() {
        return Err(ApiError::internal("Media worker output is not a file"));
    }
    let mut bytes = Vec::new();
    file.take(MAX_VIDEO_UPLOAD_BYTES as u64 + 1)
        .read_to_end(&mut bytes)
        .await
        .map_err(ApiError::internal)?;
    if bytes.len() > MAX_VIDEO_UPLOAD_BYTES {
        return Err(ApiError::BadRequest(
            "Przetworzony film przekracza limit 25 MB.".into(),
        ));
    }
    Ok(Some(bytes))
}
