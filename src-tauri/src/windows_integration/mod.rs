use std::path::{Path, PathBuf};
use std::process::Command;

use crate::ipc::IpcError;

fn strip_extended_prefix(path: &Path) -> PathBuf {
    let s = path.to_string_lossy();
    if let Some(rest) = s.strip_prefix(r"\\?\UNC\") {
        return PathBuf::from(format!(r"\\{rest}"));
    }
    if let Some(rest) = s.strip_prefix(r"\\?\") {
        return PathBuf::from(rest);
    }
    path.to_path_buf()
}

pub fn system_root_dir() -> PathBuf {
    std::env::var_os("SystemRoot")
        .or_else(|| std::env::var_os("WINDIR"))
        .map(PathBuf::from)
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or_else(|| PathBuf::from(r"C:\Windows"))
}

pub fn system32_exe(name: &str) -> PathBuf {
    system_root_dir().join("System32").join(name)
}

pub fn windows_exe(name: &str) -> PathBuf {
    system_root_dir().join(name)
}

pub fn powershell_exe() -> PathBuf {
    system_root_dir()
        .join("System32")
        .join("WindowsPowerShell")
        .join("v1.0")
        .join("powershell.exe")
}

/// Validates a path against active scan roots. Fails closed if `allowed_roots` is empty.
pub fn validate_local_path(raw: &str, allowed_roots: &[PathBuf]) -> Result<PathBuf, IpcError> {
    validate_allowed_path(raw, allowed_roots, &[])
}

/// Validates a path against active scan roots OR exact allowlisted paths (e.g. from Security Audit).
/// Fails closed when both allowlists are empty.
pub fn validate_allowed_path(
    raw: &str,
    allowed_roots: &[PathBuf],
    allowed_exact_paths: &[PathBuf],
) -> Result<PathBuf, IpcError> {
    if raw.trim().is_empty() || raw.contains('\0') {
        return Err(IpcError::new(
            "INVALID_PATH",
            "Path must be a non-empty valid string",
        ));
    }
    if allowed_roots.is_empty() && allowed_exact_paths.is_empty() {
        return Err(IpcError::new(
            "NO_ALLOWED_ROOTS",
            "No active scan or security audit allowlist is available for this path",
        ));
    }

    let canon = std::fs::canonicalize(raw)
        .map_err(|_| IpcError::new("PATH_NOT_FOUND", format!("Path does not exist: {raw}")))?;

    let within_root = allowed_roots.iter().any(|root| {
        std::fs::canonicalize(root)
            .map(|canon_root| canon.starts_with(&canon_root))
            .unwrap_or(false)
    });

    let matches_exact = allowed_exact_paths.iter().any(|allowed| {
        std::fs::canonicalize(allowed)
            .map(|canon_allowed| canon == canon_allowed)
            .unwrap_or(false)
    });

    if !within_root && !matches_exact {
        return Err(IpcError::new(
            "PATH_OUTSIDE_ALLOWLIST",
            "Path is outside active scan roots and security audit allowlist",
        ));
    }

    Ok(strip_extended_prefix(&canon))
}

pub fn reveal_in_explorer(raw_path: &str, allowed_roots: &[PathBuf]) -> Result<(), IpcError> {
    reveal_in_explorer_with_allowlist(raw_path, allowed_roots, &[])
}

pub fn reveal_in_explorer_with_allowlist(
    raw_path: &str,
    allowed_roots: &[PathBuf],
    allowed_exact_paths: &[PathBuf],
) -> Result<(), IpcError> {
    let path = validate_allowed_path(raw_path, allowed_roots, allowed_exact_paths)?;
    #[cfg(windows)]
    {
        Command::new(windows_exe("explorer.exe"))
            .arg(format!("/select,{}", path.display()))
            .spawn()
            .map_err(|e| IpcError::new("EXPLORER_FAILED", e.to_string()))?;
        Ok(())
    }
    #[cfg(not(windows))]
    {
        let _ = path;
        Err(IpcError::new(
            "UNSUPPORTED_OS",
            "Reveal in Explorer is only supported on Windows",
        ))
    }
}

pub fn open_containing_folder(raw_path: &str, allowed_roots: &[PathBuf]) -> Result<(), IpcError> {
    let path = validate_local_path(raw_path, allowed_roots)?;
    let target = if path.is_dir() {
        path
    } else {
        path.parent().unwrap_or(&path).to_path_buf()
    };
    #[cfg(windows)]
    {
        Command::new(windows_exe("explorer.exe"))
            .arg(target.as_os_str())
            .spawn()
            .map_err(|e| IpcError::new("EXPLORER_FAILED", e.to_string()))?;
        Ok(())
    }
    #[cfg(not(windows))]
    {
        let _ = target;
        Err(IpcError::new(
            "UNSUPPORTED_OS",
            "Open folder is only supported on Windows",
        ))
    }
}

const ALLOWED_GITHUB_PREFIX: &str = "https://github.com/asdofficial/aerodisk";

pub fn validate_external_url(url: &str) -> Result<&str, IpcError> {
    let trimmed = url.trim();
    if trimmed.is_empty()
        || trimmed.chars().any(|c| c.is_control() || c.is_whitespace())
        || trimmed.contains('"')
        || trimmed.contains('\'')
        || trimmed.contains('&')
        || trimmed.contains('|')
    {
        return Err(IpcError::new("INVALID_URL", "URL contains invalid characters"));
    }

    let valid = trimmed == ALLOWED_GITHUB_PREFIX
        || trimmed.starts_with(&format!("{ALLOWED_GITHUB_PREFIX}/"))
        || trimmed.starts_with(&format!("{ALLOWED_GITHUB_PREFIX}#"));

    if !valid {
        return Err(IpcError::new(
            "URL_NOT_ALLOWED",
            "Only official AeroDisk GitHub URLs are permitted",
        ));
    }
    Ok(trimmed)
}

pub fn open_external_url(url: &str) -> Result<(), IpcError> {
    let safe_url = validate_external_url(url)?;
    #[cfg(windows)]
    {
        Command::new(system32_exe("rundll32.exe"))
            .args(["url.dll,FileProtocolHandler", safe_url])
            .spawn()
            .map_err(|e| IpcError::new("OPEN_URL_FAILED", e.to_string()))?;
        Ok(())
    }
    #[cfg(not(windows))]
    {
        let _ = safe_url;
        Err(IpcError::new(
            "UNSUPPORTED_OS",
            "Opening external URLs is only supported on Windows",
        ))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs::File;
    use tempfile::TempDir;

    #[test]
    fn validates_local_path_against_scan_roots_and_fails_closed_when_empty() {
        let root = TempDir::new().unwrap();
        let inside = root.path().join("inside.txt");
        File::create(&inside).unwrap();

        let outside = TempDir::new().unwrap();
        let outside_file = outside.path().join("outside.txt");
        File::create(&outside_file).unwrap();

        assert!(validate_local_path("", &[]).is_err());
        assert!(validate_local_path("bad\0path", &[]).is_err());

        // Empty allowlist must fail closed
        let empty_err = validate_local_path(&inside.to_string_lossy(), &[]).unwrap_err();
        assert_eq!(empty_err.code, "NO_ALLOWED_ROOTS");

        let allowed = vec![root.path().to_path_buf()];
        let ok = validate_local_path(&inside.to_string_lossy(), &allowed).unwrap();
        assert!(!ok.to_string_lossy().starts_with(r"\\?\"));

        let err = validate_local_path(&outside_file.to_string_lossy(), &allowed).unwrap_err();
        assert_eq!(err.code, "PATH_OUTSIDE_ALLOWLIST");

        // Exact allowlist permits specific audited file without opening parent root
        let exact_ok = validate_allowed_path(
            &outside_file.to_string_lossy(),
            &[],
            std::slice::from_ref(&outside_file),
        )
        .unwrap();
        assert_eq!(exact_ok, strip_extended_prefix(&std::fs::canonicalize(&outside_file).unwrap()));
    }
}

#[cfg(test)]
mod url_tests {
    use super::validate_external_url;

    #[test]
    fn allows_official_aerodisk_github_urls() {
        assert!(validate_external_url("https://github.com/asdofficial/aerodisk").is_ok());
        assert!(validate_external_url("https://github.com/asdofficial/aerodisk/releases").is_ok());
        assert!(validate_external_url("https://github.com/asdofficial/aerodisk/issues/new").is_ok());
        assert!(validate_external_url("https://github.com/asdofficial/aerodisk#readme").is_ok());
    }

    #[test]
    fn rejects_non_allowlisted_or_malformed_urls() {
        assert!(validate_external_url("http://github.com/asdofficial/aerodisk").is_err());
        assert!(validate_external_url("https://github.com/other/repo").is_err());
        assert!(validate_external_url("file:///C:/Windows/System32/cmd.exe").is_err());
        assert!(validate_external_url("https://github.com/asdofficial/aerodisk & calc.exe").is_err());
    }
}
