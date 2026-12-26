use std::fs::Metadata;
use std::path::{Path, PathBuf};

use crate::scanner::types::FileMetadataFlags;

#[derive(Debug, Clone)]
pub struct EntryDiskInfo {
    pub logical_bytes: u64,
    pub allocated_bytes: u64,
    pub flags: FileMetadataFlags,
    pub hardlink_id: Option<(u32, u64)>,
}

/// Converts a Windows path into an extended-length `\\?\` path when appropriate
/// so paths >260 characters are handled reliably without MAX_PATH truncation.
pub fn to_extended_path(path: &Path) -> PathBuf {
    #[cfg(windows)]
    {
        let s = path.to_string_lossy();
        if s.starts_with(r"\\?\") {
            return path.to_path_buf();
        }
        if let Some(rest) = s.strip_prefix(r"\\") {
            return PathBuf::from(format!(r"\\?\UNC\{rest}"));
        }
        if s.len() >= 2 && s.as_bytes()[1] == b':' {
            return PathBuf::from(format!(r"\\?\{s}"));
        }
        path.to_path_buf()
    }
    #[cfg(not(windows))]
    {
        path.to_path_buf()
    }
}

pub fn align_to_cluster(logical_bytes: u64, cluster_size: u64) -> u64 {
    if logical_bytes == 0 {
        return 0;
    }
    let cs = cluster_size.max(512);
    let rem = logical_bytes % cs;
    if rem == 0 {
        logical_bytes
    } else {
        logical_bytes.saturating_add(cs - rem)
    }
}

pub fn inspect_entry_metadata(
    ext_path: &Path,
    meta: &Metadata,
    cluster_size: u64,
    detect_hardlinks: bool,
) -> EntryDiskInfo {
    #[cfg(windows)]
    {
        inspect_windows_metadata(ext_path, meta, cluster_size, detect_hardlinks)
    }
    #[cfg(not(windows))]
    {
        let _ = (ext_path, detect_hardlinks);
        let logical_bytes = if meta.is_file() { meta.len() } else { 0 };
        EntryDiskInfo {
            logical_bytes,
            allocated_bytes: if meta.is_file() {
                align_to_cluster(logical_bytes, cluster_size)
            } else {
                0
            },
            flags: FileMetadataFlags::default(),
            hardlink_id: None,
        }
    }
}

#[cfg(windows)]
fn inspect_windows_metadata(
    ext_path: &Path,
    meta: &Metadata,
    cluster_size: u64,
    detect_hardlinks: bool,
) -> EntryDiskInfo {
    use std::os::windows::ffi::OsStrExt;
    use std::os::windows::fs::{MetadataExt, OpenOptionsExt};
    use std::os::windows::io::AsRawHandle;
    use windows_sys::Win32::Foundation::{GetLastError, SetLastError};
    use windows_sys::Win32::Storage::FileSystem::{
        GetCompressedFileSizeW, GetFileInformationByHandle,
        BY_HANDLE_FILE_INFORMATION, FILE_ATTRIBUTE_COMPRESSED, FILE_ATTRIBUTE_HIDDEN,
        FILE_ATTRIBUTE_OFFLINE, FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS,
        FILE_ATTRIBUTE_RECALL_ON_OPEN, FILE_ATTRIBUTE_REPARSE_POINT, FILE_ATTRIBUTE_SPARSE_FILE,
        FILE_ATTRIBUTE_SYSTEM, FILE_FLAG_OPEN_REPARSE_POINT, FILE_SHARE_DELETE, FILE_SHARE_READ,
        FILE_SHARE_WRITE, INVALID_FILE_SIZE,
    };

    let attrs = meta.file_attributes();
    let is_hidden = (attrs & FILE_ATTRIBUTE_HIDDEN) != 0;
    let is_system = (attrs & FILE_ATTRIBUTE_SYSTEM) != 0;
    let is_reparse_point = (attrs & FILE_ATTRIBUTE_REPARSE_POINT) != 0;
    let is_sparse = (attrs & FILE_ATTRIBUTE_SPARSE_FILE) != 0;
    let is_compressed = (attrs & FILE_ATTRIBUTE_COMPRESSED) != 0;
    let is_cloud_placeholder = (attrs
        & (FILE_ATTRIBUTE_OFFLINE
            | FILE_ATTRIBUTE_RECALL_ON_OPEN
            | FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS))
        != 0;

    let flags = FileMetadataFlags {
        is_hidden,
        is_system,
        is_reparse_point,
        is_cloud_placeholder,
        is_sparse,
        is_compressed,
    };

    if !meta.is_file() || is_reparse_point {
        return EntryDiskInfo {
            logical_bytes: 0,
            allocated_bytes: 0,
            flags,
            hardlink_id: None,
        };
    }

    let logical_bytes = meta.len();

    // Never open or hydrate cloud-only placeholders.
    if is_cloud_placeholder {
        return EntryDiskInfo {
            logical_bytes,
            allocated_bytes: 0,
            flags,
            hardlink_id: None,
        };
    }

    let allocated_bytes = if is_sparse || is_compressed {
        let wide: Vec<u16> = ext_path
            .as_os_str()
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();
        let mut high = 0u32;
        unsafe { SetLastError(0) };
        let low = unsafe { GetCompressedFileSizeW(wide.as_ptr(), &mut high) };
        if low == INVALID_FILE_SIZE && unsafe { GetLastError() } != 0 {
            align_to_cluster(logical_bytes, cluster_size)
        } else {
            (u64::from(high) << 32) | u64::from(low)
        }
    } else {
        align_to_cluster(logical_bytes, cluster_size)
    };

    let mut hardlink_id = None;
    if detect_hardlinks && logical_bytes > 0 {
        if let Ok(file) = std::fs::OpenOptions::new()
            .access_mode(0)
            .share_mode(FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE)
            .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT)
            .open(ext_path)
        {
            let mut info: BY_HANDLE_FILE_INFORMATION = unsafe { std::mem::zeroed() };
            let ok = unsafe {
                GetFileInformationByHandle(file.as_raw_handle() as _, &mut info) != 0
            };
            if ok && info.nNumberOfLinks > 1 {
                let file_index =
                    (u64::from(info.nFileIndexHigh) << 32) | u64::from(info.nFileIndexLow);
                hardlink_id = Some((info.dwVolumeSerialNumber, file_index));
            }
        }
    }

    EntryDiskInfo {
        logical_bytes,
        allocated_bytes,
        flags,
        hardlink_id,
    }
}
