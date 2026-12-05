use super::*;
use std::sync::atomic::{AtomicUsize, Ordering};

#[tokio::test]
async fn concurrent_cache_misses_use_one_loader() {
    let db = PgPoolOptions::new()
        .connect_lazy("postgres://bespotted:test@127.0.0.1:1/test")
        .unwrap();
    let state = test_state(db);
    let loader_calls = Arc::new(AtomicUsize::new(0));
    let mut tasks = Vec::new();

    for _ in 0..16 {
        let state = state.clone();
        let loader_calls = loader_calls.clone();
        tasks.push(tokio::spawn(async move {
            cached_json_payload(
                &state,
                "shared-key".into(),
                StdDuration::from_secs(10),
                || async move {
                    loader_calls.fetch_add(1, Ordering::SeqCst);
                    tokio::time::sleep(StdDuration::from_millis(20)).await;
                    Ok::<_, ApiError>(vec!["payload".to_string()])
                },
            )
            .await
            .unwrap()
        }));
    }

    for task in tasks {
        assert_eq!(task.await.unwrap(), vec!["payload"]);
    }
    assert_eq!(loader_calls.load(Ordering::SeqCst), 1);
}

fn cache_entry() -> CachedJsonPayload {
    CachedJsonPayload {
        bytes: b"[]".to_vec(),
        expires_at: Instant::now() + StdDuration::from_secs(60),
    }
}

#[tokio::test]
async fn clearing_a_user_drops_only_that_users_entries() {
    let db = PgPoolOptions::new()
        .connect_lazy("postgres://bespotted:test@127.0.0.1:1/test")
        .unwrap();
    let state = test_state(db);
    let keys = [
        "spots:v1:alice:Query { id: None }",
        "replies:v2:alice:spot-1:20:first",
        "user_spots:v2:alice:bob:Query { id: None }",
        "profile_search:v1:alice:ann:10",
        "spots:v1:alice2:Query { id: None }",
        "spots:v1:bob:Query { id: Some(\"alice\") }",
        "replies:v2:bob:alice:20:first",
        "public-feed",
    ];
    {
        let mut cache = state.response_cache.write().await;
        for key in keys {
            cache.insert(key.into(), cache_entry());
        }
    }

    clear_user_response_cache(&state, "alice").await;

    let mut left: Vec<String> = state.response_cache.read().await.keys().cloned().collect();
    left.sort();
    let mut expected = vec![
        "public-feed".to_string(),
        "replies:v2:bob:alice:20:first".to_string(),
        "spots:v1:alice2:Query { id: None }".to_string(),
        "spots:v1:bob:Query { id: Some(\"alice\") }".to_string(),
    ];
    expected.sort();
    assert_eq!(left, expected);
}

#[tokio::test]
async fn a_load_cleared_while_running_is_not_stored() {
    let db = PgPoolOptions::new()
        .connect_lazy("postgres://bespotted:test@127.0.0.1:1/test")
        .unwrap();
    let state = test_state(db);
    let load = |key: &'static str, release: tokio::sync::oneshot::Receiver<()>| {
        let state = state.clone();
        tokio::spawn(async move {
            cached_json_payload(&state, key.into(), StdDuration::from_secs(60), || async {
                release.await.unwrap();
                Ok::<_, ApiError>(vec!["read before the write".to_string()])
            })
            .await
            .unwrap()
        })
    };
    let (release_alice, alice_waits) = tokio::sync::oneshot::channel();
    let (release_bob, bob_waits) = tokio::sync::oneshot::channel();
    let alice = load("notifications:v1:alice:20", alice_waits);
    let bob = load("notifications:v1:bob:20", bob_waits);
    tokio::time::sleep(StdDuration::from_millis(20)).await;

    clear_user_response_cache(&state, "alice").await;
    release_alice.send(()).unwrap();
    release_bob.send(()).unwrap();
    alice.await.unwrap();
    bob.await.unwrap();

    let cache = state.response_cache.read().await;
    assert!(!cache.contains_key("notifications:v1:alice:20"));
    assert!(cache.contains_key("notifications:v1:bob:20"));
}
