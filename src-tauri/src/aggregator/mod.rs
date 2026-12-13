use std::collections::HashMap;

use crate::index::{StorageIndex, StorageNode};
use crate::ipc::{
    DataOrigin, DriveInfo, NodeKind, ScanStatus, ScanSummary, VolumeAccounting,
};
use crate::scanner::RawScanResult;

#[allow(clippy::too_many_arguments)]
pub fn build_storage_index(
    scan_id: String,
    root_path: String,
    raw: RawScanResult,
    drive_info: Option<&DriveInfo>,
    status: ScanStatus,
    started_at: String,
    finished_at: Option<String>,
    duration_ms: u64,
) -> StorageIndex {
    let mut id_map: HashMap<u32, usize> = HashMap::with_capacity(raw.entries.len());
    let mut nodes: Vec<StorageNode> = Vec::with_capacity(raw.entries.len());

    for (idx, entry) in raw.entries.into_iter().enumerate() {
        id_map.insert(entry.id, idx);
        nodes.push(StorageNode {
            id: idx as u32,
            parent_id: entry.parent_id,
            name: entry.name,
            kind: entry.kind,
            extension: entry.extension,
            logical_bytes: entry.logical_bytes,
            allocated_bytes: entry.allocated_bytes,
            file_count: if entry.kind == NodeKind::File { 1 } else { 0 },
            dir_count: 0,
            modified_at: entry.modified_at,
            is_hidden: entry.flags.is_hidden,
            is_system: entry.flags.is_system,
            is_reparse_point: entry.flags.is_reparse_point,
            is_cloud_placeholder: entry.flags.is_cloud_placeholder,
            is_sparse: entry.flags.is_sparse,
            is_compressed: entry.flags.is_compressed,
            children: Vec::new(),
        });
    }

    // Remap parent_ids to dense arena indices and build children lists.
    for i in 0..nodes.len() {
        let mapped_parent = nodes[i].parent_id.and_then(|pid| id_map.get(&pid).copied());
        nodes[i].parent_id = mapped_parent.map(|p| p as u32);
        if let Some(p_idx) = mapped_parent {
            nodes[p_idx].children.push(i as u32);
        }
    }

    // Iterative post-order traversal for bottom-up aggregation without stack overflow.
    if !nodes.is_empty() {
        let mut order = Vec::with_capacity(nodes.len());
        let mut stack = vec![0u32];
        while let Some(curr) = stack.pop() {
            order.push(curr);
            for &child in &nodes[curr as usize].children {
                stack.push(child);
            }
        }
        for &node_idx in order.iter().rev() {
            let idx = node_idx as usize;
            if let Some(p_id) = nodes[idx].parent_id {
                let p_idx = p_id as usize;
                let logical = nodes[idx].logical_bytes;
                let allocated = nodes[idx].allocated_bytes;
                let files = nodes[idx].file_count;
                let dirs = nodes[idx].dir_count
                    + if nodes[idx].kind == NodeKind::Directory {
                        1
                    } else {
                        0
                    };

                nodes[p_idx].logical_bytes = nodes[p_idx].logical_bytes.saturating_add(logical);
                nodes[p_idx].allocated_bytes =
                    nodes[p_idx].allocated_bytes.saturating_add(allocated);
                nodes[p_idx].file_count = nodes[p_idx].file_count.saturating_add(files);
                nodes[p_idx].dir_count = nodes[p_idx].dir_count.saturating_add(dirs);
            }
        }
    }

    let (total_logical, total_allocated, total_files, total_dirs) = if let Some(root) = nodes.first() {
        (
            root.logical_bytes,
            root.allocated_bytes,
            root.file_count,
            root.dir_count,
        )
    } else {
        (0, 0, 0, 0)
    };

    let (volume_total, volume_used, volume_free, is_full_volume_scan) = match drive_info {
        Some(d) => {
            let norm_root = root_path.trim_end_matches('\\').to_lowercase();
            let norm_mount = d.mount_point.trim_end_matches('\\').to_lowercase();
            (
                d.total_bytes,
                d.used_bytes,
                d.free_bytes,
                norm_root == norm_mount,
            )
        }
        None => (0, 0, 0, false),
    };

    let unaccounted_bytes = if is_full_volume_scan {
        volume_used.saturating_sub(total_allocated)
    } else {
        0
    };

    let accounting_note = if is_full_volume_scan {
        "Space not shown in your files is reserved by Windows, restore points, and protected system folders.".to_string()
    } else {
        "System and protected space is only calculated when scanning an entire drive.".to_string()
    };

    let inaccessible_count = raw
        .errors
        .iter()
        .filter(|e| e.kind != crate::ipc::ScanErrorKind::ReparseSkipped)
        .count() as u64;

    let summary = ScanSummary {
        scan_id,
        root_path,
        root_node_id: 0,
        status,
        data_origin: DataOrigin::LiveScan,
        started_at,
        finished_at,
        duration_ms,
        total_files,
        total_dirs,
        total_logical_bytes: total_logical,
        total_allocated_bytes: total_allocated,
        inaccessible_count,
        reparse_skipped_count: raw.reparse_skipped_count,
        volume_accounting: VolumeAccounting {
            is_full_volume_scan,
            volume_total_bytes: volume_total,
            volume_used_bytes: volume_used,
            volume_free_bytes: volume_free,
            scanned_logical_bytes: total_logical,
            scanned_allocated_bytes: total_allocated,
            hardlink_dedup_bytes: raw.hardlink_dedup_bytes,
            cloud_placeholder_count: raw.cloud_placeholder_count,
            cloud_placeholder_logical_bytes: raw.cloud_placeholder_logical_bytes,
            unaccounted_bytes,
            accounting_note,
        },
    };

    StorageIndex::new(nodes, raw.errors, summary)
}
