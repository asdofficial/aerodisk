# AeroDisk — Safety Policy

## 1. Current Milestone Status
The gated **Safe Cleanup** pipeline (`create_cleanup_plan_cmd` -> Preview -> Confirm -> Revalidate -> `execute_cleanup_plan_cmd`) is active. Recycle Bin is the default mode; permanent deletion requires explicit secondary `DELETE` confirmation. All targets undergo hard-protected path checks (normalized across `\\?\` and UNC prefixes), handle-based reparse-point verification, and SQLite audit logging.

## 2. Four Safety Levels
1. **LOW_RISK**: Recognized regenerable cache or temporary artifacts satisfying all safety preconditions.
2. **REVIEW_REQUIRED**: Potential cleanup candidates requiring user review, app-state checks, or validation.
3. **HIGH_IMPACT**: Personal data, backups, virtual disks, installed software, recovery data, or items with significant consequences.
4. **PROTECTED**: Critical system files, protected paths, active system resources, and prohibited cleanup targets.

## 3. Mandatory Cleanup Pipeline (M4–M5)
`SCAN -> CLASSIFY -> PLAN -> PREVIEW -> CONFIRM -> REVALIDATE -> EXECUTE -> VERIFY -> REPORT`

- Classification and deletion authorization are strictly separate.
- Low-risk classification never authorizes automatic deletion.
- Before execution, backend must revalidate target identity, path boundaries, permissions, reparse-point status, and preconditions.

## 4. Protected Targets & Prohibited Actions
- **Protected**: `Windows`, `System32`, `WinSxS`, `Windows.old`, active `pagefile.sys` / `hiberfil.sys`, user documents/media, Apple MobileSync backups, WSL/Docker/VM virtual disks, app databases/profiles, Git repos/metadata, credentials/secrets.
- **Prohibited**: Silent deletion, wildcard-only deletion, forced app termination, automatic privilege escalation, permission/ownership bypass, registry cleaning, DISM ResetBase, or automated WSL unregister.

## 5. Read-Only Security Guard Policy
- **Heuristic Inspection Only**: Security Guard performs offline heuristic inspection of running processes, network endpoints, Authenticode signatures, and persistence entries (Run/RunOnce, Startup, Scheduled Tasks).
- **No Silent Kill or Auto-Delete**: AeroDisk never terminates processes or deletes executables automatically.
- **Official Defender Delegation**: Optional on-demand file scanning delegates exclusively to Microsoft's official `MpCmdRun.exe` (`-Scan -ScanType 3 -File <path>`).

## 6. Gated System Optimizer Policy
- **Allowlisted & Reversible Only**: Only curated, reversible Windows optimizations are permitted.
- **Mandatory Pre-Apply Education & Warning**: Every tweak requires explicit user confirmation in a modal showing mechanism, benefits, side effects, exact registry/command target, and device-specific warnings.
- **SQLite Original-Value Backup**: Original values are persisted in `tweak_backups` before any modification so **Restore Default** can revert accurately.
- **Explicit UAC Elevation**: HKLM/Admin tweaks trigger a genuine Windows UAC prompt only upon user confirmation.
- **Hard Exclusions**: Unsafe tweaks (`hypervisorlaunchtype off`, `autotuninglevel=disabled`, `WaitToKillServiceTimeout=300`, disabling `SysMain` or Defender real-time protection) are permanently excluded.

## 7. Gated Windows System Repair Policy
- **Official Microsoft Tools Only**: Only `DISM.exe` (`CheckHealth`, `ScanHealth`, `RestoreHealth`), `sfc /scannow`, `chkdsk C: /scan`, `ipconfig /flushdns` + `netsh winsock reset`, reversible `HiberbootEnabled` (Fast Startup) toggle, explicitly confirmed `shutdown /r /fw /t 5` (Reboot to UEFI/BIOS), and read-only Event Log / Minidump / BIOS / Battery / PhysicalDisk diagnostics are allowlisted.
- **Prohibited Repair Actions**: `DISM /ResetBase`, silent `chkdsk /f /r` forced reboots, third-party DLL downloaders, and registry cleaners remain strictly prohibited.
- **Mandatory Pre-Run Confirmation**: Every repair action requires explicit user confirmation in a modal showing exact command, estimated duration, data safety guarantee, and UAC/restart expectations.
