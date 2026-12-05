use super::*;
use std::time::SystemTime;

#[test]
fn orphan_sweep_refuses_empty_reference_set_and_large_shares() {
    assert!(orphan_sweep_is_safe(0, 0, 0));
    assert!(orphan_sweep_is_safe(0, 10, 0));
    assert!(!orphan_sweep_is_safe(0, 10, 1));
    assert!(orphan_sweep_is_safe(5, 10, 5));
    assert!(orphan_sweep_is_safe(5, 60, 50));
    assert!(!orphan_sweep_is_safe(5, 200, 51));
    assert!(orphan_sweep_is_safe(5, 300, 60));
    assert!(!orphan_sweep_is_safe(1_000, 1_000, 201));
}

async fn write_uploads(root: &std::path::Path, count: usize) {
    tokio::fs::create_dir_all(root).await.unwrap();
    for index in 0..count {
        tokio::fs::write(root.join(format!("file-{index}.jpg")), b"x")
            .await
            .unwrap();
    }
}

async fn remaining_files(root: &std::path::Path) -> usize {
    let mut entries = tokio::fs::read_dir(root).await.unwrap();
    let mut count = 0;
    while entries.next_entry().await.unwrap().is_some() {
        count += 1;
    }
    count
}

#[tokio::test]
async fn local_sweep_deletes_nothing_when_nothing_is_referenced() {
    let root = std::env::temp_dir().join(format!("bespotted-sweep-{}", Uuid::new_v4()));
    write_uploads(&root, 3).await;

    let removed = remove_orphan_files(&root, &HashSet::new(), StdDuration::ZERO, SystemTime::now())
        .await
        .unwrap();

    assert_eq!(removed, 0);
    assert_eq!(remaining_files(&root).await, 3);
    tokio::fs::remove_dir_all(root).await.unwrap();
}

#[tokio::test]
async fn local_sweep_aborts_before_deleting_a_large_share() {
    let root = std::env::temp_dir().join(format!("bespotted-sweep-{}", Uuid::new_v4()));
    write_uploads(&root, 60).await;
    let referenced = HashSet::from(["file-0.jpg".to_string()]);

    let removed = remove_orphan_files(&root, &referenced, StdDuration::ZERO, SystemTime::now())
        .await
        .unwrap();

    assert_eq!(removed, 0);
    assert_eq!(remaining_files(&root).await, 60);
    tokio::fs::remove_dir_all(root).await.unwrap();
}

#[tokio::test]
async fn local_sweep_removes_a_small_share_of_orphans() {
    let root = std::env::temp_dir().join(format!("bespotted-sweep-{}", Uuid::new_v4()));
    write_uploads(&root, 60).await;
    let referenced: HashSet<String> = (0..55).map(|index| format!("file-{index}.jpg")).collect();

    let removed = remove_orphan_files(&root, &referenced, StdDuration::ZERO, SystemTime::now())
        .await
        .unwrap();

    assert_eq!(removed, 5);
    assert_eq!(remaining_files(&root).await, 55);
    tokio::fs::remove_dir_all(root).await.unwrap();
}

#[test]
fn sweep_is_refused_when_no_stored_object_is_referenced() {
    assert!(!orphan_sweep_is_safe(3, 10, 10));
    assert!(orphan_sweep_is_safe(3, 10, 9));
}
