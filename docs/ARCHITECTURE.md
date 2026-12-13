# AeroDisk — Architecture

## 1. High-Level Module Separation
- **Desktop UI (`src/`)**: React 19, TypeScript, Tailwind CSS v4, Zustand, `@tanstack/react-virtual`, Lucide icons.
- **Typed IPC (`src-tauri/src/ipc/contracts.rs` <-> `src/types/ipc.ts`)**: Narrowly scoped commands; frontend inputs are treated as untrusted.
- **Drive Discovery (`src-tauri/src/drives/`)**: `DriveDiscovery` trait + `WindowsDriveDiscovery` using `GetLogicalDrives`, `GetDriveTypeW`, `GetVolumeInformationW`, `GetDiskFreeSpaceExW`, and `GetDiskFreeSpaceW` (cluster size).
- **Scan Engine (`src-tauri/src/scanner/`)**:
  - `FilesystemScanner` trait (interchangeable interface for future NTFS/MFT scanner).
  - `StandardFilesystemScanner`: iterative bounded-concurrency queue (`crossbeam-channel`, 1–16 workers), no fixed recursion depth limit, `\\?\` extended path support, reparse-point cycle prevention, cloud placeholder non-hydration, sparse/compressed `GetCompressedFileSizeW`, hard-link `(volume_serial, file_index)` deduplication.
- **Aggregator & Storage Index (`src-tauri/src/aggregator/`, `src-tauri/src/index/`)**:
  - Arena-based `StorageIndex` (`Vec<StorageNode>` + `HashMap<String, u32>`).
  - Iterative post-order bottom-up size/count aggregation.
  - Zero-rescan queries: `get_node_children`, `get_largest_files`, `get_largest_folders`, `get_treemap_nodes`, `get_scan_errors`, and `refresh_directory` subtree replacement.
- **Windows Integration (`src-tauri/src/windows_integration/`)**: Validated `explorer.exe` reveal / open containing folder.
- **M3–M5 Stubs**: `detection/`, `safety/`, `cleanup/`, `history/`, `settings/`, `audit/`.

## 2. IPC Commands (M1/M2 Read-Only)
| Command | Purpose |
|---|---|
| `list_drives` | Enumerate local drives with capacity, free space, cluster size |
| `start_scan` | Start async read-only scan, return `scanId` |
| `cancel_scan` | Signal cancellation token for active scan |
| `get_scan_summary` | Retrieve `ScanSummary` and `VolumeAccounting` |
| `get_node_children` | Paginated, sorted, filtered directory children |
| `get_largest_files` | Top N files across scan |
| `get_largest_folders` | Top N folders across scan |
| `get_scan_errors` | Paginated inaccessible/skipped/error entries |
| `get_treemap_nodes` | Top N children + `Other` bucket for treemap |
| `refresh_directory` | Rescan only a selected subtree and update index |
| `reveal_in_explorer` | Select item in Windows Explorer |
| `open_containing_folder` | Open parent folder in Windows Explorer |
