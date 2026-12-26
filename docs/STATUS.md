# AeroDisk — Project Status (`v1.2.0`)

**Organization:** ASD Open Source Project  
**Repository:** https://github.com/asdofficial/aerodisk  
**Last Updated:** 2026-12-26

## Completed Milestones
- **M0–M2 (Foundation, Deep Scan Engine, Storage Visualization):** Complete. Bounded-concurrency Rust scanner, `\\?\` long paths, reparse-point safety, cloud placeholder non-hydration, NTFS hard-link dedup, fixed `GetCompressedFileSizeW` + `GetLastError()` edge case, squarified Treemap, virtualized Storage Explorer, and Large Files view.
- **M3–M5 (Smart Detection, Safety Policy, Safe Cleanup Engine):** Complete. Offline versioned rule engine, 4-tier safety classification, SHA-256 plan checksums, zero-TOCTOU handle-based `SetFileInformationByHandle(FileDispositionInfo)` deletion, recursive protected-path enforcement, honest `movedToRecycleBytes` vs `verifiedReclaimedBytes` accounting, and SQLite WAL persistence.
- **v1.1.0–v1.2.0 Hardening & System Utilities:** Complete.
  - **Security Guard:** Offline heuristic process & persistence auditor with dynamic `%SystemRoot%` resolution, Authenticode verification for writable Windows subdirs (`%SystemRoot%\Temp`, `%SystemRoot%\Tasks`), fail-closed path allowlisting, and Windows Defender CLI integration.
  - **Safe System Optimizer:** 8 reversible, device-aware Windows tweaks backed up in SQLite `tweak_backups` using full System32 PowerShell paths.
  - **System Repair & Crash Diagnostics:** 30-day Event Log diagnostics, Minidump listing, offline BSOD stop-code decoder, gated repair commands (`DISM`, `sfc`, `chkdsk`, Winsock) with private `%LOCALAPPDATA%\AeroDisk\repair-logs\` storage.
  - **Non-Blocking Async IPC:** All 11 heavy Rust commands run via `tauri::async_runtime::spawn_blocking` with `task:progress` UI updates.
  - **UI/UX (`HEAD_PROJECT_NOTES.md` §6):** Unified Indonesian copy, 3-step onboarding, auto `system` theme (fallback Dark Mode), Cobalt Blue signature accent with light glass surfaces, and seamless 36px Antigravity-style `TitleBar` with SVG window controls.
  - **Release Readiness:** Mandatory CI/test gates in `.github/workflows/release.yml`, optimized `[profile.release]`, native-TLS updater with `SHA256SUMS.txt` & honest Authenticode note.

## Future Scope (Not Yet Implemented)
- NTFS/MFT fast scanner implementation
- Incremental / scheduled scans and storage growth trends
- Duplicate file finder and installed application uninstaller
