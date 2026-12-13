# Changelog

All notable changes to **AeroDisk** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
