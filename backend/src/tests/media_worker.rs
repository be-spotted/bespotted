use super::*;
use std::path::PathBuf;

fn temp_dir() -> PathBuf {
    let dir = env::temp_dir().join(format!("bespotted-worker-{}", Uuid::new_v4().simple()));
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

fn request(tool: &str, args: &[&str]) -> ToolRequest {
    ToolRequest {
        tool: tool.to_owned(),
        args: args.iter().map(|arg| (*arg).to_owned()).collect(),
    }
}

async fn start_worker(dir: &std::path::Path) -> PathBuf {
    let socket = dir.join("worker.sock");
    tokio::spawn(serve_media_worker(socket.clone()));
    for _ in 0..100 {
        if socket.exists() {
            return socket;
        }
        tokio::time::sleep(StdDuration::from_millis(10)).await;
    }
    panic!("the worker did not start");
}

#[tokio::test]
async fn the_worker_runs_only_the_media_tools() {
    let dir = temp_dir();
    let socket = start_worker(&dir).await;
    assert!(
        run_tool_on_worker(&socket, &request("sh", &["-c", "id"]))
            .await
            .is_err()
    );
    let version = run_tool_on_worker(&socket, &request("ffprobe", &["-version"]))
        .await
        .unwrap();
    assert!(version.success);
    assert!(version.stdout.contains("ffprobe version"));
    std::fs::remove_dir_all(dir).unwrap();
}

#[tokio::test]
async fn the_health_check_needs_a_living_worker() {
    let dir = temp_dir();
    assert!(check_media_worker(&dir.join("worker.sock")).await.is_err());
    let socket = start_worker(&dir).await;
    check_media_worker(&socket).await.unwrap();
    std::fs::remove_dir_all(dir).unwrap();
}

#[tokio::test]
async fn a_fifo_from_the_worker_cannot_block_the_api() {
    let dir = temp_dir();
    let fifo = dir.join("thumbnail.jpg");
    assert!(
        std::process::Command::new("mkfifo")
            .arg(&fifo)
            .status()
            .unwrap()
            .success()
    );
    let read = tokio::time::timeout(StdDuration::from_secs(5), read_worker_output(&fifo)).await;
    assert!(matches!(read, Ok(Err(_))));
    std::fs::remove_dir_all(dir).unwrap();
}

#[tokio::test]
async fn a_symlink_from_the_worker_is_never_followed() {
    let dir = temp_dir();
    let secret = dir.join("secret");
    std::fs::write(&secret, "sk_live_secret").unwrap();
    let link = dir.join("thumbnail.jpg");
    std::os::unix::fs::symlink(&secret, &link).unwrap();

    assert!(read_worker_output(&link).await.is_err());
    assert_eq!(
        read_worker_output(&secret).await.ok().flatten().as_deref(),
        Some(b"sk_live_secret".as_slice())
    );
    assert!(
        read_worker_output(&dir.join("missing"))
            .await
            .ok()
            .is_some_and(|bytes| bytes.is_none())
    );
    std::fs::remove_dir_all(dir).unwrap();
}
