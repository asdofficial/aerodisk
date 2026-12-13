use std::collections::HashSet;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Instant, UNIX_EPOCH};

use crossbeam_channel as channel;

use crate::ipc::{NodeKind, ScanErrorEntry, ScanErrorKind, ScanOptions};
use crate::scanner::types::{
    FileMetadataFlags, FilesystemScanner, ProgressCallback, RawEntry, RawScanResult,
    ScanProgressSnapshot, ScannerError,
};
use crate::scanner::win_meta::{inspect_entry_metadata, to_extended_path};

pub struct StandardFilesystemScanner;

struct DirTask {
    dir_id: u32,
    path: PathBuf,
}

struct SharedState {
    next_id: AtomicU32,
    entries: Mutex<Vec<RawEntry>>,
    errors: Mutex<Vec<ScanErrorEntry>>,
    files_scanned: AtomicU64,
    dirs_scanned: AtomicU64,
    logical_bytes: AtomicU64,
    allocated_bytes: AtomicU64,
    hardlink_dedup_bytes: AtomicU64,
    cloud_placeholder_count: AtomicU64,
    cloud_placeholder_logical_bytes: AtomicU64,
    reparse_skipped_count: AtomicU64,
    inaccessible_count: AtomicU64,
    active_dirs: AtomicUsize,
    last_progress_ms: AtomicU64,
}

fn classify_io_error(err: &std::io::Error) -> ScanErrorKind {
    match err.kind() {
        ErrorKind::PermissionDenied => ScanErrorKind::PermissionDenied,
        ErrorKind::NotFound => ScanErrorKind::NotFound,
        _ => {
            if let Some(raw) = err.raw_os_error() {
                if raw == 32 || raw == 33 {
                    return ScanErrorKind::Locked;
                }
                if raw == 5 {
                    return ScanErrorKind::PermissionDenied;
                }
            }
            ScanErrorKind::IoError
        }
    }
}

fn modified_unix_secs(meta: &std::fs::Metadata) -> Option<i64> {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs() as i64)
}

impl FilesystemScanner for StandardFilesystemScanner {
    fn scan(
        &self,
        root: &Path,
        options: &ScanOptions,
        cluster_size: u64,
        cancel: Arc<AtomicBool>,
        on_progress: Option<&ProgressCallback>,
    ) -> Result<RawScanResult, ScannerError> {
        let ext_root = to_extended_path(root);
        let root_meta = std::fs::symlink_metadata(&ext_root)
            .map_err(|_| ScannerError::InvalidRoot(root.display().to_string()))?;

        if !root_meta.is_dir() {
            return Err(ScannerError::InvalidRoot(root.display().to_string()));
        }

        let root_name = root
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .filter(|n| !n.is_empty())
            .unwrap_or_else(|| root.to_string_lossy().to_string());

        let root_entry = RawEntry {
            id: 0,
            parent_id: None,
            name: root_name,
            kind: NodeKind::Directory,
            extension: None,
            logical_bytes: 0,
            allocated_bytes: 0,
            modified_at: modified_unix_secs(&root_meta),
            flags: FileMetadataFlags::default(),
            hardlink_id: None,
        };

        let shared = Arc::new(SharedState {
            next_id: AtomicU32::new(1),
            entries: Mutex::new(vec![root_entry]),
            errors: Mutex::new(Vec::new()),
            files_scanned: AtomicU64::new(0),
            dirs_scanned: AtomicU64::new(1),
            logical_bytes: AtomicU64::new(0),
            allocated_bytes: AtomicU64::new(0),
            hardlink_dedup_bytes: AtomicU64::new(0),
            cloud_placeholder_count: AtomicU64::new(0),
            cloud_placeholder_logical_bytes: AtomicU64::new(0),
            reparse_skipped_count: AtomicU64::new(0),
            inaccessible_count: AtomicU64::new(0),
            active_dirs: AtomicUsize::new(1),
            last_progress_ms: AtomicU64::new(0),
        });

        let (tx, rx) = channel::unbounded::<DirTask>();
        let _ = tx.send(DirTask {
            dir_id: 0,
            path: root.to_path_buf(),
        });

        let worker_count = options.max_workers.clamp(1, 16);
        let start_time = Instant::now();

        std::thread::scope(|scope| {
            for _ in 0..worker_count {
                let rx = rx.clone();
                let tx = tx.clone();
                let shared = Arc::clone(&shared);
                let cancel = Arc::clone(&cancel);

                scope.spawn(move || {
                    let mut local_seen_hardlinks: HashSet<(u32, u64)> = HashSet::new();
                    loop {
                        let task = match rx.recv_timeout(std::time::Duration::from_millis(15)) {
                            Ok(t) => t,
                            Err(channel::RecvTimeoutError::Timeout) => {
                                if shared.active_dirs.load(Ordering::Acquire) == 0 {
                                    break;
                                }
                                continue;
                            }
                            Err(channel::RecvTimeoutError::Disconnected) => break,
                        };
                        if cancel.load(Ordering::Relaxed) {
                            shared.active_dirs.fetch_sub(1, Ordering::AcqRel);
                            continue;
                        }

                        let ext_dir = to_extended_path(&task.path);
                        match std::fs::read_dir(&ext_dir) {
                            Ok(read_dir) => {
                                let mut local_entries = Vec::with_capacity(64);
                                for item in read_dir {
                                    if cancel.load(Ordering::Relaxed) {
                                        break;
                                    }
                                    let dir_entry = match item {
                                        Ok(e) => e,
                                        Err(err) => {
                                            shared.inaccessible_count.fetch_add(1, Ordering::Relaxed);
                                            if let Ok(mut errs) = shared.errors.lock() {
                                                errs.push(ScanErrorEntry {
                                                    path: task.path.to_string_lossy().to_string(),
                                                    kind: classify_io_error(&err),
                                                    message: err.to_string(),
                                                });
                                            }
                                            continue;
                                        }
                                    };

                                    let entry_name = dir_entry.file_name().to_string_lossy().to_string();
                                    let display_path = task.path.join(&entry_name);
                                    let ext_entry_path = to_extended_path(&display_path);

                                    let meta = match std::fs::symlink_metadata(&ext_entry_path) {
                                        Ok(m) => m,
                                        Err(err) => {
                                            shared.inaccessible_count.fetch_add(1, Ordering::Relaxed);
                                            if let Ok(mut errs) = shared.errors.lock() {
                                                errs.push(ScanErrorEntry {
                                                    path: display_path.to_string_lossy().to_string(),
                                                    kind: classify_io_error(&err),
                                                    message: err.to_string(),
                                                });
                                            }
                                            continue;
                                        }
                                    };

                                    let disk_info = inspect_entry_metadata(
                                        &ext_entry_path,
                                        &meta,
                                        cluster_size,
                                        options.detect_hardlinks,
                                    );

                                    if !options.include_hidden && disk_info.flags.is_hidden {
                                        continue;
                                    }

                                    let is_reparse = disk_info.flags.is_reparse_point;
                                    let is_dir = meta.is_dir();

                                    if is_reparse && !options.follow_reparse_points {
                                        shared.reparse_skipped_count.fetch_add(1, Ordering::Relaxed);
                                        let id = shared.next_id.fetch_add(1, Ordering::Relaxed);
                                        local_entries.push(RawEntry {
                                            id,
                                            parent_id: Some(task.dir_id),
                                            name: entry_name,
                                            kind: NodeKind::ReparsePoint,
                                            extension: None,
                                            logical_bytes: 0,
                                            allocated_bytes: 0,
                                            modified_at: modified_unix_secs(&meta),
                                            flags: disk_info.flags,
                                            hardlink_id: None,
                                        });
                                        if let Ok(mut errs) = shared.errors.lock() {
                                            errs.push(ScanErrorEntry {
                                                path: display_path.to_string_lossy().to_string(),
                                                kind: ScanErrorKind::ReparseSkipped,
                                                message: "Skipped reparse point / junction to prevent traversal cycles".to_string(),
                                            });
                                        }
                                        continue;
                                    }

                                    let id = shared.next_id.fetch_add(1, Ordering::Relaxed);
                                    if is_dir {
                                        shared.dirs_scanned.fetch_add(1, Ordering::Relaxed);
                                        local_entries.push(RawEntry {
                                            id,
                                            parent_id: Some(task.dir_id),
                                            name: entry_name,
                                            kind: NodeKind::Directory,
                                            extension: None,
                                            logical_bytes: 0,
                                            allocated_bytes: 0,
                                            modified_at: modified_unix_secs(&meta),
                                            flags: disk_info.flags,
                                            hardlink_id: None,
                                        });
                                        shared.active_dirs.fetch_add(1, Ordering::AcqRel);
                                        let _ = tx.send(DirTask {
                                            dir_id: id,
                                            path: display_path,
                                        });
                                    } else {
                                        let mut allocated = disk_info.allocated_bytes;
                                        let mut entry_hl_id = None;
                                        if let Some(hl_id) = disk_info.hardlink_id {
                                            if !local_seen_hardlinks.insert(hl_id) {
                                                shared.hardlink_dedup_bytes.fetch_add(allocated, Ordering::Relaxed);
                                                allocated = 0;
                                            } else {
                                                entry_hl_id = Some(hl_id);
                                            }
                                        }

                                        if disk_info.flags.is_cloud_placeholder {
                                            shared.cloud_placeholder_count.fetch_add(1, Ordering::Relaxed);
                                            shared.cloud_placeholder_logical_bytes.fetch_add(disk_info.logical_bytes, Ordering::Relaxed);
                                        }

                                        let extension = display_path
                                            .extension()
                                            .map(|e| e.to_string_lossy().to_lowercase());

                                        shared.files_scanned.fetch_add(1, Ordering::Relaxed);
                                        shared.logical_bytes.fetch_add(disk_info.logical_bytes, Ordering::Relaxed);
                                        shared.allocated_bytes.fetch_add(allocated, Ordering::Relaxed);

                                        local_entries.push(RawEntry {
                                            id,
                                            parent_id: Some(task.dir_id),
                                            name: entry_name,
                                            kind: NodeKind::File,
                                            extension,
                                            logical_bytes: disk_info.logical_bytes,
                                            allocated_bytes: allocated,
                                            modified_at: modified_unix_secs(&meta),
                                            flags: disk_info.flags,
                                            hardlink_id: entry_hl_id,
                                        });
                                    }
                                }

                                if !local_entries.is_empty() {
                                    if let Ok(mut all) = shared.entries.lock() {
                                        all.extend(local_entries);
                                    }
                                }
                            }
                            Err(err) => {
                                shared.inaccessible_count.fetch_add(1, Ordering::Relaxed);
                                if let Ok(mut errs) = shared.errors.lock() {
                                    errs.push(ScanErrorEntry {
                                        path: task.path.to_string_lossy().to_string(),
                                        kind: classify_io_error(&err),
                                        message: err.to_string(),
                                    });
                                }
                            }
                        }

                        if let Some(cb) = on_progress {
                            let elapsed = start_time.elapsed().as_millis() as u64;
                            let prev = shared.last_progress_ms.load(Ordering::Relaxed);
                            if elapsed.saturating_sub(prev) >= 120
                                && shared
                                    .last_progress_ms
                                    .compare_exchange(prev, elapsed, Ordering::Relaxed, Ordering::Relaxed)
                                    .is_ok()
                            {
                                cb(ScanProgressSnapshot {
                                    files_scanned: shared.files_scanned.load(Ordering::Relaxed),
                                    dirs_scanned: shared.dirs_scanned.load(Ordering::Relaxed),
                                    logical_bytes: shared.logical_bytes.load(Ordering::Relaxed),
                                    allocated_bytes: shared.allocated_bytes.load(Ordering::Relaxed),
                                    inaccessible_count: shared.inaccessible_count.load(Ordering::Relaxed),
                                    current_path: task.path.to_string_lossy().to_string(),
                                    elapsed_ms: elapsed,
                                });
                            }
                        }

                        shared.active_dirs.fetch_sub(1, Ordering::AcqRel);
                    }
                });
            }
            drop(tx);
        });

        let mut entries = std::mem::take(
            &mut *shared.entries.lock().map_err(|_| ScannerError::LockPoisoned)?,
        );
        let errors = std::mem::take(
            &mut *shared.errors.lock().map_err(|_| ScannerError::LockPoisoned)?,
        );

        let mut hardlink_dedup_bytes = shared.hardlink_dedup_bytes.load(Ordering::Relaxed);
        if options.detect_hardlinks {
            let mut global_seen: HashSet<(u32, u64)> = HashSet::new();
            for entry in &mut entries {
                if let Some(hl_id) = entry.hardlink_id {
                    if !global_seen.insert(hl_id) && entry.allocated_bytes > 0 {
                        hardlink_dedup_bytes =
                            hardlink_dedup_bytes.saturating_add(entry.allocated_bytes);
                        entry.allocated_bytes = 0;
                    }
                }
            }
        }

        Ok(RawScanResult {
            entries,
            errors,
            hardlink_dedup_bytes,
            cloud_placeholder_count: shared.cloud_placeholder_count.load(Ordering::Relaxed),
            cloud_placeholder_logical_bytes: shared
                .cloud_placeholder_logical_bytes
                .load(Ordering::Relaxed),
            reparse_skipped_count: shared.reparse_skipped_count.load(Ordering::Relaxed),
            cancelled: cancel.load(Ordering::Relaxed),
        })
    }
}
