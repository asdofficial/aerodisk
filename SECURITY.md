# Security Policy

## Supported Versions

| Version | Supported |
| --- | --- |
| 1.0.x | Yes |

## Security & Safety Guarantees
- **100% Offline**: AeroDisk does not transmit file names, paths, scan history, or telemetry.
- **Protected Path Enforcement**: Windows system directories (`Windows`, `System32`, `WinSxS`, `Windows.old`), `.git` repositories, virtual disks, credentials, and user personal folders are blocked from cleanup.
- **Pre-Execution Revalidation**: Every cleanup target is revalidated on disk immediately before deletion (existence, reparse-point check, canonical scan-root boundary check, and file modification check).
- **Allowlisted External Links**: `open_external_url` only permits `https://github.com/asdofficial/aerodisk` URLs and never invokes a shell.

## Reporting a Vulnerability
Please report security issues privately via [GitHub Security Advisories](https://github.com/asdofficial/aerodisk/security/advisories/new) or open an issue without exposing sensitive personal data.
