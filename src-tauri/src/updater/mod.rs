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
const AUTHENTICODE_HONEST_NOTE: &str =
    "Build open-source GitHub Releases belum ditandatangani sertifikat EV/Authenticode berbayar. Selalu verifikasi hash SHA-256 terhadap SHA256SUMS.txt resmi sebelum menjalankan file unduhan.";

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

pub fn parse_sha256_for_asset(sha256sums_body: &str, target_filename: &str) -> Option<String> {
    for line in sha256sums_body.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let mut parts = trimmed.split_whitespace();
        let hash = parts.next()?;
        let name = parts.next()?.trim_start_matches('*');
        if name.eq_ignore_ascii_case(target_filename)
            && hash.len() == 64
            && hash.chars().all(|c| c.is_ascii_hexdigit())
        {
            return Some(hash.to_lowercase());
        }
    }
    None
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

            let checksums_url = release
                .assets
                .iter()
                .find(|a| a.name.eq_ignore_ascii_case("SHA256SUMS.txt"))
                .and_then(|a| validate_external_url(&a.browser_download_url).ok())
                .map(|s| s.to_string());

            let expected_sha256 = checksums_url.as_deref().and_then(|url| {
                agent
                    .get(url)
                    .set("User-Agent", &format!("AeroDisk/{current}"))
                    .call()
                    .ok()
                    .and_then(|resp| resp.into_string().ok())
                    .and_then(|body| parse_sha256_for_asset(&body, "AeroDisk.exe"))
            });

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
                checksums_url,
                expected_sha256,
                authenticode_note: AUTHENTICODE_HONEST_NOTE.to_string(),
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
                checksums_url: None,
                expected_sha256: None,
                authenticode_note: AUTHENTICODE_HONEST_NOTE.to_string(),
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
            parse_version_txt("1.2.0|26 Dec 2026, 22:00\n"),
            Some("1.2.0".to_string())
        );
        assert_eq!(parse_version_txt(""), None);
    }

    #[test]
    fn parses_sha256sums_for_aerodisk_exe() {
        let sample = "fc683b821725a53435d51b51a6f25039d62a43919c3671062fc957b0da32ac03  AeroDisk.exe\n\
                      ff134f73de181cfa48092cafc5081eff7b45ae164cc067592e44e13861f19e47  AeroDisk_1.1.1_x64-setup.exe\n";
        assert_eq!(
            parse_sha256_for_asset(sample, "AeroDisk.exe"),
            Some("fc683b821725a53435d51b51a6f25039d62a43919c3671062fc957b0da32ac03".to_string())
        );
        assert_eq!(parse_sha256_for_asset("invalid_hash  AeroDisk.exe", "AeroDisk.exe"), None);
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
        assert!(result.expected_sha256.is_some());
    }
}
