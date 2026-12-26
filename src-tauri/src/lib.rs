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

use std::collections::{HashMap, HashSet, VecDeque};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, RwLock};
use std::time::Instant;

use chrono::Utc;
use tauri::{AppHandle, Emitter, Manager, State};
use uuid::Uuid;

use crate::aggregator::build_storage_index;
use crate::cleanup::{create_cleanup_plan, execute_cleanup_plan_with_progress, StoredCleanupPlan};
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
    StartScanRequest, SystemOptimizerSnapshot, TaskProgressEvent, TreemapResponse,
    TweakActionResult, UpdateCheckResult,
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
    pub security_allowed_paths: Arc<RwLock<HashSet<PathBuf>>>,
    pub drive_discovery: Arc<dyn DriveDiscovery>,
    pub db: Option<Arc<AppDatabase>>,
}

impl Default for AppState {
    fn default() -> Self {
        Self {
            indices: RwLock::new(IndexCache::default()),
            cancel_tokens: Mutex::new(HashMap::new()),
            pending_plans: Mutex::new(HashMap::new()),
            security_allowed_paths: Arc::new(RwLock::new(HashSet::new())),
            drive_discovery: Arc::new(WindowsDriveDiscovery),
            db: AppDatabase::open_default().ok().map(Arc::new),
        }
    }
}

fn snapshot_allowlists(state: &State<'_, AppState>) -> (Vec<PathBuf>, Vec<PathBuf>) {
    let roots = state
        .indices
        .read()
        .map(|cache| cache.active_roots())
        .unwrap_or_default();
    let exact = state
        .security_allowed_paths
        .read()
        .map(|set| set.iter().cloned().collect())
        .unwrap_or_default();
    (roots, exact)
}

fn emit_task_progress(
    app: &AppHandle,
    task: &str,
    stage: &str,
    message: impl Into<String>,
    percent: Option<u8>,
) {
    let _ = app.emit(
        "task:progress",
        TaskProgressEvent {
            task: task.to_string(),
            stage: stage.to_string(),
            message: message.into(),
            percent,
        },
    );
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
async fn execute_cleanup_plan_cmd(
    app: AppHandle,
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
    let drive_discovery = Arc::clone(&state.drive_discovery);
    let db = state.db.clone();
    let app_clone = app.clone();

    emit_task_progress(&app, "cleanup", "running", "Menjalankan pembersihan aman...", Some(0));

    let res = tauri::async_runtime::spawn_blocking(move || {
        let progress_cb = move |idx: usize, total: usize, path: &str| {
            let pct = (idx * 100).checked_div(total).unwrap_or(100).min(100) as u8;
            emit_task_progress(
                &app_clone,
                "cleanup",
                "running",
                format!("Memproses ({idx}/{total}): {path}"),
                Some(pct),
            );
        };
        execute_cleanup_plan_with_progress(
            &stored,
            &request,
            drive_discovery.as_ref(),
            db.as_deref(),
            Some(&progress_cb),
        )
    })
    .await
    .map_err(|e| IpcError::new("TASK_JOIN_ERROR", e.to_string()))?;

    emit_task_progress(&app, "cleanup", "done", "Pembersihan selesai", Some(100));
    res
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
    settings::get_settings(state.db.as_deref())
}

#[tauri::command]
fn save_settings(state: State<'_, AppState>, settings: AppSettings) -> Result<(), IpcError> {
    settings::save_settings(state.db.as_deref(), &settings)
}

#[tauri::command]
fn get_audit_logs(state: State<'_, AppState>) -> Result<Vec<AuditLogEntry>, IpcError> {
    audit::list_audit_logs(state.db.as_deref(), 50)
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
async fn check_for_updates(app: AppHandle) -> Result<UpdateCheckResult, IpcError> {
    emit_task_progress(&app, "updater", "running", "Memeriksa rilis terbaru di GitHub...", None);
    let res = tauri::async_runtime::spawn_blocking(updater::check_for_updates)
        .await
        .map_err(|e| IpcError::new("TASK_JOIN_ERROR", e.to_string()))?;
    emit_task_progress(&app, "updater", "done", "Pemeriksaan update selesai", Some(100));
    res
}

#[tauri::command]
async fn run_security_audit(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<SecurityAuditReport, IpcError> {
    emit_task_progress(
        &app,
        "security",
        "running",
        "Mengaudit proses aktif, autostart, dan tanda tangan digital...",
        None,
    );
    let allowed_paths = Arc::clone(&state.security_allowed_paths);
    let res = tauri::async_runtime::spawn_blocking(move || {
        let report = security::run_security_audit()?;
        if let Ok(mut guard) = allowed_paths.write() {
            guard.clear();
            for p in &report.processes {
                if let Some(ref path) = p.path {
                    guard.insert(PathBuf::from(path));
                }
            }
            for pe in &report.persistence {
                if let Some(ref path) = pe.target_path {
                    guard.insert(PathBuf::from(path));
                }
            }
        }
        Ok(report)
    })
    .await
    .map_err(|e| IpcError::new("TASK_JOIN_ERROR", e.to_string()))?;
    emit_task_progress(&app, "security", "done", "Audit keamanan selesai", Some(100));
    res
}

#[tauri::command]
async fn scan_file_with_defender(
    app: AppHandle,
    state: State<'_, AppState>,
    path: String,
) -> Result<DefenderScanResult, IpcError> {
    let (roots, exact) = snapshot_allowlists(&state);
    emit_task_progress(
        &app,
        "defender",
        "running",
        "Memindai file dengan Windows Defender...",
        None,
    );
    let res = tauri::async_runtime::spawn_blocking(move || {
        security::scan_file_with_defender(&path, &roots, &exact)
    })
    .await
    .map_err(|e| IpcError::new("TASK_JOIN_ERROR", e.to_string()))?;
    emit_task_progress(&app, "defender", "done", "Scan Windows Defender selesai", Some(100));
    res
}

#[tauri::command]
async fn compute_file_hash(
    state: State<'_, AppState>,
    path: String,
) -> Result<FileHashResult, IpcError> {
    let (roots, exact) = snapshot_allowlists(&state);
    tauri::async_runtime::spawn_blocking(move || {
        security::compute_file_hash(&path, &roots, &exact)
    })
    .await
    .map_err(|e| IpcError::new("TASK_JOIN_ERROR", e.to_string()))?
}

#[tauri::command]
async fn reveal_security_path(
    state: State<'_, AppState>,
    path: String,
) -> Result<(), IpcError> {
    let (roots, exact) = snapshot_allowlists(&state);
    tauri::async_runtime::spawn_blocking(move || {
        windows_integration::reveal_in_explorer_with_allowlist(&path, &roots, &exact)
    })
    .await
    .map_err(|e| IpcError::new("TASK_JOIN_ERROR", e.to_string()))?
}

#[tauri::command]
async fn get_system_optimizer_state(
    state: State<'_, AppState>,
) -> Result<SystemOptimizerSnapshot, IpcError> {
    let db = state.db.clone();
    tauri::async_runtime::spawn_blocking(move || {
        optimizer::get_system_optimizer_state(db.as_deref())
    })
    .await
    .map_err(|e| IpcError::new("TASK_JOIN_ERROR", e.to_string()))?
}

#[tauri::command]
async fn apply_system_tweak(
    app: AppHandle,
    state: State<'_, AppState>,
    request: ApplyTweakRequest,
) -> Result<TweakActionResult, IpcError> {
    let db = state.db.clone();
    emit_task_progress(&app, "optimizer", "running", "Menerapkan optimasi sistem...", None);
    let res = tauri::async_runtime::spawn_blocking(move || {
        optimizer::apply_system_tweak(db.as_deref(), &request)
    })
    .await
    .map_err(|e| IpcError::new("TASK_JOIN_ERROR", e.to_string()))?;
    emit_task_progress(&app, "optimizer", "done", "Optimasi selesai", Some(100));
    res
}

#[tauri::command]
async fn restore_system_tweak(
    app: AppHandle,
    state: State<'_, AppState>,
    tweak_id: String,
) -> Result<TweakActionResult, IpcError> {
    let db = state.db.clone();
    emit_task_progress(&app, "optimizer", "running", "Mengembalikan setelan awal...", None);
    let res = tauri::async_runtime::spawn_blocking(move || {
        optimizer::restore_system_tweak(db.as_deref(), &tweak_id)
    })
    .await
    .map_err(|e| IpcError::new("TASK_JOIN_ERROR", e.to_string()))?;
    emit_task_progress(&app, "optimizer", "done", "Setelan dikembalikan", Some(100));
    res
}

#[tauri::command]
async fn get_system_repair_diagnostics(
    app: AppHandle,
) -> Result<RepairDiagnosticsSnapshot, IpcError> {
    emit_task_progress(
        &app,
        "repair",
        "running",
        "Membaca Event Log, Minidump, dan kesehatan perangkat...",
        None,
    );
    let res = tauri::async_runtime::spawn_blocking(repair::get_system_repair_diagnostics)
        .await
        .map_err(|e| IpcError::new("TASK_JOIN_ERROR", e.to_string()))?;
    emit_task_progress(&app, "repair", "done", "Diagnostik sistem selesai", Some(100));
    res
}

#[tauri::command]
async fn run_repair_action(
    app: AppHandle,
    request: RunRepairActionRequest,
) -> Result<RepairActionResult, IpcError> {
    emit_task_progress(
        &app,
        "repair",
        "running",
        format!("Menjalankan alat perbaikan ({})...", request.action_id),
        None,
    );
    let res = tauri::async_runtime::spawn_blocking(move || repair::run_repair_action(&request))
        .await
        .map_err(|e| IpcError::new("TASK_JOIN_ERROR", e.to_string()))?;
    emit_task_progress(&app, "repair", "done", "Alat perbaikan selesai", Some(100));
    res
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
