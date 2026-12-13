use std::path::Path;
use std::sync::atomic::AtomicBool;
use std::sync::Arc;

use crate::ipc::{NodeKind, ScanErrorEntry, ScanOptions};

#[derive(Debug, Clone, Default)]
pub struct FileMetadataFlags {
    pub is_hidden: bool,
    pub is_system: bool,
    pub is_reparse_point: bool,
    pub is_cloud_placeholder: bool,
    pub is_sparse: bool,
    pub is_compressed: bool,
}

#[derive(Debug, Clone)]
pub struct RawEntry {
    pub id: u32,
    pub parent_id: Option<u32>,
    pub name: String,
    pub kind: NodeKind,
    pub extension: Option<String>,
    pub logical_bytes: u64,
    pub allocated_bytes: u64,
    pub modified_at: Option<i64>,
    pub flags: FileMetadataFlags,
    pub hardlink_id: Option<(u32, u64)>,
}

#[derive(Debug, Clone)]
pub struct ScanProgressSnapshot {
    pub files_scanned: u64,
    pub dirs_scanned: u64,
    pub logical_bytes: u64,
    pub allocated_bytes: u64,
    pub inaccessible_count: u64,
    pub current_path: String,
    pub elapsed_ms: u64,
}

#[derive(Debug, Clone)]
pub struct RawScanResult {
    pub entries: Vec<RawEntry>,
    pub errors: Vec<ScanErrorEntry>,
    pub hardlink_dedup_bytes: u64,
    pub cloud_placeholder_count: u64,
    pub cloud_placeholder_logical_bytes: u64,
    pub reparse_skipped_count: u64,
    pub cancelled: bool,
}

#[derive(Debug, thiserror::Error)]
pub enum ScannerError {
    #[error("Root path does not exist or is not accessible: {0}")]
    InvalidRoot(String),
    #[error("IO error during scan: {0}")]
    Io(#[from] std::io::Error),
    #[error("Scanner internal lock poisoned")]
    LockPoisoned,
}

pub type ProgressCallback = Box<dyn Fn(ScanProgressSnapshot) + Send + Sync>;

pub trait FilesystemScanner: Send + Sync {
    fn scan(
        &self,
        root: &Path,
        options: &ScanOptions,
        cluster_size: u64,
        cancel: Arc<AtomicBool>,
        on_progress: Option<&ProgressCallback>,
    ) -> Result<RawScanResult, ScannerError>;
}
