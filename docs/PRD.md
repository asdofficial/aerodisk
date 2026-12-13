# AeroDisk — Product Requirements Document (PRD)

## 1. Vision
**AeroDisk** is a local-first Windows 10/11 desktop storage analyzer and safe storage manager. It helps users answer five core questions:
1. Why is my storage unexpectedly full?
2. Where exactly is the storage being consumed?
3. What are these files and directories?
4. Which items can be safely cleaned?
5. What are the consequences of removing them?

## 2. Target Platform & Constraints
- **OS**: Windows 10 and Windows 11 (x64)
- **Execution**: Standard user by default; no mandatory elevation, no accounts, no cloud services, no paid AI APIs, no telemetry.
- **Offline**: 100% local execution; zero network requests during normal operation.

## 3. Core User Journey
1. Launch AeroDisk and detect local drives with capacity, used, and free space.
2. Select a drive or directory and start a read-only deep scan.
3. Observe progressive scan results and cancel cleanly if needed.
4. Inspect volume accounting (logical vs allocated vs volume used vs unaccounted/protected).
5. Explore nested directories, treemap, and largest files/folders without rescanning.
6. (M3–M5) Review categorized storage insights, preview exact cleanup plans, confirm, revalidate, and execute safely.

## 4. Measurement Semantics
AeroDisk explicitly distinguishes:
- **Logical file size**: Sum of `file_len` bytes.
- **Allocated disk size**: Cluster-aligned / compressed / sparse on-disk bytes, deduplicated for NTFS hard links, `0` for unhydrated cloud placeholders.
- **Actual volume usage**: OS-reported `total_bytes - free_bytes`.
- **Accessible scanned usage**: Allocated bytes summed across accessible scanned entries.
- **Unaccounted / inaccessible usage**: Difference between volume used and scanned allocated usage (e.g., `System Volume Information`, protected directories, NTFS metadata, reserved storage).

## 5. Acceptance Criteria (MVP)
- Launches on Windows 10/11, discovers drives, and scans directories read-only.
- Handles hidden files, Unicode names, long paths (`\\?\`), reparse points (skipped by default), hard links, sparse/compressed files, and cloud placeholders (without hydrating).
- Reports inaccessible locations explicitly.
- Supports zero-rescan directory navigation, sorting, search, extension filtering, treemap, and largest files/folders.
- Enforces conservative safety policies before any future cleanup execution.
