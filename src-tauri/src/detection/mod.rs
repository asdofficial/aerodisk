use std::collections::HashMap;

use crate::index::{StorageIndex, StorageNode};
use crate::ipc::{
    CategorySummary, DetectionConfidence, DetectionFinding, DetectionReport, NodeKind,
    SafetyLevel, StorageCategory,
};

pub const RULE_ENGINE_VERSION: &str = "1.0.0";
const MB: u64 = 1024 * 1024;
const GB: u64 = 1024 * MB;

pub fn analyze_storage_index(index: &StorageIndex) -> DetectionReport {
    let mut findings = Vec::new();

    for node in &index.nodes {
        if node.parent_id.is_none() || node.allocated_bytes == 0 {
            continue;
        }
        if let Some(finding) = classify_node(index, node) {
            findings.push(finding);
        }
    }

    findings.sort_by_key(|a| std::cmp::Reverse(a.allocated_bytes));

    let mut cat_totals: HashMap<StorageCategory, (u64, usize)> = HashMap::new();
    for f in &findings {
        let entry = cat_totals.entry(f.category).or_insert((0, 0));
        entry.0 = entry.0.saturating_add(f.allocated_bytes);
        entry.1 += 1;
    }

    let ordered_cats = [
        (StorageCategory::Windows, "Windows & System"),
        (StorageCategory::Development, "Development & Tooling"),
        (StorageCategory::AiCreative, "AI & Creative Workloads"),
        (StorageCategory::MobileVirtualization, "Mobile & Virtualization"),
        (StorageCategory::GeneralStorage, "General Large Storage"),
    ];

    let categories = ordered_cats
        .into_iter()
        .filter_map(|(cat, label)| {
            cat_totals.get(&cat).map(|&(total, count)| CategorySummary {
                category: cat,
                label: label.to_string(),
                total_allocated_bytes: total,
                finding_count: count,
            })
        })
        .collect();

    DetectionReport {
        scan_id: index.summary.scan_id.clone(),
        findings,
        categories,
    }
}

fn classify_node(index: &StorageIndex, node: &StorageNode) -> Option<DetectionFinding> {
    let lower_name = node.name.to_lowercase();
    let ext = node.extension.as_deref().unwrap_or("");
    let lower_path = if node.kind == NodeKind::Directory {
        index.build_node_path(node.id).replace('/', "\\").to_lowercase()
    } else {
        String::new()
    };

    // --- WINDOWS ---
    if lower_path.ends_with("\\windows\\winsxs") {
        return Some(make_finding(
            "win.winsxs",
            "Windows Component Store (WinSxS)",
            StorageCategory::Windows,
            DetectionConfidence::High,
            SafetyLevel::Protected,
            "Stores Windows component versions and servicing backups. Direct deletion breaks Windows Update and system integrity.",
            "Use Windows Disk Cleanup or DISM /Online /Cleanup-Image /StartComponentCleanup instead of direct deletion.",
            false,
            vec![],
            vec!["Never delete directly".into()],
            "Direct deletion can corrupt Windows servicing and prevent updates or boot.",
            None,
            index,
            node,
        ));
    }
    if lower_path.ends_with("\\windows.old") {
        return Some(make_finding(
            "win.windows_old",
            "Previous Windows Installation (Windows.old)",
            StorageCategory::Windows,
            DetectionConfidence::High,
            SafetyLevel::Protected,
            "Contains previous Windows installation files for rollback.",
            "Remove via Windows Settings > System > Storage > Temporary files.",
            false,
            vec![],
            vec!["Protected rollback data".into()],
            "Removes ability to roll back to the previous Windows version.",
            None,
            index,
            node,
        ));
    }
    if lower_path.ends_with("\\windows\\prefetch") {
        return Some(make_finding(
            "win.prefetch",
            "Windows Prefetch Cache",
            StorageCategory::Windows,
            DetectionConfidence::High,
            SafetyLevel::Protected,
            "Windows boot and application launch optimization cache.",
            "Leave intact; Windows manages Prefetch automatically.",
            false,
            vec![],
            vec!["Not a routine cleanup target".into()],
            "Clearing Prefetch temporarily slows application startup.",
            None,
            index,
            node,
        ));
    }
    if node.kind == NodeKind::File
        && (lower_name == "pagefile.sys" || lower_name == "hiberfil.sys" || lower_name == "swapfile.sys")
    {
        return Some(make_finding(
            "win.paging_hibernation",
            "Windows Paging / Hibernation File",
            StorageCategory::Windows,
            DetectionConfidence::High,
            SafetyLevel::Protected,
            "Active Windows virtual memory or hibernation state file.",
            "Manage via Windows System Properties (Virtual Memory) or powercfg.",
            false,
            vec![],
            vec!["Active system resource".into()],
            "Deleting or disabling can cause system instability or loss of hibernation.",
            None,
            index,
            node,
        ));
    }
    if lower_path.ends_with("\\windows\\softwaredistribution\\download") {
        return Some(make_finding(
            "win.update_cache",
            "Windows Update Download Cache",
            StorageCategory::Windows,
            DetectionConfidence::High,
            SafetyLevel::ReviewRequired,
            "Downloaded Windows Update installation packages.",
            "Review and clear only when no Windows Update installation is pending.",
            true,
            vec!["No active Windows Update install".into()],
            vec![],
            "Windows Update will re-download needed update packages if removed.",
            Some("Windows Update service".into()),
            index,
            node,
        ));
    }
    if lower_path.ends_with("\\appdata\\local\\temp") || lower_path.ends_with("\\windows\\temp") {
        return Some(make_finding(
            "win.temp_dirs",
            "Temporary Files Directory",
            StorageCategory::Windows,
            DetectionConfidence::High,
            SafetyLevel::ReviewRequired,
            "Contains temporary application and installer files. Active apps may hold locks on recent files.",
            "Review contents before cleaning; locked or active temp files will be skipped.",
            true,
            vec!["Close running installers and active apps".into()],
            vec!["Locked files are skipped".into()],
            "In-progress installers or unsaved temp sessions may be disrupted.",
            None,
            index,
            node,
        ));
    }
    if lower_path.ends_with("\\windows\\logs") {
        return Some(make_finding(
            "win.logs",
            "Windows Diagnostic & CBS Logs",
            StorageCategory::Windows,
            DetectionConfidence::High,
            SafetyLevel::ReviewRequired,
            "Windows servicing and diagnostic log files.",
            "Review before removing if troubleshooting recent OS issues.",
            true,
            vec![],
            vec![],
            "Removes historical Windows diagnostic logs.",
            None,
            index,
            node,
        ));
    }

    // --- DEVELOPMENT ---
    if node.kind == NodeKind::Directory && lower_name == ".git" {
        return Some(make_finding(
            "dev.git_repo",
            "Git Repository Metadata (.git)",
            StorageCategory::Development,
            DetectionConfidence::High,
            SafetyLevel::Protected,
            "Contains full Git commit history, branches, and repository configuration.",
            "Never delete via disk cleaner; use git gc or manage repositories manually.",
            false,
            vec![],
            vec!["Source control metadata".into()],
            "Permanent loss of local commit history and unpushed branches.",
            None,
            index,
            node,
        ));
    }
    if node.kind == NodeKind::Directory
        && (lower_name == "npm-cache" || lower_path.ends_with("\\npm\\cache") || lower_path.ends_with("\\pnpm\\store") || lower_path.ends_with("\\yarn\\cache"))
    {
        return Some(make_finding(
            "dev.pkg_caches",
            "JavaScript Package Manager Cache (npm/pnpm/Yarn)",
            StorageCategory::Development,
            DetectionConfidence::High,
            SafetyLevel::LowRisk,
            "Regenerable package download cache used by Node.js package managers.",
            "Safe to clean when no package install is running.",
            true,
            vec!["No active npm/pnpm/yarn install".into()],
            vec![],
            "Packages will be re-downloaded on future installs.",
            None,
            index,
            node,
        ));
    }
    if node.kind == NodeKind::Directory
        && (lower_path.ends_with("\\pip\\cache") || lower_path.ends_with("\\uv\\cache"))
    {
        return Some(make_finding(
            "dev.python_caches",
            "Python Package Cache (pip/uv)",
            StorageCategory::Development,
            DetectionConfidence::High,
            SafetyLevel::LowRisk,
            "Regenerable wheel and source archive cache for pip/uv.",
            "Safe to clean when no Python environment install is active.",
            true,
            vec!["No active pip/uv install".into()],
            vec![],
            "Wheels will be re-downloaded when installing packages.",
            None,
            index,
            node,
        ));
    }
    if node.kind == NodeKind::Directory && lower_path.ends_with("\\ms-playwright") {
        return Some(make_finding(
            "dev.playwright_browsers",
            "Playwright Browser Binaries",
            StorageCategory::Development,
            DetectionConfidence::High,
            SafetyLevel::LowRisk,
            "Downloaded headless browser binaries managed by Playwright.",
            "Clean if not actively running Playwright tests; re-install with npx playwright install.",
            true,
            vec!["No active Playwright test run".into()],
            vec![],
            "Browser tests will require re-downloading browser binaries.",
            None,
            index,
            node,
        ));
    }
    if node.kind == NodeKind::Directory && lower_name == "node_modules" && node.allocated_bytes >= 50 * MB {
        return Some(make_finding(
            "dev.node_modules",
            "Node.js Dependencies (node_modules)",
            StorageCategory::Development,
            DetectionConfidence::High,
            SafetyLevel::ReviewRequired,
            "Installed project dependencies. Regenerable via npm/pnpm/yarn install.",
            "Review whether this project is archived before removing node_modules.",
            true,
            vec!["Project dev server / IDE closed".into()],
            vec![],
            "Project will require running package install before building or running.",
            None,
            index,
            node,
        ));
    }
    if node.kind == NodeKind::Directory
        && (lower_name == "target" || lower_name == "dist" || lower_name == ".next" || lower_name == "__pycache__")
        && node.allocated_bytes >= 100 * MB
    {
        return Some(make_finding(
            "dev.build_artifacts",
            "Build & Compilation Artifacts",
            StorageCategory::Development,
            DetectionConfidence::Medium,
            SafetyLevel::ReviewRequired,
            "Compiled build outputs or bytecode caches.",
            "Review project status; safe to regenerate with a fresh build.",
            true,
            vec!["No active build running".into()],
            vec![],
            "Next build will recompile from scratch.",
            None,
            index,
            node,
        ));
    }
    if node.kind == NodeKind::Directory
        && (lower_name == ".opencode" || lower_name == ".codex" || lower_path.contains("\\.gemini\\antigravity\\scratch"))
    {
        return Some(make_finding(
            "dev.agent_artifacts",
            "AI Coding Agent Artifacts (OpenCode/Antigravity/Codex)",
            StorageCategory::Development,
            DetectionConfidence::Medium,
            SafetyLevel::ReviewRequired,
            "Workspace or temporary artifacts created by AI coding assistants. Never assumed inactive.",
            "Review manually before removing.",
            true,
            vec!["Verify no active agent session is using this directory".into()],
            vec![],
            "May remove active agent state or scratch scripts.",
            None,
            index,
            node,
        ));
    }

    // --- AI & CREATIVE ---
    if node.kind == NodeKind::Directory && lower_path.ends_with("\\.cache\\huggingface") {
        return Some(make_finding(
            "ai.huggingface_cache",
            "Hugging Face Model Cache",
            StorageCategory::AiCreative,
            DetectionConfidence::High,
            SafetyLevel::ReviewRequired,
            "Cached weights and tokenizers downloaded from Hugging Face Hub.",
            "Review which models are still needed; large weights take time to re-download.",
            true,
            vec![],
            vec![],
            "Models will need to be re-downloaded on next inference.",
            None,
            index,
            node,
        ));
    }
    if node.kind == NodeKind::File && (ext == "gguf" || ext == "safetensors") && node.allocated_bytes >= 500 * MB {
        return Some(make_finding(
            "ai.local_models",
            "Local AI Model Weights (.gguf / .safetensors)",
            StorageCategory::AiCreative,
            DetectionConfidence::High,
            SafetyLevel::HighImpact,
            "Large local AI model weight file.",
            "Review carefully before deleting; re-downloading multi-GB models is slow.",
            true,
            vec!["Close local LLM / ComfyUI runners".into()],
            vec![],
            "Local AI workflows using this model will stop working until re-downloaded.",
            None,
            index,
            node,
        ));
    }
    if node.kind == NodeKind::Directory && (lower_path.contains("\\nvidia\\glcache") || lower_path.contains("\\nvidia\\dxcache")) {
        return Some(make_finding(
            "creative.nvidia_shader_cache",
            "NVIDIA Shader Cache",
            StorageCategory::AiCreative,
            DetectionConfidence::High,
            SafetyLevel::LowRisk,
            "Compiled GPU shader cache. Automatically regenerated by games and GPU apps.",
            "Safe to clean when games/3D apps are closed.",
            true,
            vec!["Close games and 3D applications".into()],
            vec![],
            "First launch of games may briefly recompile shaders.",
            None,
            index,
            node,
        ));
    }

    // --- MOBILE & VIRTUALIZATION ---
    if node.kind == NodeKind::Directory && lower_path.contains("\\mobilesync\\backup") {
        return Some(make_finding(
            "mobile.apple_backups",
            "Apple iOS/iPadOS Device Backup",
            StorageCategory::MobileVirtualization,
            DetectionConfidence::High,
            SafetyLevel::HighImpact,
            "Local backup of an iPhone or iPad.",
            "Manage or remove via Apple Devices / iTunes instead of raw file deletion.",
            false,
            vec![],
            vec!["Personal device backup".into()],
            "Permanent loss of local iOS device backup.",
            None,
            index,
            node,
        ));
    }
    if node.kind == NodeKind::File && (ext == "vhdx" || ext == "vmdk" || ext == "vdi") {
        return Some(make_finding(
            "virt.virtual_disks",
            "Virtual Disk Image (WSL / Docker / VM)",
            StorageCategory::MobileVirtualization,
            DetectionConfidence::High,
            SafetyLevel::HighImpact,
            "Virtual machine, Docker, or WSL2 disk image.",
            "Compact via Optimize-VHD / wsl --manage or clean inside Docker Desktop; do not delete blindly.",
            false,
            vec![],
            vec!["Virtual disk image".into()],
            "Deleting destroys all containers, Linux distros, or VM data inside.",
            None,
            index,
            node,
        ));
    }

    // --- GENERAL LARGE STORAGE ---
    if node.kind == NodeKind::File && (ext == "mp4" || ext == "mov" || ext == "mkv") && node.allocated_bytes >= 500 * MB {
        return Some(make_finding(
            "gen.large_videos",
            "Large Video File",
            StorageCategory::GeneralStorage,
            DetectionConfidence::Medium,
            SafetyLevel::HighImpact,
            "Large video media file.",
            "Review manually; personal or project media is never auto-deleted.",
            true,
            vec![],
            vec![],
            "Permanent loss of media if not backed up.",
            None,
            index,
            node,
        ));
    }
    if node.kind == NodeKind::File && (ext == "iso" || ext == "zip" || ext == "7z" || ext == "zst" || ext == "rar") && node.allocated_bytes >= 500 * MB {
        return Some(make_finding(
            "gen.large_archives",
            "Large Archive or Disk Image",
            StorageCategory::GeneralStorage,
            DetectionConfidence::Medium,
            SafetyLevel::ReviewRequired,
            "Large compressed archive or ISO image.",
            "Verify contents are extracted or backed up before removing.",
            true,
            vec![],
            vec![],
            "Removes archive or installation media.",
            None,
            index,
            node,
        ));
    }
    if node.kind == NodeKind::File && node.allocated_bytes >= GB {
        return Some(make_finding(
            "gen.unknown_large_file",
            "Unclassified Large File (>= 1 GB)",
            StorageCategory::GeneralStorage,
            DetectionConfidence::Low,
            SafetyLevel::ReviewRequired,
            "Large file that did not match a specific application rule.",
            "Inspect file purpose before taking any action.",
            true,
            vec![],
            vec![],
            "Unknown impact; manual review required.",
            None,
            index,
            node,
        ));
    }

    None
}

#[allow(clippy::too_many_arguments)]
fn make_finding(
    rule_id: &str,
    display_name: &str,
    category: StorageCategory,
    confidence: DetectionConfidence,
    safety_level: SafetyLevel,
    explanation: &str,
    recommended_action: &str,
    cleanup_eligible: bool,
    preconditions: Vec<String>,
    exclusions: Vec<String>,
    consequences: &str,
    requires_app_shutdown: Option<String>,
    index: &StorageIndex,
    node: &StorageNode,
) -> DetectionFinding {
    DetectionFinding {
        rule_id: rule_id.to_string(),
        rule_version: RULE_ENGINE_VERSION.to_string(),
        display_name: display_name.to_string(),
        category,
        confidence,
        safety_level,
        explanation: explanation.to_string(),
        recommended_action: recommended_action.to_string(),
        cleanup_eligible,
        preconditions,
        exclusions,
        consequences: consequences.to_string(),
        requires_app_shutdown,
        node_id: node.id,
        path: index.build_node_path(node.id),
        allocated_bytes: node.allocated_bytes,
        logical_bytes: node.logical_bytes,
        file_count: node.file_count,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ipc::{DataOrigin, ScanStatus, ScanSummary, VolumeAccounting};

    fn dummy_summary() -> ScanSummary {
        ScanSummary {
            scan_id: "s1".into(),
            root_path: "C:\\".into(),
            root_node_id: 0,
            status: ScanStatus::Completed,
            data_origin: DataOrigin::LiveScan,
            started_at: "".into(),
            finished_at: None,
            duration_ms: 0,
            total_files: 0,
            total_dirs: 0,
            total_logical_bytes: 0,
            total_allocated_bytes: 0,
            inaccessible_count: 0,
            reparse_skipped_count: 0,
            volume_accounting: VolumeAccounting {
                is_full_volume_scan: true,
                volume_total_bytes: 1000,
                volume_used_bytes: 500,
                volume_free_bytes: 500,
                scanned_logical_bytes: 0,
                scanned_allocated_bytes: 0,
                hardlink_dedup_bytes: 0,
                cloud_placeholder_count: 0,
                cloud_placeholder_logical_bytes: 0,
                unaccounted_bytes: 0,
                accounting_note: String::new(),
            },
        }
    }

    #[test]
    fn classifies_protected_and_low_risk_conservatively() {
        let nodes = vec![
            StorageNode {
                id: 0, parent_id: None, name: "C:\\".into(),
                kind: NodeKind::Directory, extension: None, logical_bytes: 100, allocated_bytes: 100,
                file_count: 2, dir_count: 2, modified_at: None, is_hidden: false, is_system: false,
                is_reparse_point: false, is_cloud_placeholder: false, is_sparse: false, is_compressed: false, children: vec![1, 2],
            },
            StorageNode {
                id: 1, parent_id: Some(0), name: "Windows".into(),
                kind: NodeKind::Directory, extension: None, logical_bytes: 100, allocated_bytes: 100,
                file_count: 0, dir_count: 1, modified_at: None, is_hidden: false, is_system: true,
                is_reparse_point: false, is_cloud_placeholder: false, is_sparse: false, is_compressed: false, children: vec![3],
            },
            StorageNode {
                id: 2, parent_id: Some(0), name: "npm-cache".into(),
                kind: NodeKind::Directory, extension: None, logical_bytes: 200, allocated_bytes: 200,
                file_count: 1, dir_count: 0, modified_at: None, is_hidden: false, is_system: false,
                is_reparse_point: false, is_cloud_placeholder: false, is_sparse: false, is_compressed: false, children: vec![],
            },
            StorageNode {
                id: 3, parent_id: Some(1), name: "WinSxS".into(),
                kind: NodeKind::Directory, extension: None, logical_bytes: 100, allocated_bytes: 100,
                file_count: 1, dir_count: 0, modified_at: None, is_hidden: false, is_system: true,
                is_reparse_point: false, is_cloud_placeholder: false, is_sparse: false, is_compressed: false, children: vec![],
            },
        ];
        let idx = StorageIndex::new(nodes, vec![], dummy_summary());
        let report = analyze_storage_index(&idx);
        assert_eq!(report.findings.len(), 2);
        assert_eq!(report.findings[0].safety_level, SafetyLevel::LowRisk);
        assert_eq!(report.findings[1].safety_level, SafetyLevel::Protected);
        assert!(!report.findings[1].cleanup_eligible);
    }
}
