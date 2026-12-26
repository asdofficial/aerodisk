# Changelog

All notable changes to **AeroDisk** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.1.1] - 2026-12-26

### Fixed
- **Updater Native TLS (HTTPS)**: Explicitly configured `ureq::native_tls::TlsConnector` on `AgentBuilder` in `src-tauri/src/updater/mod.rs` so manual "Check for Updates" requests succeed over Windows Schannel HTTPS.
- **About Update State Reset**: Cleared stale previous update results when a subsequent update check fails.

### Changed
- **Release Checksum References**: Updated `README.md` and `docs/product.json` to reference the official GitHub Release `SHA256SUMS.txt` asset instead of stale local build hashes.

## [1.1.0] - 2026-12-20

### Added
- **Multi-Theme Precision Hardware UI**: Added 4 curated surface themes (`Nordic Light`, `Graphite Dark`, `Telemetry Deck`, and `Obsidian Carbon`) accessible from both the sidebar switcher and Settings.
- **Security Guard (Offline Heuristic Auditor)**: Added read-only running process, cryptominer, Windows core binary masquerading, obfuscated script (LOLBin), and persistence (Run/RunOnce, Startup, Scheduled Tasks) auditor with SHA-256 hashing and official Windows Defender (`MpCmdRun.exe`) on-demand scanning.
- **Safe System Optimizer**: Added 8 allowlisted, reversible Windows optimizations with SQLite `tweak_backups`, device-aware guards (blocking `SvcHostSplitThresholdInKB` under 8 GB RAM and warning laptop users on `PowerThrottlingOff`), mandatory pre-apply confirmation modal, and explicit exclusion list for risky tweaks.
- **System Repair & Crash Diagnostics**: Added 30-day Event Log crash diagnostics (`BugCheck 1001`, `Kernel-Power 41`, NTFS/Disk `55/7/51`), Minidump listing, Firmware/Battery/Disk health pre-check, offline BSOD Stop Code Decoder (including `ACPI_BIOS_ERROR / 0xA5`), gated `DISM` / `sfc /scannow` / `chkdsk C: /scan` / Winsock reset tools, Fast Startup toggle, and Reboot-to-UEFI helper.

### Changed
- **Windows Release Packaging**: Updated GitHub release workflow to publish both portable `AeroDisk.exe` and the NSIS Windows installer (`*-setup.exe`) with unified `SHA256SUMS.txt`.

## [1.0.1] - 2026-12-14

### Added
- **Check for Updates in About**: Added manual opt-in GitHub Releases update checker (`check_for_updates`) with `VERSION.txt` fallback, version comparison, release notes preview, and verified download link.

## [1.0.0] - 2026-12-14

### Added
- **Native Windows Drive Discovery & Deep Scan Engine**: Bounded-concurrency recursive scanner with `\\?\` long-path support, reparse-point cycle protection, cloud placeholder non-hydration, NTFS hard-link deduplication, sparse/compressed size detection (`GetCompressedFileSizeW`), and cancellation.
- **Storage Breakdown & Treemap**: Interactive squarified treemap with floating hover tooltips, drill-down navigation, and clear separation between user files, system/protected space, and free space.
- **Virtualized Storage Explorer & Large Files**: Fast zero-rescan directory browsing with inline proportional size bars, sorting, search, extension filtering, and Windows Explorer integration.
- **Offline Smart Detection Engine**: Versioned rule engine (`1.0.0`) categorizing Windows, Development, AI/Creative, Mobile/Virtualization, and General Large Storage items.
- **Safe Cleanup Engine**: 4-tier safety classification (`Safe to clean`, `Review first`, `Use caution`, `Protected`), SHA-256 plan checksums, immediate pre-execution disk revalidation, Recycle Bin & Permanent Delete separation, and local SQLite audit logging.
- **Frameless Windows 11 Chrome & About Page**: Custom geometric AeroDisk brand mark, multi-resolution `.ico`/`.png` icons, synchronized `v1.0.0` metadata, and allowlisted GitHub links.
