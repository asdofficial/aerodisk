use std::collections::HashMap;
use std::path::PathBuf;

use chrono::Utc;
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::index::StorageIndex;
use crate::ipc::{
    CleanupMode, CleanupPlan, CleanupPlanItem, CreateCleanupPlanRequest, DetectionFinding,
    IpcError, NodeKind,
};
use crate::safety::evaluate_node_safety;

#[derive(Debug, Clone)]
pub struct TargetSnapshot {
    pub node_id: u32,
    pub path: PathBuf,
    pub kind: NodeKind,
    pub expected_logical_bytes: u64,
    pub expected_allocated_bytes: u64,
    pub expected_modified_at: Option<i64>,
}

#[derive(Debug, Clone)]
pub struct StoredCleanupPlan {
    pub plan_id: String,
    pub scan_id: String,
    pub scan_root: PathBuf,
    pub plan_checksum: String,
    pub mode: CleanupMode,
    pub targets: Vec<TargetSnapshot>,
    pub estimated_bytes: u64,
}

pub fn create_cleanup_plan(
    index: &StorageIndex,
    findings: &[DetectionFinding],
    request: &CreateCleanupPlanRequest,
) -> Result<(CleanupPlan, StoredCleanupPlan), IpcError> {
    if request.node_ids.is_empty() {
        return Err(IpcError::new("EMPTY_SELECTION", "No items selected for cleanup plan"));
    }

    let finding_map: HashMap<u32, &DetectionFinding> =
        findings.iter().map(|f| (f.node_id, f)).collect();

    let mut items = Vec::with_capacity(request.node_ids.len());
    let mut targets = Vec::new();
    let mut eligible_count = 0usize;
    let mut blocked_count = 0usize;
    let mut total_affected_files = 0u64;
    let mut estimated_reclaimable_bytes = 0u64;
    let reversible = request.mode == CleanupMode::RecycleBin;

    let mut hasher = Sha256::new();
    hasher.update(request.scan_id.as_bytes());
    hasher.update(match request.mode {
        CleanupMode::RecycleBin => b"recycleBin".as_slice(),
        CleanupMode::PermanentDelete => b"permanentDelete".as_slice(),
    });

    for &node_id in &request.node_ids {
        let node = index
            .nodes
            .get(node_id as usize)
            .ok_or_else(|| IpcError::new("NODE_NOT_FOUND", format!("Node {node_id} not found")))?;

        let node_path = index.build_node_path(node.id);
        let finding = finding_map.get(&node_id).copied();
        let (safety_level, eligible, block_reason) = evaluate_node_safety(node, &node_path, finding);

        if eligible {
            eligible_count += 1;
            total_affected_files = total_affected_files.saturating_add(node.file_count.max(1));
            estimated_reclaimable_bytes =
                estimated_reclaimable_bytes.saturating_add(node.allocated_bytes);

            hasher.update(node_path.as_bytes());
            hasher.update(node.allocated_bytes.to_le_bytes());

            targets.push(TargetSnapshot {
                node_id: node.id,
                path: PathBuf::from(&node_path),
                kind: node.kind,
                expected_logical_bytes: node.logical_bytes,
                expected_allocated_bytes: node.allocated_bytes,
                expected_modified_at: node.modified_at,
            });
        } else {
            blocked_count += 1;
        }

        items.push(CleanupPlanItem {
            node_id: node.id,
            path: node_path,
            name: node.name.clone(),
            kind: node.kind,
            file_count: node.file_count.max(if node.kind == NodeKind::File { 1 } else { 0 }),
            estimated_bytes: node.allocated_bytes,
            safety_level,
            eligible,
            block_reason,
            reason: finding
                .map(|f| f.explanation.clone())
                .unwrap_or_else(|| "User-selected item for manual review".to_string()),
            consequences: finding
                .map(|f| f.consequences.clone())
                .unwrap_or_else(|| "Selected item will be removed.".to_string()),
            requires_app_shutdown: finding.and_then(|f| f.requires_app_shutdown.clone()),
            reversible,
        });
    }

    let plan_id = Uuid::new_v4().to_string();
    let plan_checksum = format!("{:x}", hasher.finalize());
    let recycle_bin_note = if reversible {
        Some("Items sent to the Windows Recycle Bin may not immediately free disk space until the Recycle Bin is emptied.".to_string())
    } else {
        None
    };

    let plan = CleanupPlan {
        plan_id: plan_id.clone(),
        scan_id: request.scan_id.clone(),
        plan_checksum: plan_checksum.clone(),
        mode: request.mode,
        created_at: Utc::now().to_rfc3339(),
        items,
        eligible_count,
        blocked_count,
        total_affected_files,
        estimated_reclaimable_bytes,
        reversible,
        recycle_bin_note,
    };

    let stored = StoredCleanupPlan {
        plan_id,
        scan_id: request.scan_id.clone(),
        scan_root: PathBuf::from(&index.summary.root_path),
        plan_checksum,
        mode: request.mode,
        targets,
        estimated_bytes: estimated_reclaimable_bytes,
    };

    Ok((plan, stored))
}
