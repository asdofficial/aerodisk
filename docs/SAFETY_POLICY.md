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
