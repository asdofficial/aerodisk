pub mod standard;
pub mod types;
pub mod win_meta;

#[cfg(test)]
mod tests;

pub use standard::StandardFilesystemScanner;
pub use types::{
    FileMetadataFlags, FilesystemScanner, ProgressCallback, RawEntry, RawScanResult,
    ScanProgressSnapshot, ScannerError,
};
