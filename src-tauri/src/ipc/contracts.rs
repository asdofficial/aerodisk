use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, thiserror::Error)]
#[serde(rename_all = "camelCase")]
#[error("{code}: {message}")]
pub struct IpcError {
    pub code: String,
    pub message: String,
}

impl IpcError {
    pub fn new(code: impl Into<String>, message: impl Into<String>) -> Self {
        Self {
            code: code.into(),
            message: message.into(),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum DriveType {
    Fixed,
    Removable,
    Network,
    RamDisk,
    CdRom,
    Unknown,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DriveInfo {
    pub id: String,
    pub mount_point: String,
    pub label: String,
    pub filesystem: String,
    pub drive_type: DriveType,
    pub total_bytes: u64,
    pub free_bytes: u64,
    pub used_bytes: u64,
    pub cluster_size: u64,
    pub is_ready: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanOptions {
    pub include_hidden: bool,
    pub follow_reparse_points: bool,
    pub detect_hardlinks: bool,
    pub max_workers: usize,
}

impl Default for ScanOptions {
    fn default() -> Self {
        Self {
            include_hidden: true,
            follow_reparse_points: false,
            detect_hardlinks: true,
            max_workers: 4,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StartScanRequest {
    pub target_path: String,
    #[serde(default)]
    pub options: ScanOptions,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanStartedResponse {
    pub scan_id: String,
    pub root_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CancelScanResponse {
    pub scan_id: String,
    pub cancelled: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ScanStatus {
    Running,
    Completed,
    Cancelled,
    Failed,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum DataOrigin {
    LiveScan,
    SyntheticFixture,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VolumeAccounting {
    pub is_full_volume_scan: bool,
    pub volume_total_bytes: u64,
    pub volume_used_bytes: u64,
    pub volume_free_bytes: u64,
    pub scanned_logical_bytes: u64,
    pub scanned_allocated_bytes: u64,
    pub hardlink_dedup_bytes: u64,
    pub cloud_placeholder_count: u64,
    pub cloud_placeholder_logical_bytes: u64,
    pub unaccounted_bytes: u64,
    pub accounting_note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanSummary {
    pub scan_id: String,
    pub root_path: String,
    pub root_node_id: u32,
    pub status: ScanStatus,
    pub data_origin: DataOrigin,
    pub started_at: String,
    pub finished_at: Option<String>,
    pub duration_ms: u64,
    pub total_files: u64,
    pub total_dirs: u64,
    pub total_logical_bytes: u64,
    pub total_allocated_bytes: u64,
    pub inaccessible_count: u64,
    pub reparse_skipped_count: u64,
    pub volume_accounting: VolumeAccounting,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanProgressEvent {
    pub scan_id: String,
    pub files_scanned: u64,
    pub dirs_scanned: u64,
    pub logical_bytes: u64,
    pub allocated_bytes: u64,
    pub inaccessible_count: u64,
    pub current_path: String,
    pub elapsed_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanCompletedEvent {
    pub summary: ScanSummary,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ScanErrorKind {
    PermissionDenied,
    Locked,
    NotFound,
    ReparseSkipped,
    IoError,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanErrorEntry {
    pub path: String,
    pub kind: ScanErrorKind,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanErrorsPage {
    pub scan_id: String,
    pub total_count: u64,
    pub items: Vec<ScanErrorEntry>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum NodeKind {
    Directory,
    File,
    ReparsePoint,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageNodeDto {
    pub id: u32,
    pub parent_id: Option<u32>,
    pub name: String,
    pub path: String,
    pub kind: NodeKind,
    pub extension: Option<String>,
    pub logical_bytes: u64,
    pub allocated_bytes: u64,
    pub file_count: u64,
    pub dir_count: u64,
    pub modified_at: Option<i64>,
    pub is_hidden: bool,
    pub is_system: bool,
    pub is_reparse_point: bool,
    pub is_cloud_placeholder: bool,
    pub is_sparse: bool,
    pub is_compressed: bool,
    pub percent_of_parent: f64,
    pub percent_of_volume: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BreadcrumbItem {
    pub node_id: u32,
    pub name: String,
    pub path: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SortField {
    AllocatedBytes,
    LogicalBytes,
    Name,
    FileCount,
    DirCount,
    ModifiedAt,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SortDirection {
    Asc,
    Desc,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NodeChildrenQuery {
    pub scan_id: String,
    pub node_id: u32,
    pub sort_by: SortField,
    pub sort_dir: SortDirection,
    pub search: Option<String>,
    pub extension: Option<String>,
    pub offset: usize,
    pub limit: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NodeChildrenResponse {
    pub node: StorageNodeDto,
    pub breadcrumbs: Vec<BreadcrumbItem>,
    pub total_count: usize,
    pub items: Vec<StorageNodeDto>,
    pub available_extensions: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LargestItemsQuery {
    pub scan_id: String,
    pub limit: usize,
    pub extension: Option<String>,
    pub search: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TreemapNodeDto {
    pub id: u32,
    pub name: String,
    pub path: String,
    pub kind: NodeKind,
    pub allocated_bytes: u64,
    pub logical_bytes: u64,
    pub file_count: u64,
    pub percent_of_parent: f64,
    pub extension: Option<String>,
    pub is_other_bucket: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TreemapResponse {
    pub parent_node: StorageNodeDto,
    pub items: Vec<TreemapNodeDto>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SafetyLevel {
    LowRisk,
    ReviewRequired,
    HighImpact,
    Protected,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum StorageCategory {
    Windows,
    Development,
    AiCreative,
    MobileVirtualization,
    GeneralStorage,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum DetectionConfidence {
    High,
    Medium,
    Low,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DetectionFinding {
    pub rule_id: String,
    pub rule_version: String,
    pub display_name: String,
    pub category: StorageCategory,
    pub confidence: DetectionConfidence,
    pub safety_level: SafetyLevel,
    pub explanation: String,
    pub recommended_action: String,
    pub cleanup_eligible: bool,
    pub preconditions: Vec<String>,
    pub exclusions: Vec<String>,
    pub consequences: String,
    pub requires_app_shutdown: Option<String>,
    pub node_id: u32,
    pub path: String,
    pub allocated_bytes: u64,
    pub logical_bytes: u64,
    pub file_count: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CategorySummary {
    pub category: StorageCategory,
    pub label: String,
    pub total_allocated_bytes: u64,
    pub finding_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DetectionReport {
    pub scan_id: String,
    pub findings: Vec<DetectionFinding>,
    pub categories: Vec<CategorySummary>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum CleanupMode {
    RecycleBin,
    PermanentDelete,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateCleanupPlanRequest {
    pub scan_id: String,
    pub node_ids: Vec<u32>,
    pub mode: CleanupMode,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanupPlanItem {
    pub node_id: u32,
    pub path: String,
    pub name: String,
    pub kind: NodeKind,
    pub file_count: u64,
    pub estimated_bytes: u64,
    pub safety_level: SafetyLevel,
    pub eligible: bool,
    pub block_reason: Option<String>,
    pub reason: String,
    pub consequences: String,
    pub requires_app_shutdown: Option<String>,
    pub reversible: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanupPlan {
    pub plan_id: String,
    pub scan_id: String,
    pub plan_checksum: String,
    pub mode: CleanupMode,
    pub created_at: String,
    pub items: Vec<CleanupPlanItem>,
    pub eligible_count: usize,
    pub blocked_count: usize,
    pub total_affected_files: u64,
    pub estimated_reclaimable_bytes: u64,
    pub reversible: bool,
    pub recycle_bin_note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExecuteCleanupRequest {
    pub plan_id: String,
    pub plan_checksum: String,
    pub confirmed: bool,
    pub permanent_delete_confirmed: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum CleanupItemOutcome {
    Succeeded,
    Skipped,
    Failed,
    Blocked,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanupItemResult {
    pub node_id: u32,
    pub path: String,
    pub outcome: CleanupItemOutcome,
    pub reclaimed_bytes: u64,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanupExecutionReport {
    pub audit_id: String,
    pub plan_id: String,
    pub executed_at: String,
    pub mode: CleanupMode,
    pub succeeded_count: usize,
    pub skipped_count: usize,
    pub failed_count: usize,
    pub estimated_bytes: u64,
    pub verified_reclaimed_bytes: u64,
    pub remaining_free_bytes: Option<u64>,
    pub recycle_bin_note: Option<String>,
    pub results: Vec<CleanupItemResult>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub theme: String,
    pub include_hidden: bool,
    pub detect_hardlinks: bool,
    pub max_workers: usize,
    pub redact_username_in_exports: bool,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            theme: "dark".to_string(),
            include_hidden: true,
            detect_hardlinks: true,
            max_workers: 4,
            redact_username_in_exports: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AuditLogEntry {
    pub audit_id: String,
    pub plan_id: String,
    pub executed_at: String,
    pub mode: CleanupMode,
    pub succeeded_count: usize,
    pub skipped_count: usize,
    pub failed_count: usize,
    pub verified_reclaimed_bytes: u64,
    pub summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub name: String,
    pub version: String,
    pub repository: String,
    pub license: String,
    pub target_os: String,
    pub target_arch: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheckResult {
    pub current_version: String,
    pub latest_version: String,
    pub update_available: bool,
    pub release_url: String,
    pub download_url: Option<String>,
    pub published_at: Option<String>,
    pub release_notes: Option<String>,
    pub checked_at: String,
}
