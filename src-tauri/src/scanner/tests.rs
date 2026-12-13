use std::fs::{self, File};
use std::io::Write;
use std::sync::atomic::AtomicBool;
use std::sync::Arc;

use tempfile::TempDir;

use crate::aggregator::build_storage_index;
use crate::ipc::{
    LargestItemsQuery, NodeChildrenQuery, NodeKind, ScanOptions, ScanStatus, SortDirection,
    SortField,
};
use crate::scanner::{FilesystemScanner, StandardFilesystemScanner};

    #[test]
    fn scans_deeply_nested_unicode_and_empty_dirs() {
        let tmp = TempDir::new().unwrap();
        let mut deep = tmp.path().to_path_buf();
        for i in 0..35 {
            deep = deep.join(format!("lvl_{i}"));
        }
        fs::create_dir_all(&deep).unwrap();
        fs::create_dir_all(tmp.path().join("empty_folder")).unwrap();

        let unicode_file = deep.join("テスト_🚀_data.bin");
        let mut f = File::create(&unicode_file).unwrap();
        f.write_all(&vec![42u8; 5000]).unwrap();

        let scanner = StandardFilesystemScanner;
        let cancel = Arc::new(AtomicBool::new(false));
        let raw = scanner
            .scan(tmp.path(), &ScanOptions::default(), 4096, cancel, None)
            .unwrap();

        let index = build_storage_index(
            "test-scan".into(),
            tmp.path().to_string_lossy().to_string(),
            raw,
            None,
            ScanStatus::Completed,
            "2026-12-13T00:00:00Z".into(),
            Some("2026-12-13T00:00:01Z".into()),
            10,
        );

        assert_eq!(index.summary.total_files, 1);
        assert_eq!(index.summary.total_logical_bytes, 5000);
        assert_eq!(index.summary.total_allocated_bytes, 8192);
        assert!(index.summary.total_dirs >= 36);

        let largest = index.get_largest_items(
            NodeKind::File,
            &LargestItemsQuery {
                scan_id: "test-scan".into(),
                limit: 10,
                extension: Some("bin".into()),
                search: None,
            },
        );
        assert_eq!(largest.len(), 1);
        assert_eq!(largest[0].name, "テスト_🚀_data.bin");

        let root_children = index
            .get_children(&NodeChildrenQuery {
                scan_id: "test-scan".into(),
                node_id: 0,
                sort_by: SortField::AllocatedBytes,
                sort_dir: SortDirection::Desc,
                search: None,
                extension: None,
                offset: 0,
                limit: 50,
            })
            .unwrap();
        assert_eq!(root_children.total_count, 2);
    }

    #[test]
    fn deduplicates_hardlinks_for_allocated_size() {
        let tmp = TempDir::new().unwrap();
        let original = tmp.path().join("original.dat");
        let link = tmp.path().join("hardlink.dat");
        {
            let mut f = File::create(&original).unwrap();
            f.write_all(&vec![7u8; 8192]).unwrap();
        }
        if fs::hard_link(&original, &link).is_err() {
            // Skip if filesystem does not support hard links.
            return;
        }

        let scanner = StandardFilesystemScanner;
        let cancel = Arc::new(AtomicBool::new(false));
        let raw = scanner
            .scan(tmp.path(), &ScanOptions::default(), 4096, cancel, None)
            .unwrap();

        let index = build_storage_index(
            "hl-scan".into(),
            tmp.path().to_string_lossy().to_string(),
            raw,
            None,
            ScanStatus::Completed,
            "2026-12-13T00:00:00Z".into(),
            Some("2026-12-13T00:00:01Z".into()),
            5,
        );

        assert_eq!(index.summary.total_files, 2);
        assert_eq!(index.summary.total_logical_bytes, 16384);
        assert_eq!(index.summary.total_allocated_bytes, 8192);
        assert_eq!(index.summary.volume_accounting.hardlink_dedup_bytes, 8192);
    }

    #[test]
    fn respects_cancellation_token() {
        let tmp = TempDir::new().unwrap();
        let mut f = File::create(tmp.path().join("a.txt")).unwrap();
        f.write_all(b"hello").unwrap();

        let scanner = StandardFilesystemScanner;
        let cancel = Arc::new(AtomicBool::new(true));
        let raw = scanner
            .scan(tmp.path(), &ScanOptions::default(), 4096, cancel, None)
            .unwrap();

    assert!(raw.cancelled);
}
