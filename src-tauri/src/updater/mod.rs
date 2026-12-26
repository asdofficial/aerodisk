use std::cmp::Ordering;
use std::sync::Arc;
use std::time::Duration;

use chrono::Utc;
use serde::Deserialize;

use crate::ipc::{IpcError, UpdateCheckResult};
use crate::windows_integration::validate_external_url;

const LATEST_RELEASE_API: &str = "https://api.github.com/repos/asdofficial/aerodisk/releases/latest";
const VERSION_TXT_URL: &str = "https://raw.githubusercontent.com/asdofficial/aerodisk/main/VERSION.txt";
const RELEASES_PAGE_URL: &str = "https://github.com/asdofficial/aerodisk/releases";

#[derive(Debug, Deserialize)]
struct GitHubAsset {
    name: String,
    browser_download_url: String,
}

#[derive(Debug, Deserialize)]
struct GitHubRelease {
    tag_name: String,
    html_url: String,
    published_at: Option<String>,
    body: Option<String>,
    #[serde(default)]
    assets: Vec<GitHubAsset>,
}

pub fn parse_semver(raw: &str) -> (u64, u64, u64) {
    let clean = raw.trim().trim_start_matches(['v', 'V']);
    let mut parts = clean.split('.').map(|p| {
        p.split(['-', '+'])
            .next()
            .and_then(|num| num.parse::<u64>().ok())
            .unwrap_or(0)
    });
    let major = parts.next().unwrap_or(0);
    let minor = parts.next().unwrap_or(0);
    let patch = parts.next().unwrap_or(0);
    (major, minor, patch)
}

pub fn compare_semver(current: &str, latest: &str) -> Ordering {
    parse_semver(current).cmp(&parse_semver(latest))
}

pub fn parse_version_txt(raw: &str) -> Option<String> {
    let first = raw.lines().next()?.trim();
    let ver = first.split('|').next()?.trim().trim_start_matches(['v', 'V']);
    if ver.is_empty() {
        None
    } else {
        Some(ver.to_string())
    }
}

fn build_https_agent() -> Result<ureq::Agent, IpcError> {
    let tls_connector = ureq::native_tls::TlsConnector::new()
        .map_err(|e| IpcError::new("UPDATE_TLS_INIT_FAILED", e.to_string()))?;

    Ok(ureq::AgentBuilder::new()
        .timeout(Duration::from_secs(10))
        .tls_connector(Arc::new(tls_connector))
        .build())
}

pub fn check_for_updates() -> Result<UpdateCheckResult, IpcError> {
    let current = env!("CARGO_PKG_VERSION").to_string();
    let checked_at = Utc::now().to_rfc3339();
    let agent = build_https_agent()?;

    let resp = agent
        .get(LATEST_RELEASE_API)
        .set("User-Agent", &format!("AeroDisk/{current}"))
        .set("Accept", "application/vnd.github+json")
        .call();

    match resp {
        Ok(r) => {
            let release: GitHubRelease = r
                .into_json()
                .map_err(|e| IpcError::new("UPDATE_PARSE_FAILED", e.to_string()))?;
            let latest = release.tag_name.trim_start_matches(['v', 'V']).to_string();
            let update_available = compare_semver(&current, &latest) == Ordering::Less;

            let release_url = validate_external_url(&release.html_url)
                .unwrap_or(RELEASES_PAGE_URL)
                .to_string();

            let download_url = release
                .assets
                .iter()
                .find(|a| a.name.eq_ignore_ascii_case("AeroDisk.exe"))
                .and_then(|a| validate_external_url(&a.browser_download_url).ok())
                .map(|s| s.to_string());

            let release_notes = release.body.map(|b| {
                let trimmed = b.trim();
                if trimmed.chars().count() > 400 {
                    let short: String = trimmed.chars().take(397).collect();
                    format!("{short}...")
                } else {
                    trimmed.to_string()
                }
            });

            Ok(UpdateCheckResult {
                current_version: current,
                latest_version: latest,
                update_available,
                release_url,
                download_url,
                published_at: release.published_at,
                release_notes,
                checked_at,
            })
        }
        Err(ureq::Error::Status(404, _)) => {
            // Fallback to VERSION.txt if no GitHub Release has been published yet
            let txt = agent
                .get(VERSION_TXT_URL)
                .set("User-Agent", &format!("AeroDisk/{current}"))
                .call()
                .map_err(|e| IpcError::new("UPDATE_CHECK_FAILED", e.to_string()))?
                .into_string()
                .map_err(|e| IpcError::new("UPDATE_PARSE_FAILED", e.to_string()))?;

            let latest = parse_version_txt(&txt).unwrap_or_else(|| current.clone());
            let update_available = compare_semver(&current, &latest) == Ordering::Less;

            Ok(UpdateCheckResult {
                current_version: current,
                latest_version: latest,
                update_available,
                release_url: RELEASES_PAGE_URL.to_string(),
                download_url: None,
                published_at: None,
                release_notes: None,
                checked_at,
            })
        }
        Err(e) => Err(IpcError::new("UPDATE_CHECK_FAILED", e.to_string())),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compares_semver_accurately() {
        assert_eq!(compare_semver("1.0.0", "v1.0.0"), Ordering::Equal);
        assert_eq!(compare_semver("1.0.0", "v1.0.1"), Ordering::Less);
        assert_eq!(compare_semver("1.0.1", "v1.1.0"), Ordering::Less);
        assert_eq!(compare_semver("1.2.0", "v1.1.9"), Ordering::Greater);
    }

    #[test]
    fn parses_version_txt_format() {
        assert_eq!(
            parse_version_txt("1.0.1|14 Dec 2026, 02:04\n"),
            Some("1.0.1".to_string())
        );
        assert_eq!(parse_version_txt(""), None);
    }

    #[test]
    fn builds_native_tls_agent() {
        assert!(build_https_agent().is_ok());
    }

    #[test]
    #[ignore = "opt-in live network check against GitHub Releases"]
    fn live_github_update_check_succeeds() {
        let result = check_for_updates().expect("HTTPS update check should succeed");
        assert!(!result.latest_version.is_empty());
        assert!(result.release_url.starts_with("https://github.com/asdofficial/aerodisk"));
    }
}
