<div align="center">

# AeroDisk

**Fast, Safe Windows Storage Analyzer & Cleanup Manager**

[![Latest Release](https://img.shields.io/github/v/release/asdofficial/aerodisk?style=flat-square&color=2563eb&label=Release)](https://github.com/asdofficial/aerodisk/releases/latest)
[![Platform](https://img.shields.io/badge/Platform-Windows%2010%20%2F%2011-2563eb?style=flat-square)](https://github.com/asdofficial/aerodisk/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-71717a?style=flat-square)](LICENSE)
[![Offline-First](https://img.shields.io/badge/Privacy-100%25%20Offline-10b981?style=flat-square)](#privacy--safety)

[Download Latest (`AeroDisk.exe`)](https://github.com/asdofficial/aerodisk/releases/latest/download/AeroDisk.exe) · [Product Manifest](docs/product.json) · [Changelog](CHANGELOG.md) · [Security Policy](SECURITY.md)

</div>

---

**AeroDisk** is a local-first Windows 10/11 desktop application built with **Tauri 2, Rust, React, TypeScript, and Tailwind CSS v4**. It helps you see what is filling your drives, explore deeply nested folders without rescanning, and clean up safe caches with strict pre-execution verification.

![AeroDisk Overview](docs/images/preview_light.png)

---

## Key Features

- **Native Deep Scan Engine**: Bounded-concurrency Rust scanner with `\\?\` long-path support, reparse-point cycle protection, cloud placeholder non-hydration, NTFS hard-link deduplication, and `GetCompressedFileSizeW` sparse/compressed size accuracy.
- **Storage Breakdown & Interactive Treemap**: Clear separation between user files, system/protected space, and free space, plus a squarified treemap with floating tooltips and click-to-drill-down.
- **Virtualized Storage Explorer & Large Files**: Browse thousands of folders smoothly without rescanning, with inline proportional size bars, sorting, search, extension filtering, and Windows Explorer integration.
- **Offline Smart Detection**: Versioned rule engine categorizing Windows, Development, AI/Creative, Mobile/Virtualization, and General Large Storage items.
- **Safe Cleanup Engine**: Four-tier safety classification (`Safe to clean`, `Review first`, `Use caution`, `Protected`), SHA-256 plan checksums, immediate pre-execution disk revalidation, Recycle Bin & Permanent Delete separation, and local SQLite audit logging.

---

## Privacy & Safety

- **Offline-First**: Zero telemetry, zero cloud sync, and zero background network requests. The only optional network request is the manual **Check for Updates** button in **About**, which queries GitHub Releases only when clicked.
- **Protected Path Enforcement**: Windows system folders (`Windows`, `System32`, `WinSxS`, `Windows.old`), `.git` repositories, virtual disks, credentials, and user personal folders are blocked from cleanup.

---

## Quick Start

1. Download **`AeroDisk.exe`** from [Releases](https://github.com/asdofficial/aerodisk/releases/latest).
2. Run `AeroDisk.exe` as a standard Windows user.
3. Select a drive or folder and click **Scan**.

**Verification (`SHA256SUMS.txt`):**
- Official SHA-256 checksums for both portable `AeroDisk.exe` and the NSIS installer (`AeroDisk_*_x64-setup.exe`) are generated in GitHub Actions and published alongside each release in [`SHA256SUMS.txt`](https://github.com/asdofficial/aerodisk/releases/latest/download/SHA256SUMS.txt).

---

## Web Integration & Product Manifest

- **Product JSON Manifest:** `https://raw.githubusercontent.com/asdofficial/aerodisk/main/docs/product.json`
- **Version Check:** `https://raw.githubusercontent.com/asdofficial/aerodisk/main/VERSION.txt`
- **Direct Latest `.exe`:** `https://github.com/asdofficial/aerodisk/releases/latest/download/AeroDisk.exe`

---

## Development & Testing

```powershell
git clone https://github.com/asdofficial/aerodisk.git
cd aerodisk
npm install
npx tsc --noEmit
npx vitest run
cargo test --manifest-path src-tauri/Cargo.toml
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets
npm run tauri build -- --no-bundle
```

See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md) for details. Licensed under the [MIT License](LICENSE).
