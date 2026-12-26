use std::fs::{self, File};
use std::io::Write;
use std::path::Path;
use std::sync::atomic::AtomicBool;
use std::sync::Arc;

use tempfile::TempDir;

use crate::aggregator::build_storage_index;
use crate::cleanup::{create_cleanup_plan, execute_cleanup_plan};
use crate::detection::analyze_storage_index;
use crate::drives::WindowsDriveDiscovery;
use crate::history::AppDatabase;
use crate::ipc::{
    CleanupItemOutcome, CleanupMode, CreateCleanupPlanRequest, ExecuteCleanupRequest,
    ScanOptions, ScanStatus,
};
use crate::safety::is_hard_protected_path;
use crate::scanner::{FilesystemScanner, StandardFilesystemScanner};

#[test]
fn enforces_hard_protected_paths() {
    assert!(is_hard_protected_path(Path::new("C:\\Windows\\System32")).is_some());
    assert!(is_hard_protected_path(Path::new("C:\\Windows\\WinSxS")).is_some());
    assert!(is_hard_protected_path(Path::new("C:\\pagefile.sys")).is_some());
    assert!(is_hard_protected_path(Path::new("C:\\Users\\dior\\Documents")).is_some());
    assert!(is_hard_protected_path(Path::new("C:\\repo\\.git")).is_some());
    assert!(is_hard_protected_path(Path::new("C:\\Users\\dior\\AppData\\Local\\npm-cache")).is_none());

    // Extended-length \\?\ prefix must not bypass protection
    assert!(is_hard_protected_path(Path::new(r"\\?\C:\")).is_some());
    assert!(is_hard_protected_path(Path::new(r"\\?\C:\Windows")).is_some());
    assert!(is_hard_protected_path(Path::new(r"\\?\C:\Windows\System32")).is_some());
    assert!(is_hard_protected_path(Path::new(r"\\?\C:\Program Files")).is_some());
    assert!(is_hard_protected_path(Path::new(r"\\?\C:\Users")).is_some());
    assert!(is_hard_protected_path(Path::new(r"\\?\C:\Users\dior\Documents")).is_some());
    assert!(is_hard_protected_path(Path::new(r"\\?\C:\keys\id_rsa")).is_some());
    assert!(is_hard_protected_path(Path::new(r"\\?\C:\keys\server.pem")).is_some());
    assert!(is_hard_protected_path(Path::new(r"\\?\C:\cfg\credentials.json")).is_some());
    assert!(is_hard_protected_path(Path::new(r"\\?\C:\Users\dior\AppData\Local\Google\Chrome\User Data\Default")).is_some());
    assert!(is_hard_protected_path(Path::new(r"\\?\C:\Users\dior\AppData\Local\npm-cache")).is_none());
}

    #[test]
    fn permanent_cleanup_revalidates_and_records_audit() {
        let tmp = TempDir::new().unwrap();
        let file_a = tmp.path().join("cache_a.tmp");
        let file_b = tmp.path().join("cache_b.tmp");
        {
            let mut fa = File::create(&file_a).unwrap();
            fa.write_all(&vec![1u8; 4096]).unwrap();
            let mut fb = File::create(&file_b).unwrap();
            fb.write_all(&vec![2u8; 4096]).unwrap();
        }

        let scanner = StandardFilesystemScanner;
        let raw = scanner
            .scan(tmp.path(), &ScanOptions::default(), 4096, Arc::new(AtomicBool::new(false)), None)
            .unwrap();
        let index = build_storage_index(
            "clean-test".into(),
            tmp.path().to_string_lossy().to_string(),
            raw,
            None,
            ScanStatus::Completed,
            "2026-12-13T00:00:00Z".into(),
            Some("2026-12-13T00:00:01Z".into()),
            5,
        );
        let findings = analyze_storage_index(&index);
        let node_ids: Vec<u32> = index
            .nodes
            .iter()
            .filter(|n| n.parent_id.is_some())
            .map(|n| n.id)
            .collect();

        let (plan, stored) = create_cleanup_plan(
            &index,
            &findings.findings,
            &CreateCleanupPlanRequest {
                scan_id: "clean-test".into(),
                node_ids,
                mode: CleanupMode::PermanentDelete,
            },
        )
        .unwrap();

        assert_eq!(plan.eligible_count, 2);
        assert_eq!(plan.estimated_reclaimable_bytes, 8192);

        // Modify file_b between PLAN and EXECUTE -> should be skipped by revalidation!
        {
            let mut fb = File::create(&file_b).unwrap();
            fb.write_all(b"modified").unwrap();
        }

        let db = AppDatabase::open_in_memory().unwrap();
        let report = execute_cleanup_plan(
            &stored,
            &ExecuteCleanupRequest {
                plan_id: plan.plan_id.clone(),
                plan_checksum: plan.plan_checksum.clone(),
                confirmed: true,
                permanent_delete_confirmed: true,
            },
            &WindowsDriveDiscovery,
            Some(&db),
        )
        .unwrap();

        assert_eq!(report.succeeded_count, 1);
        assert_eq!(report.skipped_count, 1);
        assert_eq!(report.verified_reclaimed_bytes, 4096);
        assert!(!file_a.exists());
        assert!(file_b.exists());

        let logs = db.list_audit_logs(10).unwrap();
        assert_eq!(logs.len(), 1);
        assert_eq!(logs[0].verified_reclaimed_bytes, 4096);
    let _ = fs::remove_file(&file_b);
    let _ = CleanupItemOutcome::Succeeded;
}

#[test]
fn permanent_cleanup_deletes_nested_directory() {
    let tmp = TempDir::new().unwrap();
    let dir = tmp.path().join("cache_dir");
    let nested = dir.join("sub");
    fs::create_dir_all(&nested).unwrap();
    {
        let mut f = File::create(nested.join("item.bin")).unwrap();
        f.write_all(&vec![3u8; 4096]).unwrap();
    }

    let scanner = StandardFilesystemScanner;
    let raw = scanner
        .scan(tmp.path(), &ScanOptions::default(), 4096, Arc::new(AtomicBool::new(false)), None)
        .unwrap();
    let index = build_storage_index(
        "dir-clean-test".into(),
        tmp.path().to_string_lossy().to_string(),
        raw,
        None,
        ScanStatus::Completed,
        "2026-12-13T00:00:00Z".into(),
        Some("2026-12-13T00:00:01Z".into()),
        5,
    );
    let dir_node = index
        .nodes
        .iter()
        .find(|n| n.name == "cache_dir")
        .unwrap();

    let (plan, stored) = create_cleanup_plan(
        &index,
        &[],
        &CreateCleanupPlanRequest {
            scan_id: "dir-clean-test".into(),
            node_ids: vec![dir_node.id],
            mode: CleanupMode::PermanentDelete,
        },
    )
    .unwrap();

    let report = execute_cleanup_plan(
        &stored,
        &ExecuteCleanupRequest {
            plan_id: plan.plan_id,
            plan_checksum: plan.plan_checksum,
            confirmed: true,
            permanent_delete_confirmed: true,
        },
        &WindowsDriveDiscovery,
        None,
    )
    .unwrap();

    assert_eq!(report.succeeded_count, 1, "report: {report:?}");
    assert_eq!(report.verified_reclaimed_bytes, 4096);
    assert_eq!(report.moved_to_recycle_bytes, 0);
    assert!(!dir.exists());
}

#[test]
fn handle_disposition_deletes_file_and_blocks_protected_child_in_traversal() {
    let tmp = TempDir::new().unwrap();
    let lone = tmp.path().join("handle_delete_me.tmp");
    {
        let mut f = File::create(&lone).unwrap();
        f.write_all(b"abcdef").unwrap();
    }
    // Wrong expected length must refuse deletion
    let wrong_len = crate::cleanup::executor::verify_and_delete_file_no_reparse(&lone, Some(999));
    assert!(wrong_len.is_err());
    assert!(lone.exists());

    // Exact expected length deletes via SetFileInformationByHandle(FileDispositionInfo)
    crate::cleanup::executor::verify_and_delete_file_no_reparse(&lone, Some(6)).unwrap();
    assert!(!lone.exists());

    // Traversal must refuse directory containing a hard-protected child (.git)
    let repo_dir = tmp.path().join("fake_project");
    let git_dir = repo_dir.join(".git");
    fs::create_dir_all(&git_dir).unwrap();
    {
        let mut head = File::create(git_dir.join("HEAD")).unwrap();
        head.write_all(b"ref: refs/heads/main\n").unwrap();
    }
    let blocked = crate::cleanup::executor::safe_remove_dir_all_no_reparse(&repo_dir);
    assert!(blocked.is_err());
    assert!(git_dir.exists());
}

#[test]
fn recycle_bin_vs_permanent_delete_bytes_accounting() {
    let (reclaimed_rb, moved_rb) =
        crate::cleanup::executor::account_deleted_bytes(CleanupMode::RecycleBin, 16_384);
    assert_eq!(reclaimed_rb, 0);
    assert_eq!(moved_rb, 16_384);

    let (reclaimed_perm, moved_perm) =
        crate::cleanup::executor::account_deleted_bytes(CleanupMode::PermanentDelete, 16_384);
    assert_eq!(reclaimed_perm, 16_384);
    assert_eq!(moved_perm, 0);
}
