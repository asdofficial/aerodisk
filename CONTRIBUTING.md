# Contributing to AeroDisk

Thank you for your interest in contributing to **AeroDisk**.

## Prerequisites
- **Windows 10 / Windows 11 (x64)**
- **Node.js 22+** and **npm**
- **Rust** (`rustup` stable-x86_64-pc-windows-gnu or MSVC) and **MinGW-w64 (WinLibs)** / **Visual Studio Build Tools**
- **Microsoft Edge WebView2 Runtime** (pre-installed on Windows 11)

## Local Development
```powershell
npm install
npm run dev          # Frontend preview (browser)
npm run tauri dev    # Full native desktop app
```

## Required Verification Before Opening a PR
All pull requests must pass:
```powershell
npx tsc --noEmit
npx vitest run
npm run build
cargo test --manifest-path src-tauri/Cargo.toml
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets
```

## Architecture & Safety Rules
- Keep `src-tauri/src/ipc/contracts.rs` and `src/types/ipc.ts` synchronized 1:1.
- Never bypass `is_hard_protected_path` or pre-execution target revalidation in `src-tauri/src/cleanup/`.
- Keep AeroDisk 100% offline: do not add telemetry, analytics, or external network requests.
