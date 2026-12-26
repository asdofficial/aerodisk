use std::collections::HashMap;
use std::fs::File;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::time::Instant;

use chrono::Utc;
use serde::Deserialize;
use sha2::{Digest, Sha256};

use crate::ipc::{
    DataOrigin, DefenderScanResult, DefenderScanStatus, FileHashResult, IpcError,
    NetworkEndpointDto, PersistenceAuditItem, ProcessAuditItem, SecurityAuditReport,
    SecurityAuditSummary, SecurityFindingCategory, SecurityRiskLevel, SignatureStatus,
};
use crate::windows_integration;

const MINER_KEYWORDS: &[&str] = &[
    "xmrig",
    "stratum+tcp://",
    "stratum+ssl://",
    "--donate-level",
    "randomx",
    "cryptonight",
    "ethminer",
    "t-rex",
    "lolminer",
    "nbminer",
    "phoenixminer",
    "gminer",
    "ccminer",
    "cpuminer",
    "-a rx/0",
    "--coin monero",
];

const MINING_PORTS: &[u16] = &[3333, 4444, 5555, 7777, 8888, 9999, 14433, 14444, 45700];

const WINDOWS_CORE_BINARIES: &[&str] = &[
    "svchost.exe",
    "csrss.exe",
    "lsass.exe",
    "smss.exe",
    "wininit.exe",
    "services.exe",
    "explorer.exe",
    "conhost.exe",
    "runtimebroker.exe",
    "taskhostw.exe",
    "dwm.exe",
];

const LOLBIN_NAMES: &[&str] = &[
    "powershell.exe",
    "pwsh.exe",
    "cmd.exe",
    "mshta.exe",
    "wscript.exe",
    "cscript.exe",
    "rundll32.exe",
    "regsvr32.exe",
];

const OBFUSCATION_FLAGS: &[&str] = &[
    "-enc ",
    "-encodedcommand",
    "frombase64string",
    "downloadstring",
    "invoke-expression",
    "iex(",
    "iex ",
    "-w hidden",
    "-windowstyle hidden",
    "bypass -c",
];

const SUSPICIOUS_PATH_SEGMENTS: &[&str] = &[
    "\\appdata\\local\\temp\\",
    "\\windows\\temp\\",
    "\\users\\public\\",
    "\\$recycle.bin\\",
    "\\downloads\\",
];

const WRITABLE_WINDOWS_SUBDIRS: &[&str] = &[
    "\\temp\\",
    "\\tasks\\",
    "\\tracing\\",
    "\\debug\\",
    "\\system32\\tasks\\",
    "\\syswow64\\tasks\\",
    "\\registration\\crmlog\\",
    "\\system32\\spool\\drivers\\color\\",
];

fn normalize_dir_prefix(raw: &str) -> String {
    let mut norm = raw.trim().replace('/', "\\").to_lowercase();
    while norm.ends_with('\\') && norm.len() > 3 {
        norm.pop();
    }
    norm
}

pub fn is_writable_windows_subdir(path_lower: &str, sys_root_lower: &str) -> bool {
    let root = normalize_dir_prefix(sys_root_lower);
    WRITABLE_WINDOWS_SUBDIRS
        .iter()
        .any(|sub| path_lower.starts_with(&format!("{root}{sub}")))
}

/// Returns true only for immutable core Windows directories that are NOT user-writable.
pub fn is_immutable_windows_system_dir(path_lower: &str, sys_root_lower: &str) -> bool {
    let root = normalize_dir_prefix(sys_root_lower);
    if is_writable_windows_subdir(path_lower, &root) {
        return false;
    }
    path_lower.starts_with(&format!("{root}\\system32\\"))
        || path_lower.starts_with(&format!("{root}\\syswow64\\"))
        || path_lower.starts_with(&format!("{root}\\winsxs\\"))
}

fn current_system_root_lower() -> String {
    normalize_dir_prefix(&windows_integration::system_root_dir().to_string_lossy())
}

fn current_program_files_prefixes() -> Vec<String> {
    let mut out = Vec::new();
    for key in ["ProgramFiles", "ProgramFiles(x86)"] {
        if let Ok(val) = std::env::var(key) {
            if !val.trim().is_empty() {
                out.push(normalize_dir_prefix(&val));
            }
        }
    }
    if out.is_empty() {
        out.push("c:\\program files".to_string());
        out.push("c:\\program files (x86)".to_string());
    }
    out
}

const SCRIPT_EXTENSIONS: &[&str] = &[".vbs", ".vbe", ".js", ".jse", ".hta", ".ps1", ".bat"];

#[derive(Debug, Clone)]
pub struct RawProcessRecord {
    pub pid: u32,
    pub parent_pid: u32,
    pub name: String,
    pub path: Option<String>,
    pub command_line: Option<String>,
    pub memory_bytes: u64,
    pub cpu_seconds: f64,
    pub signature_status: SignatureStatus,
    pub signer_name: Option<String>,
}

#[derive(Debug, Clone)]
pub struct RawPersistenceRecord {
    pub id: String,
    pub source: String,
    pub name: String,
    pub command: String,
    pub target_path: Option<String>,
    pub signature_status: SignatureStatus,
}

fn is_loopback(addr: &str) -> bool {
    let trimmed = addr.trim();
    trimmed == "127.0.0.1" || trimmed == "::1" || trimmed == "0.0.0.0" || trimmed == "::"
}

pub fn evaluate_process(
    raw: &RawProcessRecord,
    endpoints: &[NetworkEndpointDto],
) -> ProcessAuditItem {
    let sys_root = current_system_root_lower();
    let prog_files = current_program_files_prefixes();
    evaluate_process_with_roots(raw, endpoints, &sys_root, &prog_files)
}

pub fn evaluate_process_with_roots(
    raw: &RawProcessRecord,
    endpoints: &[NetworkEndpointDto],
    system_root: &str,
    program_files_roots: &[String],
) -> ProcessAuditItem {
    let sys_root = normalize_dir_prefix(system_root);
    let sys_root_prefix = format!("{sys_root}\\");
    let name_lower = raw.name.to_lowercase();
    let path_lower = raw
        .path
        .as_deref()
        .unwrap_or("")
        .replace('/', "\\")
        .to_lowercase();
    let cmd_lower = raw.command_line.as_deref().unwrap_or("").to_lowercase();

    let mut reasons: Vec<String> = Vec::new();
    let mut risk_level = SecurityRiskLevel::Safe;
    let mut category: Option<SecurityFindingCategory> = None;

    let miner_kw = MINER_KEYWORDS
        .iter()
        .find(|kw| name_lower.contains(**kw) || cmd_lower.contains(**kw));
    let mining_conn = endpoints
        .iter()
        .find(|ep| ep.is_mining_port && !is_loopback(&ep.remote_address));

    if let Some(kw) = miner_kw {
        risk_level = SecurityRiskLevel::High;
        category = Some(SecurityFindingCategory::Cryptominer);
        reasons.push(format!("Terdeteksi pola cryptominer: '{kw}'"));
    }
    if let Some(ep) = mining_conn {
        risk_level = SecurityRiskLevel::High;
        category = Some(SecurityFindingCategory::Cryptominer);
        reasons.push(format!(
            "Koneksi aktif ke port pool mining umum ({}:{})",
            ep.remote_address, ep.remote_port
        ));
    }

    let in_writable_win_dir = is_writable_windows_subdir(&path_lower, &sys_root);

    if WINDOWS_CORE_BINARIES.contains(&name_lower.as_str())
        && !path_lower.is_empty()
        && (!path_lower.starts_with(&sys_root_prefix) || in_writable_win_dir)
    {
        risk_level = SecurityRiskLevel::High;
        category = Some(SecurityFindingCategory::Masquerade);
        reasons.push(format!(
            "Nama proses inti Windows ({}) berjalan di lokasi tidak sah ({})",
            raw.name,
            raw.path.as_deref().unwrap_or("unknown")
        ));
    }

    if LOLBIN_NAMES.contains(&name_lower.as_str()) {
        if let Some(flag) = OBFUSCATION_FLAGS.iter().find(|f| cmd_lower.contains(**f)) {
            if risk_level > SecurityRiskLevel::High {
                risk_level = SecurityRiskLevel::High;
                category = Some(SecurityFindingCategory::SuspiciousScript);
            }
            reasons.push(format!(
                "Skrip sistem ({}) memakai argumen tersembunyi/encoded ('{}')",
                raw.name,
                flag.trim()
            ));
        }
    }

    let in_suspicious_dir = in_writable_win_dir
        || SUSPICIOUS_PATH_SEGMENTS
            .iter()
            .any(|seg| path_lower.contains(seg));
    let is_unsigned_or_invalid = matches!(
        raw.signature_status,
        SignatureStatus::Unsigned | SignatureStatus::Invalid
    );
    let in_program_files = program_files_roots
        .iter()
        .any(|pf| path_lower.starts_with(&format!("{}\\", normalize_dir_prefix(pf))));

    if in_suspicious_dir && is_unsigned_or_invalid {
        if risk_level > SecurityRiskLevel::Medium {
            risk_level = SecurityRiskLevel::Medium;
            category = Some(SecurityFindingCategory::UnsignedBackground);
        }
        reasons.push(
            "Executable tidak bertanda tangan digital (unsigned) dan berjalan dari folder sementara/writable Windows/Downloads"
                .to_string(),
        );
    } else if is_unsigned_or_invalid
        && raw.memory_bytes > 400 * 1024 * 1024
        && !path_lower.is_empty()
        && !is_immutable_windows_system_dir(&path_lower, &sys_root)
        && !in_program_files
    {
        if risk_level > SecurityRiskLevel::Review {
            risk_level = SecurityRiskLevel::Review;
            category = Some(SecurityFindingCategory::UnsignedBackground);
        }
        reasons.push(
            "Proses unsigned memakai RAM > 400 MB di luar folder Program Files / sistem Windows"
                .to_string(),
        );
    }

    let (what_it_means, recommended_action) = match (risk_level, category) {
        (SecurityRiskLevel::High, Some(SecurityFindingCategory::Cryptominer)) => (
            "Indikasi kuat aktivitas cryptojacking/mining di latar belakang. False positive jarang terjadi kecuali Anda sengaja menjalankan miner atau node lokal.".to_string(),
            "Scan file dengan Windows Defender, periksa lokasi file, dan hentikan lewat Task Manager bila tidak Anda kenal.".to_string(),
        ),
        (SecurityRiskLevel::High, Some(SecurityFindingCategory::Masquerade)) => (
            "Proses memakai nama sistem Windows resmi tetapi lokasinya bukan di C:\\Windows\\. Ini teknik penyamaran umum malware.".to_string(),
            "Segera scan file dengan Windows Defender dan cek SHA-256 sebelum mengambil tindakan.".to_string(),
        ),
        (SecurityRiskLevel::High, Some(SecurityFindingCategory::SuspiciousScript)) => (
            "Interpreter skrip (PowerShell/CMD/MSHTA) dijalankan dengan parameter tersembunyi atau encoded. Bisa berasal dari skrip installer/dev atau payload berbahaya.".to_string(),
            "Periksa command line lengkapnya; jika bukan dari alat developer/installer Anda, scan folder induknya dengan Windows Defender.".to_string(),
        ),
        (SecurityRiskLevel::Medium, _) => (
            "Aplikasi tanpa digital signature berjalan dari folder Temp/Public/Downloads. Bisa berupa installer portable/game launcher atau program mencurigakan.".to_string(),
            "Cek lokasi file dan scan dengan Windows Defender jika Anda tidak merasa menjalankannya.".to_string(),
        ),
        (SecurityRiskLevel::Review, _) => (
            "Proses unsigned dengan pemakaian memori cukup besar di luar direktori standar. Sering terjadi pada aplikasi portable atau build lokal.".to_string(),
            "Verifikasi penerbit aplikasi atau scan cepat dengan Windows Defender bila ragu.".to_string(),
        ),
        _ => (
            "Tidak ditemukan indikator heuristik mencurigakan pada proses ini.".to_string(),
            "Tidak perlu tindakan.".to_string(),
        ),
    };

    ProcessAuditItem {
        pid: raw.pid,
        parent_pid: raw.parent_pid,
        name: raw.name.clone(),
        path: raw.path.clone(),
        command_line: raw.command_line.clone(),
        memory_bytes: raw.memory_bytes,
        cpu_seconds: raw.cpu_seconds,
        signature_status: raw.signature_status,
        signer_name: raw.signer_name.clone(),
        risk_level,
        category,
        reasons,
        what_it_means,
        recommended_action,
        remote_endpoints: endpoints.to_vec(),
        sha256: None,
    }
}

pub fn evaluate_persistence(raw: &RawPersistenceRecord) -> PersistenceAuditItem {
    let cmd_lower = raw.command.replace('/', "\\").to_lowercase();
    let path_lower = raw
        .target_path
        .as_deref()
        .unwrap_or("")
        .replace('/', "\\")
        .to_lowercase();

    let mut reasons: Vec<String> = Vec::new();
    let mut risk_level = SecurityRiskLevel::Safe;

    if let Some(flag) = OBFUSCATION_FLAGS.iter().find(|f| cmd_lower.contains(**f)) {
        risk_level = SecurityRiskLevel::High;
        reasons.push(format!(
            "Entri autostart memakai argumen tersembunyi/encoded ('{}')",
            flag.trim()
        ));
    }

    let in_suspicious_dir = SUSPICIOUS_PATH_SEGMENTS
        .iter()
        .any(|seg| cmd_lower.contains(seg) || path_lower.contains(seg));
    let is_script = SCRIPT_EXTENSIONS
        .iter()
        .any(|ext| cmd_lower.contains(ext) || path_lower.ends_with(ext));
    let is_unsigned = matches!(
        raw.signature_status,
        SignatureStatus::Unsigned | SignatureStatus::Invalid
    );

    if in_suspicious_dir && (is_unsigned || is_script) {
        if risk_level > SecurityRiskLevel::Medium {
            risk_level = SecurityRiskLevel::Medium;
        }
        reasons.push(
            "Autostart mengarah ke folder Temp/Public/Downloads dengan file unsigned atau skrip"
                .to_string(),
        );
    } else if is_script && cmd_lower.contains("\\appdata\\") && is_unsigned {
        if risk_level > SecurityRiskLevel::Review {
            risk_level = SecurityRiskLevel::Review;
        }
        reasons.push("Autostart menjalankan skrip dari folder AppData".to_string());
    }

    let (what_it_means, recommended_action) = if risk_level == SecurityRiskLevel::Safe {
        (
            "Entri startup standar tanpa indikator mencurigakan.".to_string(),
            "Tidak perlu tindakan.".to_string(),
        )
    } else {
        (
            "Entri autostart ini berjalan otomatis saat Windows menyala dari lokasi/parameter yang tidak lazim. Bisa berasal dari skrip utilitas atau mekanisme persistensi malware.".to_string(),
            "Buka lokasi file target dan scan dengan Windows Defender jika Anda tidak mengenalnya.".to_string(),
        )
    };

    PersistenceAuditItem {
        id: raw.id.clone(),
        source: raw.source.clone(),
        name: raw.name.clone(),
        command: raw.command.clone(),
        target_path: raw.target_path.clone(),
        signature_status: raw.signature_status,
        risk_level,
        reasons,
        what_it_means,
        recommended_action,
    }
}

fn compute_file_hash_canonical(clean: &Path) -> Result<FileHashResult, IpcError> {
    let meta = std::fs::metadata(clean)
        .map_err(|e| IpcError::new("HASH_FAILED", format!("Cannot read file metadata: {e}")))?;
    if !meta.is_file() {
        return Err(IpcError::new("INVALID_FILE", "Target path is not a file"));
    }
    let mut file = File::open(clean)
        .map_err(|e| IpcError::new("HASH_FAILED", format!("Cannot open file: {e}")))?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 65536];
    loop {
        let n = file
            .read(&mut buf)
            .map_err(|e| IpcError::new("HASH_FAILED", format!("Failed reading file: {e}")))?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    let digest = format!("{:x}", hasher.finalize());
    Ok(FileHashResult {
        path: clean.to_string_lossy().to_string(),
        sha256: digest,
        size_bytes: meta.len(),
    })
}

pub fn compute_file_hash(
    raw_path: &str,
    allowed_roots: &[PathBuf],
    allowed_exact_paths: &[PathBuf],
) -> Result<FileHashResult, IpcError> {
    let clean = windows_integration::validate_allowed_path(
        raw_path,
        allowed_roots,
        allowed_exact_paths,
    )?;
    compute_file_hash_canonical(&clean)
}

pub fn scan_file_with_defender(
    raw_path: &str,
    allowed_roots: &[PathBuf],
    allowed_exact_paths: &[PathBuf],
) -> Result<DefenderScanResult, IpcError> {
    let clean = windows_integration::validate_allowed_path(
        raw_path,
        allowed_roots,
        allowed_exact_paths,
    )?;
    let clean_str = clean.to_string_lossy().to_string();

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;

        let candidates = [
            std::env::var_os("ProgramFiles")
                .map(|p| Path::new(&p).join("Windows Defender\\MpCmdRun.exe")),
            Some(Path::new("C:\\Program Files\\Windows Defender\\MpCmdRun.exe").to_path_buf()),
        ];

        let exe = candidates
            .into_iter()
            .flatten()
            .find(|p| p.exists());

        let Some(mpcmd) = exe else {
            return Ok(DefenderScanResult {
                path: clean_str,
                status: DefenderScanStatus::Unavailable,
                summary: "Windows Defender CLI (MpCmdRun.exe) tidak ditemukan di perangkat ini."
                    .to_string(),
                scanned_at: Utc::now().to_rfc3339(),
            });
        };

        let output = std::process::Command::new(mpcmd)
            .args(["-Scan", "-ScanType", "3", "-File", &clean_str])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| IpcError::new("DEFENDER_RUN_FAILED", e.to_string()))?;

        let code = output.status.code().unwrap_or(-1);
        let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let combined = if !stdout.is_empty() { stdout } else { stderr };

        let (status, summary) = match code {
            0 => (
                DefenderScanStatus::Clean,
                "Windows Defender tidak menemukan ancaman pada file ini.".to_string(),
            ),
            2 => (
                DefenderScanStatus::ThreatDetected,
                format!("Windows Defender mendeteksi potensi ancaman! {combined}"),
            ),
            _ => (
                DefenderScanStatus::Error,
                format!("Windows Defender selesai dengan kode {code}: {combined}"),
            ),
        };

        Ok(DefenderScanResult {
            path: clean_str,
            status,
            summary,
            scanned_at: Utc::now().to_rfc3339(),
        })
    }

    #[cfg(not(windows))]
    {
        Ok(DefenderScanResult {
            path: clean_str,
            status: DefenderScanStatus::Unavailable,
            summary: "Windows Defender scan hanya tersedia di Windows.".to_string(),
            scanned_at: Utc::now().to_rfc3339(),
        })
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PsSecurityPayload {
    is_admin: bool,
    processes: Vec<PsProcessItem>,
    tcp: Vec<PsTcpItem>,
    persistence: Vec<PsPersistenceItem>,
    signatures: HashMap<String, PsSignatureInfo>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PsProcessItem {
    pid: u32,
    parent_pid: u32,
    name: String,
    path: Option<String>,
    command_line: Option<String>,
    memory_bytes: u64,
    cpu_seconds: f64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PsTcpItem {
    pid: u32,
    remote_address: String,
    remote_port: u16,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PsPersistenceItem {
    id: String,
    source: String,
    name: String,
    command: String,
    target_path: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PsSignatureInfo {
    status: String,
    signer: Option<String>,
}

fn map_sig_status(raw: &str) -> SignatureStatus {
    match raw {
        "Valid" => SignatureStatus::Valid,
        "NotSigned" => SignatureStatus::Unsigned,
        "HashMismatch" | "NotTrusted" | "UnknownError" => SignatureStatus::Invalid,
        _ => SignatureStatus::Unknown,
    }
}

pub fn run_security_audit() -> Result<SecurityAuditReport, IpcError> {
    let timer = Instant::now();

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;

        let ps_script = r#"
$ErrorActionPreference = 'SilentlyContinue'
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
$procs = @(Get-CimInstance Win32_Process | ForEach-Object {
  [PSCustomObject]@{
    pid = [uint32]$_.ProcessId
    parentPid = [uint32]$_.ParentProcessId
    name = [string]$_.Name
    path = $_.ExecutablePath
    commandLine = $_.CommandLine
    memoryBytes = [uint64]($_.WorkingSetSize)
    cpuSeconds = [math]::Round((([double]$_.KernelModeTime + [double]$_.UserModeTime) / 10000000.0), 2)
  }
})
$tcp = @(Get-NetTCPConnection -State Established,SynSent | Where-Object { $_.RemoteAddress -and $_.RemotePort -gt 0 } | ForEach-Object {
  [PSCustomObject]@{
    pid = [uint32]$_.OwningProcess
    remoteAddress = [string]$_.RemoteAddress
    remotePort = [uint16]$_.RemotePort
  }
})
$pers = [System.Collections.Generic.List[object]]::new()
$runKeys = @(
  @{ Hive = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'; Src = 'HKCU Run' },
  @{ Hive = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\RunOnce'; Src = 'HKCU RunOnce' },
  @{ Hive = 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Run'; Src = 'HKLM Run' },
  @{ Hive = 'HKLM:\Software\Microsoft\Windows\CurrentVersion\RunOnce'; Src = 'HKLM RunOnce' }
)
foreach ($rk in $runKeys) {
  if (Test-Path $rk.Hive) {
    $props = Get-ItemProperty -Path $rk.Hive
    foreach ($p in $props.PSObject.Properties) {
      if ($p.Name -notmatch '^PS(Path|ParentPath|ChildName|Drive|Provider)$') {
        $cmd = [string]$p.Value
        $tp = $null
        if ($cmd -match '^"([^"]+)"') { $tp = $Matches[1] }
        elseif ($cmd -match '^([^\s]+\.(exe|vbs|ps1|bat|cmd|hta|js))') { $tp = $Matches[1] }
        $pers.Add([PSCustomObject]@{
          id = ($rk.Src + ':' + $p.Name)
          source = $rk.Src
          name = $p.Name
          command = $cmd
          targetPath = $tp
        })
      }
    }
  }
}
$startupDirs = @([Environment]::GetFolderPath('Startup'), [Environment]::GetFolderPath('CommonStartup'))
foreach ($sd in $startupDirs) {
  if ($sd -and (Test-Path $sd)) {
    Get-ChildItem -Path $sd -File | ForEach-Object {
      $pers.Add([PSCustomObject]@{
        id = ('Startup:' + $_.FullName)
        source = 'Startup Folder'
        name = $_.Name
        command = $_.FullName
        targetPath = $_.FullName
      })
    }
  }
}
Get-ScheduledTask | Where-Object { $_.TaskPath -notlike '\Microsoft\*' -and $_.State -ne 'Disabled' } | Select-Object -First 40 | ForEach-Object {
  $act = $_.Actions | Select-Object -First 1
  if ($act -and $act.Execute) {
    $cmd = ($act.Execute + ' ' + $act.Arguments).Trim()
    $pers.Add([PSCustomObject]@{
      id = ('Task:' + $_.TaskPath + $_.TaskName)
      source = 'Scheduled Task'
      name = $_.TaskName
      command = $cmd
      targetPath = $act.Execute
    })
  }
}
$sysRoot = ($env:SystemRoot).TrimEnd('\').ToLowerInvariant()
$writableWinDirs = @(
  ($sysRoot + '\temp\'),
  ($sysRoot + '\tasks\'),
  ($sysRoot + '\tracing\'),
  ($sysRoot + '\debug\'),
  ($sysRoot + '\system32\tasks\'),
  ($sysRoot + '\syswow64\tasks\'),
  ($sysRoot + '\registration\crmlog\'),
  ($sysRoot + '\system32\spool\drivers\color\')
)
$coreSet = @('svchost.exe','csrss.exe','lsass.exe','smss.exe','wininit.exe','services.exe','explorer.exe','conhost.exe','runtimebroker.exe','taskhostw.exe','dwm.exe')
$pathsToSign = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
foreach ($pr in $procs) {
  if ($pr.path) {
    $pl = $pr.path.Replace('/', '\').ToLowerInvariant()
    $isWritableWin = $false
    foreach ($wd in $writableWinDirs) {
      if ($pl.StartsWith($wd)) { $isWritableWin = $true; break }
    }
    $isImmutableSys = (-not $isWritableWin) -and (
      $pl.StartsWith($sysRoot + '\system32\') -or
      $pl.StartsWith($sysRoot + '\syswow64\') -or
      $pl.StartsWith($sysRoot + '\winsxs\')
    )
    if ($isWritableWin -or (-not $isImmutableSys) -or ($coreSet -contains $pr.name.ToLowerInvariant())) {
      [void]$pathsToSign.Add($pr.path)
    }
  }
}
foreach ($pe in $pers) {
  if ($pe.targetPath -and (Test-Path $pe.targetPath -PathType Leaf)) {
    [void]$pathsToSign.Add($pe.targetPath)
  }
}
$sigs = @{}
foreach ($sp in ($pathsToSign | Select-Object -First 250)) {
  if (Test-Path $sp -PathType Leaf) {
    $sig = Get-AuthenticodeSignature -FilePath $sp
    $signer = $null
    if ($sig.SignerCertificate) { $signer = $sig.SignerCertificate.Subject }
    $sigs[$sp] = @{ status = [string]$sig.Status; signer = $signer }
  }
}
[PSCustomObject]@{
  isAdmin = $isAdmin
  processes = $procs
  tcp = $tcp
  persistence = $pers
  signatures = $sigs
} | ConvertTo-Json -Depth 5 -Compress
"#;

        let output = std::process::Command::new(windows_integration::powershell_exe())
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-ExecutionPolicy",
                "Bypass",
                "-Command",
                ps_script,
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| IpcError::new("SECURITY_AUDIT_FAILED", e.to_string()))?;

        if !output.status.success() {
            let err = String::from_utf8_lossy(&output.stderr).trim().to_string();
            return Err(IpcError::new(
                "SECURITY_AUDIT_FAILED",
                format!("PowerShell audit failed: {err}"),
            ));
        }

        let stdout = String::from_utf8_lossy(&output.stdout);
        let payload: PsSecurityPayload = serde_json::from_str(stdout.trim()).map_err(|e| {
            IpcError::new(
                "SECURITY_PARSE_FAILED",
                format!("Failed to parse security snapshot: {e}"),
            )
        })?;

        let mut tcp_by_pid: HashMap<u32, Vec<NetworkEndpointDto>> = HashMap::new();
        for conn in payload.tcp {
            let is_mining = MINING_PORTS.contains(&conn.remote_port);
            tcp_by_pid
                .entry(conn.pid)
                .or_default()
                .push(NetworkEndpointDto {
                    remote_address: conn.remote_address,
                    remote_port: conn.remote_port,
                    is_mining_port: is_mining,
                });
        }

        let sig_lookup: HashMap<String, (SignatureStatus, Option<String>)> = payload
            .signatures
            .into_iter()
            .map(|(k, v)| (k.to_lowercase(), (map_sig_status(&v.status), v.signer)))
            .collect();

        let mut processes: Vec<ProcessAuditItem> = payload
            .processes
            .into_iter()
            .map(|p| {
                let (sig_status, signer) = p
                    .path
                    .as_deref()
                    .and_then(|path| sig_lookup.get(&path.to_lowercase()))
                    .cloned()
                    .unwrap_or((SignatureStatus::Unknown, None));

                let eps = tcp_by_pid.get(&p.pid).cloned().unwrap_or_default();
                let mut item = evaluate_process(
                    &RawProcessRecord {
                        pid: p.pid,
                        parent_pid: p.parent_pid,
                        name: p.name,
                        path: p.path,
                        command_line: p.command_line,
                        memory_bytes: p.memory_bytes,
                        cpu_seconds: p.cpu_seconds,
                        signature_status: sig_status,
                        signer_name: signer,
                    },
                    &eps,
                );
                if matches!(
                    item.risk_level,
                    SecurityRiskLevel::High | SecurityRiskLevel::Medium
                ) {
                    if let Some(ref p_str) = item.path {
                        if let Ok(canon) = std::fs::canonicalize(p_str) {
                            if let Ok(meta) = std::fs::metadata(&canon) {
                                if meta.len() <= 50 * 1024 * 1024 {
                                    if let Ok(h) = compute_file_hash_canonical(&canon) {
                                        item.sha256 = Some(h.sha256);
                                    }
                                }
                            }
                        }
                    }
                }
                item
            })
            .collect();

        processes.sort_by(|a, b| {
            a.risk_level
                .cmp(&b.risk_level)
                .then_with(|| b.memory_bytes.cmp(&a.memory_bytes))
        });

        let mut persistence: Vec<PersistenceAuditItem> = payload
            .persistence
            .into_iter()
            .map(|pe| {
                let sig_status = pe
                    .target_path
                    .as_deref()
                    .and_then(|path| sig_lookup.get(&path.to_lowercase()))
                    .map(|(s, _)| *s)
                    .unwrap_or(SignatureStatus::Unknown);
                evaluate_persistence(&RawPersistenceRecord {
                    id: pe.id,
                    source: pe.source,
                    name: pe.name,
                    command: pe.command,
                    target_path: pe.target_path,
                    signature_status: sig_status,
                })
            })
            .collect();

        persistence.sort_by_key(|a| a.risk_level);

        let high_risk_count = processes
            .iter()
            .filter(|p| p.risk_level == SecurityRiskLevel::High)
            .count();
        let medium_risk_count = processes
            .iter()
            .filter(|p| p.risk_level == SecurityRiskLevel::Medium)
            .count();
        let review_count = processes
            .iter()
            .filter(|p| p.risk_level == SecurityRiskLevel::Review)
            .count();
        let flagged_processes = high_risk_count + medium_risk_count + review_count;
        let flagged_persistence_count = persistence
            .iter()
            .filter(|p| p.risk_level != SecurityRiskLevel::Safe)
            .count();

        Ok(SecurityAuditReport {
            scanned_at: Utc::now().to_rfc3339(),
            duration_ms: timer.elapsed().as_millis() as u64,
            data_origin: DataOrigin::LiveScan,
            summary: SecurityAuditSummary {
                total_processes: processes.len(),
                flagged_processes,
                high_risk_count,
                medium_risk_count,
                review_count,
                total_persistence_items: persistence.len(),
                flagged_persistence_count,
                elevated_access: payload.is_admin,
            },
            processes,
            persistence,
            disclaimer: "AeroDisk Security Guard adalah auditor proses & autostart berbasis heuristik offline (bukan pengganti antivirus/Windows Defender). Tidak ada proses yang dimatikan atau file yang dihapus otomatis.".to_string(),
        })
    }

    #[cfg(not(windows))]
    {
        let _ = timer;
        Err(IpcError::new(
            "UNSUPPORTED_OS",
            "Security Guard hanya didukung di Windows.",
        ))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use tempfile::NamedTempFile;

    #[test]
    fn flags_cryptominer_by_keyword_and_mining_port() {
        let proc_rec = RawProcessRecord {
            pid: 4242,
            parent_pid: 100,
            name: "xmrig.exe".to_string(),
            path: Some("C:\\Users\\demo\\AppData\\Local\\Temp\\xmrig.exe".to_string()),
            command_line: Some("xmrig.exe -o stratum+tcp://pool.example.com:3333".to_string()),
            memory_bytes: 256 * 1024 * 1024,
            cpu_seconds: 90.0,
            signature_status: SignatureStatus::Unsigned,
            signer_name: None,
        };
        let eps = vec![NetworkEndpointDto {
            remote_address: "45.10.20.30".to_string(),
            remote_port: 3333,
            is_mining_port: true,
        }];
        let res = evaluate_process(&proc_rec, &eps);
        assert_eq!(res.risk_level, SecurityRiskLevel::High);
        assert_eq!(res.category, Some(SecurityFindingCategory::Cryptominer));
        assert!(res.reasons.len() >= 2);
    }

    #[test]
    fn ignores_loopback_mining_port_for_normal_process() {
        let proc_rec = RawProcessRecord {
            pid: 1111,
            parent_pid: 100,
            name: "node.exe".to_string(),
            path: Some("C:\\Program Files\\nodejs\\node.exe".to_string()),
            command_line: Some("node server.js".to_string()),
            memory_bytes: 120 * 1024 * 1024,
            cpu_seconds: 1.5,
            signature_status: SignatureStatus::Valid,
            signer_name: Some("OpenJS Foundation".to_string()),
        };
        let eps = vec![NetworkEndpointDto {
            remote_address: "127.0.0.1".to_string(),
            remote_port: 3333,
            is_mining_port: true,
        }];
        let res = evaluate_process(&proc_rec, &eps);
        assert_eq!(res.risk_level, SecurityRiskLevel::Safe);
    }

    #[test]
    fn flags_masquerading_windows_binary_outside_windows_dir() {
        let fake = RawProcessRecord {
            pid: 999,
            parent_pid: 4,
            name: "svchost.exe".to_string(),
            path: Some("C:\\Users\\alice\\AppData\\Local\\Temp\\svchost.exe".to_string()),
            command_line: None,
            memory_bytes: 30 * 1024 * 1024,
            cpu_seconds: 2.0,
            signature_status: SignatureStatus::Unsigned,
            signer_name: None,
        };
        let res_fake = evaluate_process(&fake, &[]);
        assert_eq!(res_fake.risk_level, SecurityRiskLevel::High);
        assert_eq!(res_fake.category, Some(SecurityFindingCategory::Masquerade));

        let real = RawProcessRecord {
            pid: 888,
            parent_pid: 4,
            name: "svchost.exe".to_string(),
            path: Some("C:\\Windows\\System32\\svchost.exe".to_string()),
            command_line: None,
            memory_bytes: 30 * 1024 * 1024,
            cpu_seconds: 2.0,
            signature_status: SignatureStatus::Valid,
            signer_name: Some("Microsoft Windows".to_string()),
        };
        assert_eq!(evaluate_process(&real, &[]).risk_level, SecurityRiskLevel::Safe);
    }

    #[test]
    fn flags_suspicious_script_and_persistence() {
        let ps = RawProcessRecord {
            pid: 555,
            parent_pid: 10,
            name: "powershell.exe".to_string(),
            path: Some("C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe".to_string()),
            command_line: Some("powershell.exe -w hidden -enc SQBFAFgA".to_string()),
            memory_bytes: 40 * 1024 * 1024,
            cpu_seconds: 0.5,
            signature_status: SignatureStatus::Valid,
            signer_name: Some("Microsoft Windows".to_string()),
        };
        let res = evaluate_process(&ps, &[]);
        assert_eq!(res.risk_level, SecurityRiskLevel::High);
        assert_eq!(res.category, Some(SecurityFindingCategory::SuspiciousScript));

        let pers = evaluate_persistence(&RawPersistenceRecord {
            id: "HKCU Run:Updater".to_string(),
            source: "HKCU Run".to_string(),
            name: "Updater".to_string(),
            command: "wscript.exe C:\\Users\\alice\\AppData\\Local\\Temp\\updater.vbs".to_string(),
            target_path: Some("C:\\Users\\alice\\AppData\\Local\\Temp\\updater.vbs".to_string()),
            signature_status: SignatureStatus::Unsigned,
        });
        assert_eq!(pers.risk_level, SecurityRiskLevel::Medium);
    }

    #[test]
    fn computes_exact_sha256_for_file_when_allowlisted() {
        let mut tmp = NamedTempFile::new().unwrap();
        tmp.write_all(b"aerodisk-security-test").unwrap();
        let path_buf = tmp.path().to_path_buf();

        // Empty allowlist must be rejected (fail-closed)
        assert!(compute_file_hash(tmp.path().to_str().unwrap(), &[], &[]).is_err());

        let res = compute_file_hash(
            tmp.path().to_str().unwrap(),
            &[],
            std::slice::from_ref(&path_buf),
        )
        .unwrap();
        assert_eq!(res.size_bytes, 22);
        assert_eq!(res.sha256.len(), 64);
    }

    #[test]
    fn flags_unsigned_binary_in_system_root_temp_including_non_c_drive() {
        let prog_files = vec!["d:\\program files".to_string()];

        // Unsigned binary in %SystemRoot%\Temp on D: drive must be flagged Medium
        let evil_temp = RawProcessRecord {
            pid: 777,
            parent_pid: 100,
            name: "updater_helper.exe".to_string(),
            path: Some("D:\\Windows\\Temp\\updater_helper.exe".to_string()),
            command_line: None,
            memory_bytes: 20 * 1024 * 1024,
            cpu_seconds: 1.0,
            signature_status: SignatureStatus::Unsigned,
            signer_name: None,
        };
        let res = evaluate_process_with_roots(&evil_temp, &[], "D:\\Windows", &prog_files);
        assert_eq!(res.risk_level, SecurityRiskLevel::Medium);
        assert_eq!(res.category, Some(SecurityFindingCategory::UnsignedBackground));

        // Core Windows binary masquerading inside %SystemRoot%\Temp must be flagged High
        let fake_svchost = RawProcessRecord {
            pid: 778,
            parent_pid: 100,
            name: "svchost.exe".to_string(),
            path: Some("D:\\Windows\\Temp\\svchost.exe".to_string()),
            command_line: None,
            memory_bytes: 20 * 1024 * 1024,
            cpu_seconds: 1.0,
            signature_status: SignatureStatus::Unsigned,
            signer_name: None,
        };
        let res_masq = evaluate_process_with_roots(&fake_svchost, &[], "D:\\Windows", &prog_files);
        assert_eq!(res_masq.risk_level, SecurityRiskLevel::High);
        assert_eq!(res_masq.category, Some(SecurityFindingCategory::Masquerade));

        // Writable Windows dirs are never considered immutable system dirs
        assert!(is_writable_windows_subdir("c:\\windows\\temp\\a.exe", "c:\\windows"));
        assert!(!is_immutable_windows_system_dir("c:\\windows\\temp\\a.exe", "c:\\windows"));
        assert!(!is_immutable_windows_system_dir("d:\\windows\\tasks\\b.exe", "d:\\windows"));
        assert!(is_immutable_windows_system_dir("d:\\windows\\system32\\notepad.exe", "d:\\windows"));
    }
}
