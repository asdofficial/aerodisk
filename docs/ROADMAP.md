# AeroDisk — Development Roadmap

- **M0: Foundation** — Environment check, canonical docs, Tauri 2 + React + TS + Tailwind + Vitest scaffold.
- **M1: Read-Only Scan Engine** — Drive discovery, bounded-concurrency recursive scanner, long-path/Unicode/reparse/hard-link/cloud-placeholder handling, bottom-up aggregator, arena `StorageIndex`, Rust unit tests.
- **M2: Storage Visualization** — Overview dashboard, drive selector, volume accounting, squarified treemap, virtualized Storage Explorer, Large Files/Folders, search/sort/filter, inaccessible-paths drawer, Vitest suites.
- **M3: Smart Detection** — Versioned offline rule engine, storage categories, confidence & risk classification, SQLite scan history.
- **M4: Safety & Cleanup Planning** — Safety policy enforcement, dry-run planner, exact operation preview, safety tests.
- **M5: Cleanup Execution** — Explicit confirmation, backend revalidation, Recycle Bin / permanent delete separation, audit logging, before/after verification.
- **M6: Release Readiness** — Benchmarks, UI polish, integration tests, Windows packaging.
- **Future Scope**: NTFS/MFT fast scanner, incremental scans, duplicate detection, uninstaller integration.
