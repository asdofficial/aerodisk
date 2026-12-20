pub mod aggregator;
pub mod audit;
pub mod cleanup;
pub mod detection;
pub mod drives;
pub mod history;
pub mod index;
pub mod ipc;
pub mod optimizer;
pub mod repair;
pub mod safety;
pub mod scanner;
pub mod security;
pub mod settings;
pub mod updater;
pub mod windows_integration;

use std::collections::{HashMap, VecDeque};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, RwLock};
use std::time::Instant;

use chrono::Utc;
use tauri::{AppHandle, Emitter, Manager, State};
use uuid::Uuid;

use crate::aggregator::build_storage_index;
use crate::cleanup::{create_cleanup_plan, execute_cleanup_plan, StoredCleanupPlan};
use crate::detection::analyze_storage_index;
use crate::drives::{DriveDiscovery, WindowsDriveDiscovery};
use crate::history::AppDatabase;
use crate::index::StorageIndex;
use crate::ipc::{
    AppInfo, AppSettings, ApplyTweakRequest, AuditLogEntry, CancelScanResponse,
    CleanupExecutionReport, CleanupPlan, CreateCleanupPlanRequest, DefenderScanResult,
    DetectionReport, DriveInfo, ExecuteCleanupRequest, FileHashResult, IpcError,
    LargestItemsQuery, NodeChildrenQuery, NodeChildrenResponse, NodeKind, RepairActionResult,
    RepairDiagnosticsSnapshot, RunRepairActionRequest, ScanCompletedEvent, ScanErrorsPage,
    ScanProgressEvent, ScanStartedResponse, ScanStatus, ScanSummary, SecurityAuditReport,
    StartScanRequest, SystemOptimizerSnapshot, TreemapResponse, TweakActionResult,
    UpdateCheckResult,
};
use crate::scanner::{FilesystemScanner, ProgressCallback, StandardFilesystemScanner};

const MAX_CACHED_INDICES: usize = 2;
const MAX_PENDING_PLANS: usize = 16;

#[derive(Default)]
pub struct IndexCache {
    map: HashMap<String, Arc<StorageIndex>>,
    order: VecDeque<String>,
}

impl IndexCache {
    pub fn insert(&mut self, scan_id: String, index: Arc<StorageIndex>) {
        if self.map.contains_key(&scan_id) {
            self.order.retain(|id| id != &scan_id);
        }
        self.map.insert(scan_id.clone(), index);
        self.order.push_back(scan_id);
        while self.order.len() > MAX_CACHED_INDICES {
            if let Some(oldest) = self.order.pop_front() {
                self.map.remove(&oldest);
            }
        }
    }

    pub fn get(&self, scan_id: &str) -> Option<&Arc<StorageIndex>> {
        self.map.get(scan_id)
    }

    pub fn active_roots(&self) -> Vec<PathBuf> {
        self.map
            .values()
            .map(|idx| PathBuf::from(&idx.summary.root_path))
            .collect()
    }
}

pub struct AppState {
    pub indices: RwLock<IndexCache>,
    pub cancel_tokens: Mutex<HashMap<String, Arc<AtomicBool>>>,
    pub pending_plans: Mutex<HashMap<String, StoredCleanupPlan>>,
    pub drive_discovery: Arc<dyn DriveDiscovery>,
    pub db: Option<AppDatabase>,
}

impl Default for AppState {
    fn default() -> Self {
        Self {
            indices: RwLock::new(IndexCache::default()),
            cancel_tokens: Mutex::new(HashMap::new()),
            pending_plans: Mutex::new(HashMap::new()),
            drive_discovery: Arc::new(WindowsDriveDiscovery),
            db: AppDatabase::open_default().ok(),
        }
    }
}

#[tauri::command]
fn list_drives(state: State<'_, AppState>) -> Result<Vec<DriveInfo>, IpcError> {
    state.drive_discovery.list_drives()
}

#[tauri::command]
fn start_scan(
    app: AppHandle,
    state: State<'_, AppState>,
    request: StartScanRequest,
) -> Result<ScanStartedResponse, IpcError> {
    let target = PathBuf::from(&request.target_path);
    if !target.exists() {
        return Err(IpcError::new(
            "INVALID_PATH",
            format!("Target path does not exist: {}", request.target_path),
        ));
    }

    let scan_id = Uuid::new_v4().to_string();
    let cancel = Arc::new(AtomicBool::new(false));
    {
        let mut tokens = state
            .cancel_tokens
            .lock()
            .map_err(|_| IpcError::new("LOCK_ERROR", "Failed to lock cancel tokens"))?;
        tokens.insert(scan_id.clone(), Arc::clone(&cancel));
    }

    let drive_info = state.drive_discovery.lookup_volume_for_path(&target);
    let cluster_size = drive_info.as_ref().map(|d| d.cluster_size).unwrap_or(4096);
    let root_path_str = request.target_path.clone();
    let scan_id_clone = scan_id.clone();

    std::thread::spawn(move || {
        let started_at = Utc::now().to_rfc3339();
        let timer = Instant::now();
        let scanner = StandardFilesystemScanner;

        let app_for_progress = app.clone();
        let sid_for_progress = scan_id_clone.clone();
        let cb: ProgressCallback = Box::new(move |snap| {
            let _ = app_for_progress.emit(
                "scan:progress",
                ScanProgressEvent {
                    scan_id: sid_for_progress.clone(),
                    files_scanned: snap.files_scanned,
                    dirs_scanned: snap.dirs_scanned,
                    logical_bytes: snap.logical_bytes,
                    allocated_bytes: snap.allocated_bytes,
                    inaccessible_count: snap.inaccessible_count,
                    current_path: snap.current_path,
                    elapsed_ms: snap.elapsed_ms,
                },
            );
        });

        match scanner.scan(&target, &request.options, cluster_size, Arc::clone(&cancel), Some(&cb)) {
            Ok(raw) => {
                let status = if raw.cancelled {
                    ScanStatus::Cancelled
                } else {
                    ScanStatus::Completed
                };
                let finished_at = Some(Utc::now().to_rfc3339());
                let duration_ms = timer.elapsed().as_millis() as u64;
                let index = Arc::new(build_storage_index(
                    scan_id_clone.clone(),
                    root_path_str,
                    raw,
                    drive_info.as_ref(),
                    status,
                    started_at,
                    finished_at,
                    duration_ms,
                ));
                let summary = index.summary.clone();
                let state_ref: State<'_, AppState> = app.state();
                if let Ok(mut map) = state_ref.indices.write() {
                    map.insert(scan_id_clone.clone(), index);
                }
                if let Some(ref db) = state_ref.db {
                    let _ = db.insert_scan_summary(&summary);
                }
                if let Ok(mut tokens) = state_ref.cancel_tokens.lock() {
                    tokens.remove(&scan_id_clone);
                }
                let _ = app.emit("scan:complete", ScanCompletedEvent { summary });
            }
            Err(err) => {
                let state_ref: State<'_, AppState> = app.state();
                if let Ok(mut tokens) = state_ref.cancel_tokens.lock() {
                    tokens.remove(&scan_id_clone);
                }
                let _ = app.emit("scan:error", IpcError::new("SCAN_FAILED", err.to_string()));
            }
        }
    });

    Ok(ScanStartedResponse {
        scan_id,
        root_path: request.target_path,
    })
}

#[tauri::command]
fn cancel_scan(state: State<'_, AppState>, scan_id: String) -> Result<CancelScanResponse, IpcError> {
    let tokens = state
        .cancel_tokens
        .lock()
        .map_err(|_| IpcError::new("LOCK_ERROR", "Failed to lock cancel tokens"))?;
    let cancelled = if let Some(token) = tokens.get(&scan_id) {
        token.store(true, Ordering::Relaxed);
        true
    } else {
        false
    };
    Ok(CancelScanResponse { scan_id, cancelled })
}

fn get_index(state: &State<'_, AppState>, scan_id: &str) -> Result<Arc<StorageIndex>, IpcError> {
    let map = state
        .indices
        .read()
        .map_err(|_| IpcError::new("LOCK_ERROR", "Failed to read scan indices"))?;
    map.get(scan_id)
        .cloned()
        .ok_or_else(|| IpcError::new("SCAN_NOT_FOUND", format!("Scan {scan_id} not found")))
}

#[tauri::command]
fn get_scan_summary(state: State<'_, AppState>, scan_id: String) -> Result<ScanSummary, IpcError> {
    let index = get_index(&state, &scan_id)?;
    Ok(index.summary.clone())
}

#[tauri::command]
fn get_node_children(
    state: State<'_, AppState>,
    query: NodeChildrenQuery,
) -> Result<NodeChildrenResponse, IpcError> {
    let index = get_index(&state, &query.scan_id)?;
    index.get_children(&query)
}

#[tauri::command]
fn get_largest_files(
    state: State<'_, AppState>,
    query: LargestItemsQuery,
) -> Result<Vec<crate::ipc::StorageNodeDto>, IpcError> {
    let index = get_index(&state, &query.scan_id)?;
    Ok(index.get_largest_items(NodeKind::File, &query))
}

#[tauri::command]
fn get_largest_folders(
    state: State<'_, AppState>,
    query: LargestItemsQuery,
) -> Result<Vec<crate::ipc::StorageNodeDto>, IpcError> {
    let index = get_index(&state, &query.scan_id)?;
    Ok(index.get_largest_items(NodeKind::Directory, &query))
}

#[tauri::command]
fn get_scan_errors(
    state: State<'_, AppState>,
    scan_id: String,
    offset: usize,
    limit: usize,
) -> Result<ScanErrorsPage, IpcError> {
    let index = get_index(&state, &scan_id)?;
    Ok(index.get_errors_page(offset, limit))
}

#[tauri::command]
fn get_treemap_nodes(
    state: State<'_, AppState>,
    scan_id: String,
    node_id: u32,
    max_items: usize,
) -> Result<TreemapResponse, IpcError> {
    let index = get_index(&state, &scan_id)?;
    index.get_treemap_nodes(node_id, max_items)
}

#[tauri::command]
fn get_scan_detections(
    state: State<'_, AppState>,
    scan_id: String,
) -> Result<DetectionReport, IpcError> {
    let index = get_index(&state, &scan_id)?;
    Ok(analyze_storage_index(&index))
}

#[tauri::command]
fn create_cleanup_plan_cmd(
    state: State<'_, AppState>,
    request: CreateCleanupPlanRequest,
) -> Result<CleanupPlan, IpcError> {
    let index = get_index(&state, &request.scan_id)?;
    let report = analyze_storage_index(&index);
    let (plan, stored) = create_cleanup_plan(&index, &report.findings, &request)?;
    let mut plans = state
        .pending_plans
        .lock()
        .map_err(|_| IpcError::new("LOCK_ERROR", "Failed to lock pending plans"))?;
    if plans.len() >= MAX_PENDING_PLANS {
        if let Some(oldest_key) = plans.keys().next().cloned() {
            plans.remove(&oldest_key);
        }
    }
    plans.insert(plan.plan_id.clone(), stored);
    Ok(plan)
}

#[tauri::command]
fn execute_cleanup_plan_cmd(
    state: State<'_, AppState>,
    request: ExecuteCleanupRequest,
) -> Result<CleanupExecutionReport, IpcError> {
    let stored = {
        let mut plans = state
            .pending_plans
            .lock()
            .map_err(|_| IpcError::new("LOCK_ERROR", "Failed to lock pending plans"))?;
        plans.remove(&request.plan_id).ok_or_else(|| {
            IpcError::new("PLAN_NOT_FOUND", "Cleanup plan not found or already executed")
        })?
    };
    execute_cleanup_plan(
        &stored,
        &request,
        state.drive_discovery.as_ref(),
        state.db.as_ref(),
    )
}

#[tauri::command]
fn get_scan_history(state: State<'_, AppState>) -> Result<Vec<ScanSummary>, IpcError> {
    match &state.db {
        Some(db) => db.list_scan_history(50),
        None => Ok(Vec::new()),
    }
}

#[tauri::command]
fn delete_scan_history_entry(
    state: State<'_, AppState>,
    scan_id: String,
) -> Result<(), IpcError> {
    if let Some(ref db) = state.db {
        db.delete_scan_history(&scan_id)?;
    }
    Ok(())
}

#[tauri::command]
fn get_settings(state: State<'_, AppState>) -> Result<AppSettings, IpcError> {
    settings::get_settings(state.db.as_ref())
}

#[tauri::command]
fn save_settings(state: State<'_, AppState>, settings: AppSettings) -> Result<(), IpcError> {
    settings::save_settings(state.db.as_ref(), &settings)
}

#[tauri::command]
fn get_audit_logs(state: State<'_, AppState>) -> Result<Vec<AuditLogEntry>, IpcError> {
    audit::list_audit_logs(state.db.as_ref(), 50)
}

#[tauri::command]
fn reveal_in_explorer(state: State<'_, AppState>, path: String) -> Result<(), IpcError> {
    let roots = state
        .indices
        .read()
        .map(|cache| cache.active_roots())
        .unwrap_or_default();
    windows_integration::reveal_in_explorer(&path, &roots)
}

#[tauri::command]
fn open_containing_folder(state: State<'_, AppState>, path: String) -> Result<(), IpcError> {
    let roots = state
        .indices
        .read()
        .map(|cache| cache.active_roots())
        .unwrap_or_default();
    windows_integration::open_containing_folder(&path, &roots)
}

#[tauri::command]
fn get_app_info() -> AppInfo {
    AppInfo {
        name: "AeroDisk".to_string(),
        version: env!("CARGO_PKG_VERSION").to_string(),
        repository: "https://github.com/asdofficial/aerodisk".to_string(),
        license: "MIT".to_string(),
        target_os: std::env::consts::OS.to_string(),
        target_arch: std::env::consts::ARCH.to_string(),
    }
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), IpcError> {
    windows_integration::open_external_url(&url)
}

#[tauri::command]
fn check_for_updates() -> Result<UpdateCheckResult, IpcError> {
    updater::check_for_updates()
}

#[tauri::command]
fn run_security_audit() -> Result<SecurityAuditReport, IpcError> {
    security::run_security_audit()
}

#[tauri::command]
fn scan_file_with_defender(path: String) -> Result<DefenderScanResult, IpcError> {
    security::scan_file_with_defender(&path)
}

#[tauri::command]
fn compute_file_hash(path: String) -> Result<FileHashResult, IpcError> {
    security::compute_file_hash(&path)
}

#[tauri::command]
fn reveal_security_path(path: String) -> Result<(), IpcError> {
    windows_integration::reveal_in_explorer(&path, &[])
}

#[tauri::command]
fn get_system_optimizer_state(state: State<'_, AppState>) -> Result<SystemOptimizerSnapshot, IpcError> {
    optimizer::get_system_optimizer_state(state.db.as_ref())
}

#[tauri::command]
fn apply_system_tweak(
    state: State<'_, AppState>,
    request: ApplyTweakRequest,
) -> Result<TweakActionResult, IpcError> {
    optimizer::apply_system_tweak(state.db.as_ref(), &request)
}

#[tauri::command]
fn restore_system_tweak(
    state: State<'_, AppState>,
    tweak_id: String,
) -> Result<TweakActionResult, IpcError> {
    optimizer::restore_system_tweak(state.db.as_ref(), &tweak_id)
}

#[tauri::command]
fn get_system_repair_diagnostics() -> Result<RepairDiagnosticsSnapshot, IpcError> {
    repair::get_system_repair_diagnostics()
}

#[tauri::command]
fn run_repair_action(request: RunRepairActionRequest) -> Result<RepairActionResult, IpcError> {
    repair::run_repair_action(&request)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![
            list_drives,
            start_scan,
            cancel_scan,
            get_scan_summary,
            get_node_children,
            get_largest_files,
            get_largest_folders,
            get_scan_errors,
            get_treemap_nodes,
            get_scan_detections,
            create_cleanup_plan_cmd,
            execute_cleanup_plan_cmd,
            get_scan_history,
            delete_scan_history_entry,
            get_settings,
            save_settings,
            get_audit_logs,
            reveal_in_explorer,
            open_containing_folder,
            get_app_info,
            open_external_url,
            check_for_updates,
            run_security_audit,
            scan_file_with_defender,
            compute_file_hash,
            reveal_security_path,
            get_system_optimizer_state,
            apply_system_tweak,
            restore_system_tweak,
            get_system_repair_diagnostics,
            run_repair_action,
        ])
        .run(tauri::generate_context!())
        .expect("error while running AeroDisk");
}
