use std::path::Path;

use crate::index::StorageNode;
use crate::ipc::{DetectionFinding, SafetyLevel};

/// Checks non-overridable hard-protected paths on Windows.
/// Returns `Some(reason)` if the path must NEVER be deleted by AeroDisk.
pub fn is_hard_protected_path(path: &Path) -> Option<String> {
    let mut norm = path
        .to_string_lossy()
        .replace('/', "\\")
        .trim_end_matches('\\')
        .to_lowercase();
    if let Some(stripped) = norm.strip_prefix("\\\\?\\unc\\") {
        norm = format!("\\\\{stripped}");
    } else if let Some(stripped) = norm.strip_prefix("\\\\?\\") {
        norm = stripped.to_string();
    }

    // Drive roots like "c:" or "c:\"
    if norm.len() <= 2 && norm.ends_with(':') {
        return Some("Drive root cannot be deleted".into());
    }

    let protected_exact = [
        "\\windows",
        "\\windows\\system32",
        "\\windows\\syswow64",
        "\\windows\\winsxs",
        "\\windows\\prefetch",
        "\\windows.old",
        "\\system volume information",
        "\\boot",
        "\\recovery",
        "\\program files",
        "\\program files (x86)",
        "\\users",
    ];

    for suffix in protected_exact {
        if norm.ends_with(suffix) && norm.len() <= suffix.len() + 2 {
            return Some(format!("Protected Windows system path ({suffix})"));
        }
    }

    let protected_contains = [
        "\\windows\\system32\\",
        "\\windows\\syswow64\\",
        "\\windows\\winsxs\\",
        "\\windows.old\\",
        "\\system volume information\\",
        "\\mobilesync\\backup",
        "\\.ssh",
        "\\.aws",
        "\\.gnupg",
        "\\.kube",
        "\\appdata\\roaming\\mozilla\\firefox\\profiles",
        "\\appdata\\local\\google\\chrome\\user data",
        "\\appdata\\local\\microsoft\\edge\\user data",
        "\\appdata\\roaming\\code\\user",
    ];
    for pat in protected_contains {
        if norm.contains(pat) {
            return Some(format!("Protected system, backup, or credential path ({pat})"));
        }
    }

    let file_name = Path::new(&norm)
        .file_name()
        .map(|n| n.to_string_lossy().to_lowercase())
        .unwrap_or_default();

    if matches!(
        file_name.as_str(),
        "pagefile.sys"
            | "hiberfil.sys"
            | "swapfile.sys"
            | ".git"
            | ".env"
            | "id_rsa"
            | "id_ed25519"
            | "id_ecdsa"
            | "id_dsa"
            | "ntuser.dat"
    ) || file_name.starts_with(".env.")
        || file_name.starts_with("credentials.")
        || file_name.starts_with("secrets.")
    {
        return Some(format!("Protected system, Git, or secret target ({file_name})"));
    }

    if file_name.ends_with(".vhdx")
        || file_name.ends_with(".vmdk")
        || file_name.ends_with(".vdi")
        || file_name.ends_with(".kdbx")
        || file_name.ends_with(".pem")
        || file_name.ends_with(".key")
        || file_name.ends_with(".pfx")
        || file_name.ends_with(".p12")
    {
        return Some(format!("Protected virtual disk, key, or credential vault ({file_name})"));
    }

    // Protect user profile root (C:\Users\<name>) and primary personal folders
    if let Some(after_users) = norm.split("\\users\\").nth(1) {
        let parts: Vec<&str> = after_users.split('\\').filter(|p| !p.is_empty()).collect();
        if parts.len() == 1 {
            return Some("User profile root directory is protected".into());
        }
        if parts.len() == 2
            && matches!(
                parts[1],
                "documents" | "pictures" | "videos" | "music" | "desktop"
            )
        {
            return Some(format!("User personal folder ({}) is protected", parts[1]));
        }
    }

    None
}

pub fn evaluate_node_safety(
    node: &StorageNode,
    node_path: &str,
    finding: Option<&DetectionFinding>,
) -> (SafetyLevel, bool, Option<String>) {
    if node.parent_id.is_none() {
        return (
            SafetyLevel::Protected,
            false,
            Some("Scan root cannot be deleted".into()),
        );
    }
    if node.is_reparse_point {
        return (
            SafetyLevel::Protected,
            false,
            Some("Reparse points / junctions are blocked from deletion".into()),
        );
    }
    if node.is_cloud_placeholder {
        return (
            SafetyLevel::ReviewRequired,
            false,
            Some("Cloud-only placeholder has 0 local allocated bytes".into()),
        );
    }
    if let Some(reason) = is_hard_protected_path(Path::new(node_path)) {
        return (SafetyLevel::Protected, false, Some(reason));
    }

    if let Some(f) = finding {
        if f.safety_level == SafetyLevel::Protected || !f.cleanup_eligible {
            return (
                f.safety_level,
                false,
                Some(f.recommended_action.clone()),
            );
        }
        return (f.safety_level, true, None);
    }

    (SafetyLevel::ReviewRequired, true, None)
}
