use std::path::Path;

use crate::ipc::{DriveInfo, DriveType, IpcError};

pub trait DriveDiscovery: Send + Sync {
    fn list_drives(&self) -> Result<Vec<DriveInfo>, IpcError>;
    fn lookup_volume_for_path(&self, path: &Path) -> Option<DriveInfo>;
}

pub struct WindowsDriveDiscovery;

impl DriveDiscovery for WindowsDriveDiscovery {
    fn list_drives(&self) -> Result<Vec<DriveInfo>, IpcError> {
        #[cfg(windows)]
        {
            Ok(enumerate_windows_drives())
        }
        #[cfg(not(windows))]
        {
            Ok(Vec::new())
        }
    }

    fn lookup_volume_for_path(&self, path: &Path) -> Option<DriveInfo> {
        let target = path.to_string_lossy().to_lowercase();
        let drives = self.list_drives().ok()?;
        drives
            .into_iter()
            .filter(|d| target.starts_with(&d.mount_point.to_lowercase()))
            .max_by_key(|d| d.mount_point.len())
    }
}

#[cfg(windows)]
fn enumerate_windows_drives() -> Vec<DriveInfo> {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::{
        GetDiskFreeSpaceExW, GetDiskFreeSpaceW, GetDriveTypeW, GetLogicalDrives,
        GetVolumeInformationW,
    };

    let mask = unsafe { GetLogicalDrives() };
    let mut drives = Vec::new();

    for i in 0..26u32 {
        if (mask & (1 << i)) == 0 {
            continue;
        }
        let letter = (b'A' + i as u8) as char;
        let mount_point = format!("{letter}:\\");
        let wide: Vec<u16> = OsStr::new(&mount_point)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();

        let raw_type = unsafe { GetDriveTypeW(wide.as_ptr()) };
        let drive_type = match raw_type {
            2 => DriveType::Removable,
            3 => DriveType::Fixed,
            4 => DriveType::Network,
            5 => DriveType::CdRom,
            6 => DriveType::RamDisk,
            _ => DriveType::Unknown,
        };

        let mut free_available = 0u64;
        let mut total_bytes = 0u64;
        let mut total_free = 0u64;
        let space_ok = unsafe {
            GetDiskFreeSpaceExW(
                wide.as_ptr(),
                &mut free_available,
                &mut total_bytes,
                &mut total_free,
            ) != 0
        };

        let mut sectors_per_cluster = 0u32;
        let mut bytes_per_sector = 0u32;
        let mut _free_clusters = 0u32;
        let mut _total_clusters = 0u32;
        let cluster_ok = unsafe {
            GetDiskFreeSpaceW(
                wide.as_ptr(),
                &mut sectors_per_cluster,
                &mut bytes_per_sector,
                &mut _free_clusters,
                &mut _total_clusters,
            ) != 0
        };
        let cluster_size = if cluster_ok && sectors_per_cluster > 0 && bytes_per_sector > 0 {
            u64::from(sectors_per_cluster) * u64::from(bytes_per_sector)
        } else {
            4096
        };

        let mut vol_name_buf = [0u16; 261];
        let mut fs_name_buf = [0u16; 261];
        let vol_ok = unsafe {
            GetVolumeInformationW(
                wide.as_ptr(),
                vol_name_buf.as_mut_ptr(),
                vol_name_buf.len() as u32,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                fs_name_buf.as_mut_ptr(),
                fs_name_buf.len() as u32,
            ) != 0
        };

        let label = if vol_ok {
            let len = vol_name_buf
                .iter()
                .position(|&c| c == 0)
                .unwrap_or(vol_name_buf.len());
            String::from_utf16_lossy(&vol_name_buf[..len])
        } else {
            String::new()
        };

        let filesystem = if vol_ok {
            let len = fs_name_buf
                .iter()
                .position(|&c| c == 0)
                .unwrap_or(fs_name_buf.len());
            String::from_utf16_lossy(&fs_name_buf[..len])
        } else {
            String::from("Unknown")
        };

        let used_bytes = total_bytes.saturating_sub(total_free);
        drives.push(DriveInfo {
            id: format!("{letter}:"),
            mount_point,
            label: if label.is_empty() {
                format!("Local Disk ({letter}:)")
            } else {
                label
            },
            filesystem,
            drive_type,
            total_bytes,
            free_bytes: total_free,
            used_bytes,
            cluster_size,
            is_ready: space_ok,
        });
    }

    drives
}
