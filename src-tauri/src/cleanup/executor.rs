use std::path::Path;
use std::time::UNIX_EPOCH;

use chrono::Utc;
use uuid::Uuid;

use crate::drives::DriveDiscovery;
use crate::history::AppDatabase;
use crate::ipc::{
    AuditLogEntry, CleanupExecutionReport, CleanupItemOutcome, CleanupItemResult, CleanupMode,
    ExecuteCleanupRequest, IpcError, NodeKind,
};
use crate::safety::is_hard_protected_path;

use super::planner::StoredCleanupPlan;

pub fn execute_cleanup_plan(
    stored: &StoredCleanupPlan,
    request: &ExecuteCleanupRequest,
    drive_discovery: &dyn DriveDiscovery,
    db: Option<&AppDatabase>,
) -> Result<CleanupExecutionReport, IpcError> {
    if !request.confirmed {
        return Err(IpcError::new(
            "CONFIRMATION_REQUIRED",
            "Explicit user confirmation is required before executing cleanup",
        ));
    }
    if request.plan_checksum != stored.plan_checksum {
        return Err(IpcError::new(
            "CHECKSUM_MISMATCH",
            "Cleanup plan checksum mismatch; please re-preview the plan",
        ));
    }
    if stored.mode == CleanupMode::PermanentDelete && !request.permanent_delete_confirmed {
        return Err(IpcError::new(
            "PERMANENT_CONFIRM_REQUIRED",
            "Permanent deletion requires explicit secondary confirmation",
        ));
    }

    let canon_root = std::fs::canonicalize(&stored.scan_root).map_err(|e| {
        IpcError::new("INVALID_SCAN_ROOT", format!("Cannot canonicalize scan root: {e}"))
    })?;

    let mut results = Vec::with_capacity(stored.targets.len());
    let mut succeeded_count = 0usize;
    let mut skipped_count = 0usize;
    let mut failed_count = 0usize;
    let mut verified_reclaimed_bytes = 0u64;

    for target in &stored.targets {
        let path_str = target.path.to_string_lossy().to_string();

        // 1. Revalidate existence & reparse status
        let meta = match std::fs::symlink_metadata(&target.path) {
            Ok(m) => m,
            Err(_) => {
                skipped_count += 1;
                results.push(CleanupItemResult {
                    node_id: target.node_id,
                    path: path_str,
                    outcome: CleanupItemOutcome::Skipped,
                    reclaimed_bytes: 0,
                    message: "Target no longer exists".to_string(),
                });
                continue;
            }
        };

        if meta.file_type().is_symlink() {
            failed_count += 1;
            results.push(CleanupItemResult {
                node_id: target.node_id,
                path: path_str,
                outcome: CleanupItemOutcome::Blocked,
                reclaimed_bytes: 0,
                message: "Blocked: target became a symlink/reparse point".to_string(),
            });
            continue;
        }

        // 2. Canonicalize & verify boundary inside scan_root
        let canon_target = match std::fs::canonicalize(&target.path) {
            Ok(p) => p,
            Err(e) => {
                failed_count += 1;
                results.push(CleanupItemResult {
                    node_id: target.node_id,
                    path: path_str,
                    outcome: CleanupItemOutcome::Failed,
                    reclaimed_bytes: 0,
                    message: format!("Failed to resolve canonical path: {e}"),
                });
                continue;
            }
        };

        if !canon_target.starts_with(&canon_root) || canon_target == canon_root {
            failed_count += 1;
            results.push(CleanupItemResult {
                node_id: target.node_id,
                path: path_str,
                outcome: CleanupItemOutcome::Blocked,
                reclaimed_bytes: 0,
                message: "Blocked: target escapes scan root boundary".to_string(),
            });
            continue;
        }

        // 3. Re-check hard-protected paths on both raw and canonical paths
        if let Some(reason) = is_hard_protected_path(&target.path)
            .or_else(|| is_hard_protected_path(&canon_target))
        {
            failed_count += 1;
            results.push(CleanupItemResult {
                node_id: target.node_id,
                path: path_str,
                outcome: CleanupItemOutcome::Blocked,
                reclaimed_bytes: 0,
                message: format!("Blocked: {reason}"),
            });
            continue;
        }

        // 4. Verify file identity / modification state for files
        if target.kind == NodeKind::File {
            let current_mod = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_secs() as i64);
            if meta.len() != target.expected_logical_bytes || current_mod != target.expected_modified_at
            {
                skipped_count += 1;
                results.push(CleanupItemResult {
                    node_id: target.node_id,
                    path: path_str,
                    outcome: CleanupItemOutcome::Skipped,
                    reclaimed_bytes: 0,
                    message: "Skipped: file was modified since scan".to_string(),
                });
                continue;
            }
        }

        // 5. Execute validated deletion with handle-based reparse verification
        let exec_res = match stored.mode {
            CleanupMode::RecycleBin => verify_not_reparse_handle(&canon_target, meta.is_dir())
                .and_then(|()| trash::delete(&canon_target).map_err(|e| e.to_string())),
            CleanupMode::PermanentDelete => {
                if meta.is_dir() {
                    safe_remove_dir_all_no_reparse(&canon_target).map_err(|e| e.to_string())
                } else {
                    verify_and_delete_file_no_reparse(
                        &canon_target,
                        Some(target.expected_logical_bytes),
                    )
                }
            }
        };

        match exec_res {
            Ok(()) => {
                if !canon_target.exists() {
                    succeeded_count += 1;
                    verified_reclaimed_bytes =
                        verified_reclaimed_bytes.saturating_add(target.expected_allocated_bytes);
                    results.push(CleanupItemResult {
                        node_id: target.node_id,
                        path: path_str,
                        outcome: CleanupItemOutcome::Succeeded,
                        reclaimed_bytes: target.expected_allocated_bytes,
                        message: match stored.mode {
                            CleanupMode::RecycleBin => "Moved to Recycle Bin".to_string(),
                            CleanupMode::PermanentDelete => "Permanently deleted".to_string(),
                        },
                    });
                } else {
                    failed_count += 1;
                    results.push(CleanupItemResult {
                        node_id: target.node_id,
                        path: path_str,
                        outcome: CleanupItemOutcome::Failed,
                        reclaimed_bytes: 0,
                        message: "Target still exists after deletion attempt".to_string(),
                    });
                }
            }
            Err(err) => {
                failed_count += 1;
                results.push(CleanupItemResult {
                    node_id: target.node_id,
                    path: path_str,
                    outcome: CleanupItemOutcome::Failed,
                    reclaimed_bytes: 0,
                    message: format!("Deletion failed: {err}"),
                });
            }
        }
    }

    let remaining_free_bytes = drive_discovery
        .lookup_volume_for_path(&stored.scan_root)
        .map(|d| d.free_bytes);

    let audit_id = Uuid::new_v4().to_string();
    let executed_at = Utc::now().to_rfc3339();
    let recycle_bin_note = if stored.mode == CleanupMode::RecycleBin {
        Some("Items were moved to the Windows Recycle Bin. Disk space is fully reclaimed once the Recycle Bin is emptied.".to_string())
    } else {
        None
    };

    if let Some(database) = db {
        let _ = database.insert_audit_log(&AuditLogEntry {
            audit_id: audit_id.clone(),
            plan_id: stored.plan_id.clone(),
            executed_at: executed_at.clone(),
            mode: stored.mode,
            succeeded_count,
            skipped_count,
            failed_count,
            verified_reclaimed_bytes,
            summary: format!(
                "{succeeded_count} succeeded, {skipped_count} skipped, {failed_count} failed"
            ),
        });
    }

    Ok(CleanupExecutionReport {
        audit_id,
        plan_id: stored.plan_id.clone(),
        executed_at,
        mode: stored.mode,
        succeeded_count,
        skipped_count,
        failed_count,
        estimated_bytes: stored.estimated_bytes,
        verified_reclaimed_bytes,
        remaining_free_bytes,
        recycle_bin_note,
        results,
    })
}

#[cfg(windows)]
fn verify_not_reparse_handle(path: &Path, is_dir: bool) -> Result<(), String> {
    use std::os::windows::fs::OpenOptionsExt;
    use std::os::windows::io::AsRawHandle;
    use windows_sys::Win32::Storage::FileSystem::{
        GetFileInformationByHandle, BY_HANDLE_FILE_INFORMATION, FILE_ATTRIBUTE_REPARSE_POINT,
        FILE_FLAG_BACKUP_SEMANTICS, FILE_FLAG_OPEN_REPARSE_POINT, FILE_SHARE_DELETE,
        FILE_SHARE_READ, FILE_SHARE_WRITE,
    };

    let mut flags = FILE_FLAG_OPEN_REPARSE_POINT;
    if is_dir {
        flags |= FILE_FLAG_BACKUP_SEMANTICS;
    }
    let file = std::fs::OpenOptions::new()
        .access_mode(0)
        .share_mode(FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE)
        .custom_flags(flags)
        .open(path)
        .map_err(|e| format!("Failed to open target handle: {e}"))?;

    let mut info: BY_HANDLE_FILE_INFORMATION = unsafe { std::mem::zeroed() };
    let ok = unsafe { GetFileInformationByHandle(file.as_raw_handle() as _, &mut info) != 0 };
    if !ok {
        return Err("Failed to query target handle attributes".to_string());
    }
    if (info.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
        return Err("Blocked: target became a symlink/reparse point".to_string());
    }
    Ok(())
}

#[cfg(not(windows))]
fn verify_not_reparse_handle(path: &Path, _is_dir: bool) -> Result<(), String> {
    let meta = std::fs::symlink_metadata(path).map_err(|e| e.to_string())?;
    if meta.file_type().is_symlink() {
        return Err("Blocked: target became a symlink/reparse point".to_string());
    }
    Ok(())
}

#[cfg(windows)]
fn verify_and_delete_file_no_reparse(path: &Path, expected_len: Option<u64>) -> Result<(), String> {
    use std::os::windows::fs::OpenOptionsExt;
    use std::os::windows::io::AsRawHandle;
    use windows_sys::Win32::Storage::FileSystem::{
        GetFileInformationByHandle, BY_HANDLE_FILE_INFORMATION, FILE_ATTRIBUTE_REPARSE_POINT,
        FILE_FLAG_OPEN_REPARSE_POINT, FILE_SHARE_DELETE, FILE_SHARE_READ, FILE_SHARE_WRITE,
    };

    const ACCESS_DELETE: u32 = 0x0001_0000;
    const ACCESS_FILE_READ_ATTRIBUTES: u32 = 0x0080;

    let file = std::fs::OpenOptions::new()
        .access_mode(ACCESS_DELETE | ACCESS_FILE_READ_ATTRIBUTES)
        .share_mode(FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE)
        .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT)
        .open(path)
        .map_err(|e| format!("Failed to open file handle: {e}"))?;

    let mut info: BY_HANDLE_FILE_INFORMATION = unsafe { std::mem::zeroed() };
    let ok = unsafe { GetFileInformationByHandle(file.as_raw_handle() as _, &mut info) != 0 };
    if !ok {
        return Err("Failed to query file handle attributes".to_string());
    }
    if (info.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
        return Err("Blocked: target became a reparse point".to_string());
    }
    if let Some(exp) = expected_len {
        let actual_len = (u64::from(info.nFileSizeHigh) << 32) | u64::from(info.nFileSizeLow);
        if actual_len != exp {
            return Err("Skipped: file size changed before deletion".to_string());
        }
    }

    drop(file);
    std::fs::remove_file(path).map_err(|e| e.to_string())
}

#[cfg(not(windows))]
fn verify_and_delete_file_no_reparse(path: &Path, _expected_len: Option<u64>) -> Result<(), String> {
    std::fs::remove_file(path).map_err(|e| e.to_string())
}

#[cfg(windows)]
fn delete_empty_dir_no_reparse(path: &Path) -> std::io::Result<()> {
    use std::os::windows::fs::OpenOptionsExt;
    use std::os::windows::io::AsRawHandle;
    use windows_sys::Win32::Storage::FileSystem::{
        GetFileInformationByHandle, BY_HANDLE_FILE_INFORMATION, FILE_ATTRIBUTE_REPARSE_POINT,
        FILE_FLAG_BACKUP_SEMANTICS, FILE_FLAG_OPEN_REPARSE_POINT, FILE_SHARE_DELETE,
        FILE_SHARE_READ, FILE_SHARE_WRITE,
    };

    const ACCESS_DELETE: u32 = 0x0001_0000;
    const ACCESS_FILE_READ_ATTRIBUTES: u32 = 0x0080;

    let dir = std::fs::OpenOptions::new()
        .access_mode(ACCESS_DELETE | ACCESS_FILE_READ_ATTRIBUTES)
        .share_mode(FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE)
        .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT | FILE_FLAG_BACKUP_SEMANTICS)
        .open(path)?;

    let mut info: BY_HANDLE_FILE_INFORMATION = unsafe { std::mem::zeroed() };
    let ok = unsafe { GetFileInformationByHandle(dir.as_raw_handle() as _, &mut info) != 0 };
    if !ok {
        return Err(std::io::Error::last_os_error());
    }
    if (info.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
        return std::fs::remove_dir(path);
    }

    drop(dir);
    std::fs::remove_dir(path)
}

#[cfg(not(windows))]
fn delete_empty_dir_no_reparse(path: &Path) -> std::io::Result<()> {
    std::fs::remove_dir(path)
}

/// Recursively deletes a directory without following any nested symlinks or reparse points.
fn safe_remove_dir_all_no_reparse(dir: &Path) -> std::io::Result<()> {
    let mut stack = vec![(dir.to_path_buf(), false)];
    while let Some((curr, visited)) = stack.pop() {
        let meta = std::fs::symlink_metadata(&curr)?;
        if meta.file_type().is_symlink() {
            // Remove the link itself without descending into its target
            let _ = std::fs::remove_dir(&curr).or_else(|_| std::fs::remove_file(&curr));
            continue;
        }
        if !meta.is_dir() {
            verify_and_delete_file_no_reparse(&curr, None)
                .map_err(std::io::Error::other)?;
            continue;
        }
        if visited {
            delete_empty_dir_no_reparse(&curr)?;
        } else {
            stack.push((curr.clone(), true));
            for entry in std::fs::read_dir(&curr)? {
                let entry = entry?;
                stack.push((entry.path(), false));
            }
        }
    }
    Ok(())
}
