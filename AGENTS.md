# AeroDisk — Agent Operational Handbook

**AeroDisk** is a local-first Windows 10/11 desktop storage analyzer and safe storage manager built with **Tauri 2 + Rust + React + TypeScript + Tailwind CSS + Zustand + Lucide**.

## Repository Layout
- `src/` — React + TypeScript frontend (`types/`, `services/`, `store/`, `utils/`, `fixtures/`, `components/`, `views/`)
- `src-tauri/` — Rust backend (`ipc/`, `drives/`, `scanner/`, `aggregator/`, `index/`, `windows_integration/`, plus M3–M5 stubs)
- `docs/` — Canonical project documentation (`PRD.md`, `ARCHITECTURE.md`, `SAFETY_POLICY.md`, `ROADMAP.md`, `STATUS.md`)

## Module Ownership (Multi-Agent Collaboration)
- **Agent A (Backend / Systems)**: `src-tauri/src/drives/`, `src-tauri/src/scanner/`, `src-tauri/src/aggregator/`, `src-tauri/src/index/`, `src-tauri/src/windows_integration/`
- **Agent B (Frontend / UI)**: `src/components/`, `src/views/`, `src/store/`, `src/utils/`, `src/index.css`
- **Agent C (Rules / Safety / Docs / QA)**: `src-tauri/src/detection/`, `src-tauri/src/safety/`, `src-tauri/src/cleanup/`, `src/fixtures/`, `docs/`, test suites

Keep `src-tauri/src/ipc/contracts.rs` and `src/types/ipc.ts` synchronized 1:1.

## Build & Test Commands
- Frontend typecheck: `npm run typecheck`
- Frontend unit & UI tests: `npm run test`
- Frontend production build: `npm run build`
- Backend check/test (requires `rustc`, `cargo`, and MSVC Build Tools): `cargo check --manifest-path src-tauri/Cargo.toml` and `cargo test --manifest-path src-tauri/Cargo.toml`

## Non-Negotiable Safety & Honesty Rules
1. **No destructive cleanup in M0–M2**: Do not register any delete/trash/unlink IPC commands until M4/M5 safety revalidation is complete.
2. **No fake live data**: In browser preview mode without Tauri, never present synthetic fixture data as live disk data. Require explicit user opt-in and display a clear `SYNTHETIC FIXTURE` badge.
3. **Offline-first**: Zero network calls, zero telemetry, zero external font/CDN requests.
4. **Honest verification**: Never report unexecuted commands or missing toolchains as passing.
