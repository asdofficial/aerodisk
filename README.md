<div align="center">

# AeroDisk

**Fast, Safe Windows Storage Analyzer, Cleanup Manager & System Utility**

*Part of **ASD Open Source Project***

[![Latest Release](https://img.shields.io/github/v/release/asdofficial/aerodisk?style=flat-square&color=2563eb&label=Release)](https://github.com/asdofficial/aerodisk/releases/latest)
[![Platform](https://img.shields.io/badge/Platform-Windows%2010%20%2F%2011-2563eb?style=flat-square)](https://github.com/asdofficial/aerodisk/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-71717a?style=flat-square)](LICENSE)
[![Offline-First](https://img.shields.io/badge/Privacy-Offline%20by%20Default-10b981?style=flat-square)](#privacy--privileges)

[Download Latest (`AeroDisk.exe`)](https://github.com/asdofficial/aerodisk/releases/latest/download/AeroDisk.exe) · [Product Manifest](docs/product.json) · [Changelog](CHANGELOG.md) · [Security Policy](SECURITY.md)

</div>

---

**AeroDisk** is a local-first Windows 10/11 desktop utility built with **Tauri 2, Rust, React, TypeScript, Tailwind CSS v4, and SQLite (WAL)**. It helps you see what fills your drives, safely clean regenerable caches without TOCTOU races, audit suspicious processes/autostart items, apply reversible Windows tweaks, and diagnose BSOD/system crashes.

![AeroDisk Overview](docs/images/preview_light.png)

---

## Key Features

- **Native Deep Scan Engine**: Bounded-concurrency Rust scanner with `\\?\` long-path support, reparse-point cycle protection, cloud placeholder non-hydration, NTFS hard-link deduplication, and `GetCompressedFileSizeW` sparse/compressed size accuracy.
- **Storage Breakdown & Interactive Treemap**: Clear separation between user files, system/protected space, and free space, plus a squarified treemap with floating tooltips and zero-rescan drill-down.
- **Virtualized Storage Explorer & Large Files**: Browse thousands of folders smoothly without rescanning, with inline proportional size bars, sorting, search, extension filtering, and Windows Explorer integration.
- **Safe Cleanup Engine (Anti-TOCTOU)**: Four-tier safety classification, SHA-256 plan checksums, handle-based `SetFileInformationByHandle(FileDispositionInfo)` deletion, recursive protected-path enforcement, honest Recycle Bin accounting (`movedToRecycleBytes` vs `verifiedReclaimedBytes`), and SQLite WAL audit logging.
- **Security Guard (Offline Heuristic Auditor)**: Read-only running process, cryptominer, core Windows binary masquerade, obfuscated LOLBin script, and persistence auditor with dynamic `%SystemRoot%` / `%SystemRoot%\Temp` Authenticode verification, SHA-256 hashing, and official Windows Defender (`MpCmdRun.exe`) on-demand scanning.
- **Safe System Optimizer**: Reversible, device-aware Windows tweaks backed up in SQLite `tweak_backups` with RAM/laptop guards, mandatory pre-apply confirmation, and explicit exclusion of risky registry hacks.
- **System Repair & Crash Diagnostics**: 30-day Event Log diagnostics (`BugCheck 1001`, `Kernel-Power 41`, NTFS/Disk `55/7/51`), Minidump listing, offline BSOD stop-code decoder, hardware/BIOS health pre-check, and gated `DISM` / `sfc /scannow` / `chkdsk /scan` / Winsock reset tools running asynchronously with private `%LOCALAPPDATA%` logs.

---

## Privacy & Privileges

- **Offline by Default**: Zero telemetry, zero cloud sync, and zero background network requests. The only optional network request is the manual **Cek Update** button in **Tentang (About)**, which connects to GitHub Releases over Windows Schannel HTTPS only when clicked.
- **Least Privilege**: Drive scanning, Storage Explorer, Large Files, and standard Cleanup run as a standard Windows user without Administrator rights. UAC elevation is requested only when you explicitly approve system-level **System Optimizer** or **System Repair** actions.
- **Protected Path Enforcement**: Windows system folders (`Windows`, `System32`, `WinSxS`, `Windows.old`), `.git` repositories, virtual disks, credentials, and user personal folders are strictly blocked from cleanup.

---

## Quick Start & Verification

1. Download **`AeroDisk.exe`** (portable) or **`AeroDisk_*_x64-setup.exe`** (NSIS installer) from [Releases](https://github.com/asdofficial/aerodisk/releases/latest).
2. Verify SHA-256 integrity against the official [`SHA256SUMS.txt`](https://github.com/asdofficial/aerodisk/releases/latest/download/SHA256SUMS.txt) published alongside each GitHub Release:
   ```powershell
   Get-FileHash .\AeroDisk.exe -Algorithm SHA256
   ```
   *(Open-source GitHub Releases builds are not signed with a paid EV Authenticode certificate — always verify against `SHA256SUMS.txt`.)*
3. Run `AeroDisk.exe` as a standard Windows user, pick a drive or folder, and click **Scan**.

---

## Web Integration & Product Manifest

- **Product JSON Manifest:** `https://raw.githubusercontent.com/asdofficial/aerodisk/main/docs/product.json`
- **Version Check:** `https://raw.githubusercontent.com/asdofficial/aerodisk/main/VERSION.txt`
- **Direct Latest `.exe`:** `https://github.com/asdofficial/aerodisk/releases/latest/download/AeroDisk.exe`
- **Release Checksums:** `https://github.com/asdofficial/aerodisk/releases/latest/download/SHA256SUMS.txt`

---

## Development & Testing

```powershell
git clone https://github.com/asdofficial/aerodisk.git
cd aerodisk
npm ci
npx tsc --noEmit
npx vitest run
npm run build
cargo test --manifest-path src-tauri/Cargo.toml
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
npm run tauri build -- --no-bundle
```

See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md) for details. Licensed under the [MIT License](LICENSE) by **ASD Open Source Project**.
