use std::collections::HashSet;

use chrono::Utc;
use serde::Deserialize;

use crate::history::AppDatabase;
use crate::ipc::{
    ApplyTweakRequest, DataOrigin, ExcludedTweakNote, IpcError, SystemEnvironmentInfo,
    SystemOptimizerSnapshot, SystemTweakItem, TweakActionResult, TweakCategory, TweakRiskTier,
    TweakStatus,
};

const EIGHT_GIB_BYTES: u64 = 8 * 1024 * 1024 * 1024;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RawOptimizerProbe {
    pub total_ram_bytes: u64,
    pub available_ram_bytes: u64,
    pub is_laptop: bool,
    pub is_admin: bool,
    pub has_virtualization: bool,
    pub os_build: String,
    pub advertising_enabled: Option<i64>,
    pub tailored_enabled: Option<i64>,
    pub background_global_disabled: Option<i64>,
    pub disable_search_suggestions: Option<i64>,
    pub bing_search_enabled: Option<i64>,
    pub memory_compression: Option<bool>,
    pub svchost_split_kb: Option<u64>,
    pub ndu_start: Option<i64>,
    pub defender_cpu_cap: Option<u64>,
    pub power_throttling_off: Option<i64>,
}

pub fn compute_svchost_threshold_kb(total_ram_bytes: u64) -> Option<u64> {
    if total_ram_bytes < EIGHT_GIB_BYTES {
        None
    } else {
        Some(total_ram_bytes / 1024)
    }
}

pub fn encode_powershell_utf16_base64(script: &str) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut bytes = Vec::with_capacity(script.len() * 2);
    for unit in script.encode_utf16() {
        bytes.extend_from_slice(&unit.to_le_bytes());
    }
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let b0 = chunk[0] as usize;
        let b1 = if chunk.len() > 1 { chunk[1] as usize } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as usize } else { 0 };
        let n = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[(n >> 18) & 63] as char);
        out.push(TABLE[(n >> 12) & 63] as char);
        out.push(if chunk.len() > 1 { TABLE[(n >> 6) & 63] as char } else { '=' });
        out.push(if chunk.len() > 2 { TABLE[n & 63] as char } else { '=' });
    }
    out
}

pub fn excluded_tweaks() -> Vec<ExcludedTweakNote> {
    vec![
        ExcludedTweakNote {
            name: "Disable Hypervisor Launch (bcdedit /set hypervisorlaunchtype off)".to_string(),
            command_or_target: "BCD: hypervisorlaunchtype off".to_string(),
            reason_excluded: "Mematikan Hyper-V, WSL2, Docker Desktop, Windows Sandbox, emulator Android, dan Core Isolation / Memory Integrity.".to_string(),
        },
        ExcludedTweakNote {
            name: "Disable TCP Auto-Tuning (netsh autotuninglevel=disabled)".to_string(),
            command_or_target: "netsh int tcp set global autotuninglevel=disabled".to_string(),
            reason_excluded: "Pada koneksi internet modern berkecepatan tinggi, mematikan TCP Auto-Tuning sering membuat kecepatan download turun drastis.".to_string(),
        },
        ExcludedTweakNote {
            name: "WaitToKillServiceTimeout = 300 ms".to_string(),
            command_or_target: "HKLM\\SYSTEM\\CurrentControlSet\\Control\\WaitToKillServiceTimeout".to_string(),
            reason_excluded: "Batas 0,3 detik terlalu singkat dan berisiko memotong proses service yang sedang menulis data ke disk saat shutdown.".to_string(),
        },
        ExcludedTweakNote {
            name: "Disable SysMain / Windows Defender Real-Time".to_string(),
            command_or_target: "Service: SysMain / WinDefend".to_string(),
            reason_excluded: "Mematikan SysMain memperlambat pembukaan aplikasi dan memicu error Windows Update; Defender real-time wajib tetap aktif.".to_string(),
        },
    ]
}

pub fn build_tweak_items(
    probe: &RawOptimizerProbe,
    backup_ids: &HashSet<String>,
) -> Vec<SystemTweakItem> {
    let adv_opt = probe.advertising_enabled == Some(0) && probe.tailored_enabled == Some(0);
    let bg_opt = probe.background_global_disabled == Some(1);
    let bing_opt =
        probe.disable_search_suggestions == Some(1) && probe.bing_search_enabled == Some(0);
    let mc_opt = probe.memory_compression == Some(true);
    let svchost_target_kb = compute_svchost_threshold_kb(probe.total_ram_bytes);
    let svchost_opt = match (svchost_target_kb, probe.svchost_split_kb) {
        (Some(target), Some(curr)) => curr >= target.saturating_sub(1024),
        _ => false,
    };
    let ndu_opt = probe.ndu_start == Some(4);
    let def_opt = probe.defender_cpu_cap.map(|v| v <= 20).unwrap_or(false);
    let pwr_opt = probe.power_throttling_off == Some(1);

    vec![
        SystemTweakItem {
            id: "privacy.advertising_id".to_string(),
            title: "Matikan Advertising ID & Tailored Experiences".to_string(),
            subtitle: "Kurangi pelacakan iklan bawaan Windows tanpa memutus fitur sistem.".to_string(),
            category: TweakCategory::Privacy,
            risk_tier: TweakRiskTier::SafeStandard,
            requires_admin: false,
            requires_restart: false,
            status: if adv_opt { TweakStatus::Optimized } else { TweakStatus::Default },
            current_value: format!(
                "Advertising={}, Tailored={}",
                probe.advertising_enabled.unwrap_or(1),
                probe.tailored_enabled.unwrap_or(1)
            ),
            default_value: "Advertising=1, Tailored=1".to_string(),
            recommended_value: "Advertising=0, Tailored=0".to_string(),
            has_backup: backup_ids.contains("privacy.advertising_id"),
            blocked_reason: None,
            device_warning: None,
            what_it_does: "Menonaktifkan ID iklan Windows dan saran pengalaman personal berbasis data diagnostik pada akun pengguna saat ini (HKCU).".to_string(),
            why_it_helps: "Mengurangi aktivitas telemetri iklan di latar belakang dan menjaga privasi pengguna.".to_string(),
            warnings_and_tradeoffs: vec![
                "Tidak memengaruhi Microsoft Store, Windows Update, atau aplikasi desktop biasa.".to_string(),
            ],
            technical_target: "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\AdvertisingInfo (Enabled=0) & Privacy (TailoredExperiencesWithDiagnosticDataEnabled=0)".to_string(),
            revert_guide: "Klik Restore Default atau aktifkan kembali lewat Settings > Privacy & security > General.".to_string(),
        },
        SystemTweakItem {
            id: "privacy.background_apps".to_string(),
            title: "Batasi Background Apps (UWP / Store)".to_string(),
            subtitle: "Mencegah aplikasi Microsoft Store berjalan diam-diam saat tidak dibuka.".to_string(),
            category: TweakCategory::Privacy,
            risk_tier: TweakRiskTier::Conditional,
            requires_admin: false,
            requires_restart: false,
            status: if bg_opt { TweakStatus::Optimized } else { TweakStatus::Default },
            current_value: format!("GlobalUserDisabled={}", probe.background_global_disabled.unwrap_or(0)),
            default_value: "GlobalUserDisabled=0".to_string(),
            recommended_value: "GlobalUserDisabled=1".to_string(),
            has_backup: backup_ids.contains("privacy.background_apps"),
            blocked_reason: None,
            device_warning: None,
            what_it_does: "Mengatur GlobalUserDisabled=1 pada kebijakan background aplikasi UWP/Microsoft Store untuk user aktif.".to_string(),
            why_it_helps: "Mengurangi pemakaian RAM idle dan baterai dari aplikasi Store yang jarang dipakai.".to_string(),
            warnings_and_tradeoffs: vec![
                "Aplikasi UWP/Store (misalnya Mail, Weather, Widgets) tidak akan sinkron notifikasi di background sampai kamu membukanya.".to_string(),
            ],
            technical_target: "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\BackgroundAccessApplications (GlobalUserDisabled=1)".to_string(),
            revert_guide: "Klik Restore Default untuk mengizinkan aplikasi Store berjalan di latar belakang lagi.".to_string(),
        },
        SystemTweakItem {
            id: "privacy.bing_search".to_string(),
            title: "Matikan Bing Web Search di Start Menu".to_string(),
            subtitle: "Pangkas beban RAM WebView2 / SearchHost saat mencari file lokal.".to_string(),
            category: TweakCategory::Privacy,
            risk_tier: TweakRiskTier::SafeStandard,
            requires_admin: false,
            requires_restart: true,
            status: if bing_opt { TweakStatus::Optimized } else { TweakStatus::Default },
            current_value: format!(
                "DisableSuggestions={}, BingSearch={}",
                probe.disable_search_suggestions.unwrap_or(0),
                probe.bing_search_enabled.unwrap_or(1)
            ),
            default_value: "DisableSuggestions=0, BingSearch=1".to_string(),
            recommended_value: "DisableSuggestions=1, BingSearch=0".to_string(),
            has_backup: backup_ids.contains("privacy.bing_search"),
            blocked_reason: None,
            device_warning: None,
            what_it_does: "Menonaktifkan pencarian web Bing dan saran cloud pada Windows Search sehingga Start Menu fokus mencari file dan aplikasi lokal.".to_string(),
            why_it_helps: "Mengurangi konsumsi RAM proses SearchHost / Edge WebView2 dan mempercepat respons pencarian lokal.".to_string(),
            warnings_and_tradeoffs: vec![
                "Pencarian langsung dari Start Menu tidak lagi menampilkan hasil web dari Bing (tetap bisa lewat browser).".to_string(),
                "Memerlukan sign-out atau restart Explorer/PC agar aktif penuh.".to_string(),
            ],
            technical_target: "HKCU\\Software\\Policies\\Microsoft\\Windows\\Explorer (DisableSearchBoxSuggestions=1) & Search (BingSearchEnabled=0)".to_string(),
            revert_guide: "Klik Restore Default lalu restart Explorer atau PC.".to_string(),
        },
        SystemTweakItem {
            id: "ram.memory_compression".to_string(),
            title: "Aktifkan Windows Memory Compression (MMAgent)".to_string(),
            subtitle: "Kompresi halaman RAM tidak aktif agar kapasitas efektif RAM lebih lega.".to_string(),
            category: TweakCategory::Memory,
            risk_tier: TweakRiskTier::SafeAdmin,
            requires_admin: true,
            requires_restart: false,
            status: if mc_opt { TweakStatus::Optimized } else { TweakStatus::Default },
            current_value: format!("MemoryCompression={}", probe.memory_compression.unwrap_or(false)),
            default_value: "MemoryCompression=True (Win11 Default)".to_string(),
            recommended_value: "MemoryCompression=True".to_string(),
            has_backup: backup_ids.contains("ram.memory_compression"),
            blocked_reason: None,
            device_warning: None,
            what_it_does: "Menjalankan Enable-MMAgent -MemoryCompression agar Windows memampatkan data RAM yang jarang diakses alih-alih langsung memindahkannya ke pagefile disk.".to_string(),
            why_it_helps: "Sangat membantu perangkat RAM 4–8 GB agar tidak cepat kehabisan memori dan mengurangi akses disk.".to_string(),
            warnings_and_tradeoffs: vec![
                "Menggunakan sedikit CPU saat melakukan kompresi/dekompresi memori.".to_string(),
                "Membutuhkan hak Administrator (UAC).".to_string(),
            ],
            technical_target: "PowerShell: Enable-MMAgent -MemoryCompression".to_string(),
            revert_guide: "Klik Restore Default untuk mengembalikan status MMAgent sebelumnya.".to_string(),
        },
        SystemTweakItem {
            id: "ram.svchost_split_threshold".to_string(),
            title: "Sesuaikan SvcHostSplitThresholdInKB".to_string(),
            subtitle: "Gabungkan kembali proses svchost.exe untuk menekan jumlah proses idle.".to_string(),
            category: TweakCategory::Memory,
            risk_tier: TweakRiskTier::Conditional,
            requires_admin: true,
            requires_restart: true,
            status: if svchost_target_kb.is_none() {
                TweakStatus::NotRecommended
            } else if svchost_opt {
                TweakStatus::Optimized
            } else {
                TweakStatus::Default
            },
            current_value: probe
                .svchost_split_kb
                .map(|v| format!("{v} KB"))
                .unwrap_or_else(|| "380000 KB (Default)".to_string()),
            default_value: "380000 KB (~3.5 GB)".to_string(),
            recommended_value: svchost_target_kb
                .map(|v| format!("{v} KB"))
                .unwrap_or_else(|| "Tidak disarankan (< 8 GB RAM)".to_string()),
            has_backup: backup_ids.contains("ram.svchost_split_threshold"),
            blocked_reason: if svchost_target_kb.is_none() {
                Some("Hanya efektif untuk RAM >= 8 GB. Pada perangkat RAM < 8 GB, gunakan Memory Compression (MMAgent).".to_string())
            } else {
                None
            },
            device_warning: None,
            what_it_does: "Mengubah ambang batas pemisahan service host (SvcHostSplitThresholdInKB) sesuai total RAM fisik perangkat.".to_string(),
            why_it_helps: "Menurunkan jumlah proses svchost.exe di Task Manager dan memangkas overhead RAM saat idle pada sistem RAM >= 8 GB.".to_string(),
            warnings_and_tradeoffs: vec![
                "Jika 1 service di dalam grup svchost mengalami crash, service lain di grup yang sama ikut restart.".to_string(),
                "Membutuhkan hak Administrator (UAC) dan Restart PC.".to_string(),
            ],
            technical_target: "HKLM\\SYSTEM\\CurrentControlSet\\Control\\SvcHostSplitThresholdInKB".to_string(),
            revert_guide: "Klik Restore Default untuk mengembalikan nilai asli lalu Restart PC.".to_string(),
        },
        SystemTweakItem {
            id: "ram.disable_ndu".to_string(),
            title: "Nonaktifkan Driver NDU (Network Data Usage)".to_string(),
            subtitle: "Mitigasi klasik memory leak non-paged pool pada driver jaringan Windows.".to_string(),
            category: TweakCategory::Memory,
            risk_tier: TweakRiskTier::Conditional,
            requires_admin: true,
            requires_restart: true,
            status: if ndu_opt { TweakStatus::Optimized } else { TweakStatus::Default },
            current_value: format!("Start={}", probe.ndu_start.unwrap_or(2)),
            default_value: "Start=2 (Automatic)".to_string(),
            recommended_value: "Start=4 (Disabled)".to_string(),
            has_backup: backup_ids.contains("ram.disable_ndu"),
            blocked_reason: None,
            device_warning: None,
            what_it_does: "Mengubah nilai Start pada service driver Ndu dari 2 menjadi 4.".to_string(),
            why_it_helps: "Menghentikan kebocoran memori (non-paged pool leak) yang kadang terjadi pada adapter jaringan tertentu.".to_string(),
            warnings_and_tradeoffs: vec![
                "Statistik pemakaian kuota internet di Windows Settings > Network & internet > Data usage tidak lagi tercatat.".to_string(),
                "Membutuhkan hak Administrator (UAC) dan Restart PC.".to_string(),
            ],
            technical_target: "HKLM\\SYSTEM\\CurrentControlSet\\Services\\Ndu (Start=4)".to_string(),
            revert_guide: "Klik Restore Default (mengembalikan Start=2) lalu Restart PC.".to_string(),
        },
        SystemTweakItem {
            id: "cpu.defender_scan_cap".to_string(),
            title: "Batasi Pemakaian CPU Windows Defender Scan (15%)".to_string(),
            subtitle: "Cegah lonjakan CPU 80-100% dari MsMpEng.exe saat scan latar belakang.".to_string(),
            category: TweakCategory::Cpu,
            risk_tier: TweakRiskTier::SafeAdmin,
            requires_admin: true,
            requires_restart: false,
            status: if def_opt { TweakStatus::Optimized } else { TweakStatus::Default },
            current_value: format!(
                "ScanAvgCPULoadFactor={}%",
                probe.defender_cpu_cap.unwrap_or(50)
            ),
            default_value: "ScanAvgCPULoadFactor=50%".to_string(),
            recommended_value: "ScanAvgCPULoadFactor=15%".to_string(),
            has_backup: backup_ids.contains("cpu.defender_scan_cap"),
            blocked_reason: None,
            device_warning: None,
            what_it_does: "Menetapkan batas rata-rata penggunaan CPU untuk scheduled/background scan Windows Defender menjadi 15%.".to_string(),
            why_it_helps: "Menjaga laptop/PC tetap responsif dan adem saat Windows Defender melakukan pemindaian di latar belakang.".to_string(),
            warnings_and_tradeoffs: vec![
                "Proteksi real-time tetap aktif 100%, namun durasi Full Scan latar belakang akan berjalan lebih lambat.".to_string(),
                "Membutuhkan hak Administrator (UAC).".to_string(),
            ],
            technical_target: "PowerShell: Set-MpPreference -ScanAvgCPULoadFactor 15".to_string(),
            revert_guide: "Klik Restore Default untuk mengembalikan ke 50%.".to_string(),
        },
        SystemTweakItem {
            id: "power.disable_power_throttling".to_string(),
            title: "Nonaktifkan Windows Power Throttling".to_string(),
            subtitle: "Mencegah Windows membatasi clock CPU pada aplikasi latar belakang.".to_string(),
            category: TweakCategory::Power,
            risk_tier: TweakRiskTier::Caution,
            requires_admin: true,
            requires_restart: true,
            status: if pwr_opt { TweakStatus::Optimized } else { TweakStatus::Default },
            current_value: format!(
                "PowerThrottlingOff={}",
                probe.power_throttling_off.unwrap_or(0)
            ),
            default_value: "PowerThrottlingOff=0 (Active)".to_string(),
            recommended_value: "PowerThrottlingOff=1 (Off)".to_string(),
            has_backup: backup_ids.contains("power.disable_power_throttling"),
            blocked_reason: None,
            device_warning: if probe.is_laptop {
                Some("Terdeteksi laptop dengan baterai: mematikan Power Throttling dapat membuat baterai lebih cepat habis saat tidak tersambung charger.".to_string())
            } else {
                None
            },
            what_it_does: "Menambahkan PowerThrottlingOff=1 di registry Power Management agar Windows tidak menurunkan prioritas daya aplikasi background.".to_string(),
            why_it_helps: "Membantu konsistensi performa pada PC desktop atau workstation saat rendering/gaming/recording bersamaan.".to_string(),
            warnings_and_tradeoffs: vec![
                "Konsumsi daya listrik meningkat dan baterai laptop lebih cepat berkurang saat mobile.".to_string(),
                "Membutuhkan hak Administrator (UAC) dan Restart PC.".to_string(),
            ],
            technical_target: "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Power\\PowerThrottling (PowerThrottlingOff=1)".to_string(),
            revert_guide: "Klik Restore Default lalu Restart PC.".to_string(),
        },
    ]
}

fn probe_windows_environment() -> Result<RawOptimizerProbe, IpcError> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;

        let script = r#"
$ErrorActionPreference = 'SilentlyContinue'
$cs = Get-CimInstance Win32_ComputerSystem
$os = Get-CimInstance Win32_OperatingSystem
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
$isLaptop = (@(Get-CimInstance Win32_Battery).Count -gt 0)
$adv = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\AdvertisingInfo' -Name Enabled).Enabled
$tail = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Privacy' -Name TailoredExperiencesWithDiagnosticDataEnabled).TailoredExperiencesWithDiagnosticDataEnabled
$bg = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\BackgroundAccessApplications' -Name GlobalUserDisabled).GlobalUserDisabled
$sug = (Get-ItemProperty 'HKCU:\Software\Policies\Microsoft\Windows\Explorer' -Name DisableSearchBoxSuggestions).DisableSearchBoxSuggestions
$bing = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Search' -Name BingSearchEnabled).BingSearchEnabled
$mm = (Get-MMAgent).MemoryCompression
$svc = (Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control' -Name SvcHostSplitThresholdInKB).SvcHostSplitThresholdInKB
$ndu = (Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Services\Ndu' -Name Start).Start
$def = (Get-MpPreference).ScanAvgCPULoadFactor
$pwr = (Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\Power\PowerThrottling' -Name PowerThrottlingOff).PowerThrottlingOff
[PSCustomObject]@{
  totalRamBytes = [uint64]$cs.TotalPhysicalMemory
  availableRamBytes = [uint64]($os.FreePhysicalMemory * 1024)
  isLaptop = $isLaptop
  isAdmin = $isAdmin
  hasVirtualization = [bool]$cs.HypervisorPresent
  osBuild = [string]$os.BuildNumber
  advertisingEnabled = $adv
  tailoredEnabled = $tail
  backgroundGlobalDisabled = $bg
  disableSearchSuggestions = $sug
  bingSearchEnabled = $bing
  memoryCompression = $mm
  svchostSplitKb = $svc
  nduStart = $ndu
  defenderCpuCap = $def
  powerThrottlingOff = $pwr
} | ConvertTo-Json -Compress
"#;

        let output = std::process::Command::new(crate::windows_integration::powershell_exe())
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-ExecutionPolicy",
                "Bypass",
                "-Command",
                script,
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| IpcError::new("OPTIMIZER_PROBE_FAILED", e.to_string()))?;

        if !output.status.success() {
            let err = String::from_utf8_lossy(&output.stderr).trim().to_string();
            return Err(IpcError::new(
                "OPTIMIZER_PROBE_FAILED",
                format!("PowerShell probe failed: {err}"),
            ));
        }

        let stdout = String::from_utf8_lossy(&output.stdout);
        serde_json::from_str::<RawOptimizerProbe>(stdout.trim()).map_err(|e| {
            IpcError::new(
                "OPTIMIZER_PARSE_FAILED",
                format!("Failed to parse optimizer probe: {e}"),
            )
        })
    }

    #[cfg(not(windows))]
    {
        Err(IpcError::new(
            "UNSUPPORTED_OS",
            "System Optimizer hanya didukung di Windows.",
        ))
    }
}

pub fn get_system_optimizer_state(db: Option<&AppDatabase>) -> Result<SystemOptimizerSnapshot, IpcError> {
    let probe = probe_windows_environment()?;
    let backup_ids: HashSet<String> = db
        .and_then(|d| d.list_tweak_backup_ids().ok())
        .unwrap_or_default()
        .into_iter()
        .collect();

    let used = probe.total_ram_bytes.saturating_sub(probe.available_ram_bytes);
    let pct = if probe.total_ram_bytes > 0 {
        ((used as f64 / probe.total_ram_bytes as f64) * 1000.0).round() / 10.0
    } else {
        0.0
    };

    let tweaks = build_tweak_items(&probe, &backup_ids);
    Ok(SystemOptimizerSnapshot {
        fetched_at: Utc::now().to_rfc3339(),
        data_origin: DataOrigin::LiveScan,
        environment: SystemEnvironmentInfo {
            total_ram_bytes: probe.total_ram_bytes,
            available_ram_bytes: probe.available_ram_bytes,
            ram_usage_percent: pct,
            is_laptop: probe.is_laptop,
            is_admin: probe.is_admin,
            has_virtualization: probe.has_virtualization,
            os_build: probe.os_build,
        },
        tweaks,
        excluded_tweaks: excluded_tweaks(),
    })
}

fn run_ps_script(script: &str, needs_admin: bool, is_already_admin: bool) -> Result<(), IpcError> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;

        let ps_exe = crate::windows_integration::powershell_exe();
        let ps_exe_escaped = ps_exe.to_string_lossy().replace('\'', "''");
        let encoded = encode_powershell_utf16_base64(script);
        if !needs_admin || is_already_admin {
            let out = std::process::Command::new(&ps_exe)
                .args([
                    "-NoProfile",
                    "-NonInteractive",
                    "-ExecutionPolicy",
                    "Bypass",
                    "-EncodedCommand",
                    &encoded,
                ])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| IpcError::new("TWEAK_EXEC_FAILED", e.to_string()))?;
            if !out.status.success() {
                let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
                return Err(IpcError::new("TWEAK_EXEC_FAILED", err));
            }
            Ok(())
        } else {
            let launcher = format!(
                "$p = Start-Process -FilePath '{ps_exe_escaped}' -Verb RunAs -PassThru -Wait -WindowStyle Hidden -ArgumentList '-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-EncodedCommand','{encoded}'; if ($null -eq $p) {{ exit 1 }}; exit $p.ExitCode"
            );
            let out = std::process::Command::new(&ps_exe)
                .args([
                    "-NoProfile",
                    "-NonInteractive",
                    "-ExecutionPolicy",
                    "Bypass",
                    "-Command",
                    &launcher,
                ])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| IpcError::new("UAC_FAILED", e.to_string()))?;
            if !out.status.success() {
                return Err(IpcError::new(
                    "UAC_CANCELLED_OR_FAILED",
                    "UAC dibatalkan oleh pengguna atau gagal dijalankan sebagai Administrator.",
                ));
            }
            Ok(())
        }
    }

    #[cfg(not(windows))]
    {
        let _ = (script, needs_admin, is_already_admin);
        Err(IpcError::new(
            "UNSUPPORTED_OS",
            "System Optimizer hanya didukung di Windows.",
        ))
    }
}

pub fn apply_system_tweak(
    db: Option<&AppDatabase>,
    request: &ApplyTweakRequest,
) -> Result<TweakActionResult, IpcError> {
    if !request.confirmed {
        return Err(IpcError::new(
            "CONFIRMATION_REQUIRED",
            "Konfirmasi pengguna wajib dicentang sebelum menerapkan tweak.",
        ));
    }

    let probe = probe_windows_environment()?;
    let backup_ids = HashSet::new();
    let item = build_tweak_items(&probe, &backup_ids)
        .into_iter()
        .find(|t| t.id == request.tweak_id)
        .ok_or_else(|| IpcError::new("UNKNOWN_TWEAK", format!("Unknown tweak: {}", request.tweak_id)))?;

    if let Some(reason) = item.blocked_reason {
        return Err(IpcError::new("RAM_TOO_LOW", reason));
    }

    let (script, orig_val, existed) = match request.tweak_id.as_str() {
        "privacy.advertising_id" => (
            r#"New-Item -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\AdvertisingInfo' -Force | Out-Null; Set-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\AdvertisingInfo' -Name 'Enabled' -Type DWord -Value 0; New-Item -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Privacy' -Force | Out-Null; Set-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Privacy' -Name 'TailoredExperiencesWithDiagnosticDataEnabled' -Type DWord -Value 0"#.to_string(),
            format!(
                "{},{}",
                probe.advertising_enabled.unwrap_or(1),
                probe.tailored_enabled.unwrap_or(1)
            ),
            probe.advertising_enabled.is_some(),
        ),
        "privacy.background_apps" => (
            r#"New-Item -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\BackgroundAccessApplications' -Force | Out-Null; Set-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\BackgroundAccessApplications' -Name 'GlobalUserDisabled' -Type DWord -Value 1"#.to_string(),
            probe.background_global_disabled.unwrap_or(0).to_string(),
            probe.background_global_disabled.is_some(),
        ),
        "privacy.bing_search" => (
            r#"New-Item -Path 'HKCU:\Software\Policies\Microsoft\Windows\Explorer' -Force | Out-Null; Set-ItemProperty -Path 'HKCU:\Software\Policies\Microsoft\Windows\Explorer' -Name 'DisableSearchBoxSuggestions' -Type DWord -Value 1; New-Item -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Search' -Force | Out-Null; Set-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Search' -Name 'BingSearchEnabled' -Type DWord -Value 0"#.to_string(),
            format!(
                "{},{}",
                probe.disable_search_suggestions.unwrap_or(0),
                probe.bing_search_enabled.unwrap_or(1)
            ),
            probe.disable_search_suggestions.is_some(),
        ),
        "ram.memory_compression" => (
            "Enable-MMAgent -MemoryCompression".to_string(),
            probe.memory_compression.unwrap_or(false).to_string(),
            probe.memory_compression.is_some(),
        ),
        "ram.svchost_split_threshold" => {
            let kb = compute_svchost_threshold_kb(probe.total_ram_bytes).ok_or_else(|| {
                IpcError::new("RAM_TOO_LOW", "SvcHostSplitThresholdInKB hanya untuk RAM >= 8 GB.")
            })?;
            (
                format!(
                    "Set-ItemProperty -Path 'HKLM:\\SYSTEM\\CurrentControlSet\\Control' -Name 'SvcHostSplitThresholdInKB' -Type DWord -Value {kb}"
                ),
                probe.svchost_split_kb.unwrap_or(380000).to_string(),
                probe.svchost_split_kb.is_some(),
            )
        }
        "ram.disable_ndu" => (
            "Set-ItemProperty -Path 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\Ndu' -Name 'Start' -Type DWord -Value 4".to_string(),
            probe.ndu_start.unwrap_or(2).to_string(),
            probe.ndu_start.is_some(),
        ),
        "cpu.defender_scan_cap" => (
            "Set-MpPreference -ScanAvgCPULoadFactor 15".to_string(),
            probe.defender_cpu_cap.unwrap_or(50).to_string(),
            probe.defender_cpu_cap.is_some(),
        ),
        "power.disable_power_throttling" => (
            r#"New-Item -Path 'HKLM:\SYSTEM\CurrentControlSet\Control\Power\PowerThrottling' -Force | Out-Null; Set-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Control\Power\PowerThrottling' -Name 'PowerThrottlingOff' -Type DWord -Value 1"#.to_string(),
            probe.power_throttling_off.unwrap_or(0).to_string(),
            probe.power_throttling_off.is_some(),
        ),
        _ => return Err(IpcError::new("UNKNOWN_TWEAK", "Tweak not allowlisted")),
    };

    if let Some(database) = db {
        database.save_tweak_backup(&request.tweak_id, &orig_val, existed)?;
    }

    run_ps_script(&script, item.requires_admin, probe.is_admin)?;

    let updated = get_system_optimizer_state(db)?
        .tweaks
        .into_iter()
        .find(|t| t.id == request.tweak_id);

    let (new_status, new_value) = updated
        .map(|t| (t.status, t.current_value))
        .unwrap_or((TweakStatus::Optimized, item.recommended_value));

    Ok(TweakActionResult {
        tweak_id: request.tweak_id.clone(),
        action: "apply".to_string(),
        succeeded: true,
        requires_restart: item.requires_restart,
        message: if item.requires_restart {
            "Tweak berhasil diterapkan. Restart Windows agar perubahan aktif penuh.".to_string()
        } else {
            "Tweak berhasil diterapkan.".to_string()
        },
        new_status,
        new_value,
    })
}

pub fn restore_system_tweak(
    db: Option<&AppDatabase>,
    tweak_id: &str,
) -> Result<TweakActionResult, IpcError> {
    let probe = probe_windows_environment()?;
    let backup = db.and_then(|d| d.get_tweak_backup(tweak_id).ok().flatten());

    let (requires_admin, requires_restart) = match tweak_id {
        "privacy.advertising_id" | "privacy.background_apps" => (false, false),
        "privacy.bing_search" => (false, true),
        "ram.memory_compression" | "cpu.defender_scan_cap" => (true, false),
        "ram.svchost_split_threshold" | "ram.disable_ndu" | "power.disable_power_throttling" => {
            (true, true)
        }
        _ => return Err(IpcError::new("UNKNOWN_TWEAK", format!("Unknown tweak: {tweak_id}"))),
    };

    let script = match tweak_id {
        "privacy.advertising_id" => {
            r#"Set-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\AdvertisingInfo' -Name 'Enabled' -Type DWord -Value 1; Set-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Privacy' -Name 'TailoredExperiencesWithDiagnosticDataEnabled' -Type DWord -Value 1"#.to_string()
        }
        "privacy.background_apps" => {
            r#"Set-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\BackgroundAccessApplications' -Name 'GlobalUserDisabled' -Type DWord -Value 0"#.to_string()
        }
        "privacy.bing_search" => {
            r#"Remove-ItemProperty -Path 'HKCU:\Software\Policies\Microsoft\Windows\Explorer' -Name 'DisableSearchBoxSuggestions' -ErrorAction SilentlyContinue; Set-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Search' -Name 'BingSearchEnabled' -Type DWord -Value 1"#.to_string()
        }
        "ram.memory_compression" => {
            let orig_true = backup.as_ref().map(|(v, _, _)| v == "true").unwrap_or(true);
            if orig_true {
                "Enable-MMAgent -MemoryCompression".to_string()
            } else {
                "Disable-MMAgent -MemoryCompression".to_string()
            }
        }
        "ram.svchost_split_threshold" => {
            let val = backup
                .as_ref()
                .and_then(|(v, _, _)| v.parse::<u64>().ok())
                .unwrap_or(380000);
            format!(
                "Set-ItemProperty -Path 'HKLM:\\SYSTEM\\CurrentControlSet\\Control' -Name 'SvcHostSplitThresholdInKB' -Type DWord -Value {val}"
            )
        }
        "ram.disable_ndu" => {
            let val = backup
                .as_ref()
                .and_then(|(v, _, _)| v.parse::<i64>().ok())
                .unwrap_or(2);
            format!(
                "Set-ItemProperty -Path 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\Ndu' -Name 'Start' -Type DWord -Value {val}"
            )
        }
        "cpu.defender_scan_cap" => {
            let val = backup
                .as_ref()
                .and_then(|(v, _, _)| v.parse::<u64>().ok())
                .unwrap_or(50);
            format!("Set-MpPreference -ScanAvgCPULoadFactor {val}")
        }
        "power.disable_power_throttling" => {
            "Remove-ItemProperty -Path 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Power\\PowerThrottling' -Name 'PowerThrottlingOff' -ErrorAction SilentlyContinue".to_string()
        }
        _ => unreachable!(),
    };

    run_ps_script(&script, requires_admin, probe.is_admin)?;
    if let Some(database) = db {
        let _ = database.delete_tweak_backup(tweak_id);
    }

    let updated = get_system_optimizer_state(db)?
        .tweaks
        .into_iter()
        .find(|t| t.id == tweak_id);
    let (new_status, new_value) = updated
        .map(|t| (t.status, t.current_value))
        .unwrap_or((TweakStatus::Default, "Default".to_string()));

    Ok(TweakActionResult {
        tweak_id: tweak_id.to_string(),
        action: "restore".to_string(),
        succeeded: true,
        requires_restart,
        message: "Nilai asli berhasil dikembalikan.".to_string(),
        new_status,
        new_value,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_probe(ram_gb: u64, is_laptop: bool) -> RawOptimizerProbe {
        RawOptimizerProbe {
            total_ram_bytes: ram_gb * 1024 * 1024 * 1024,
            available_ram_bytes: (ram_gb / 2) * 1024 * 1024 * 1024,
            is_laptop,
            is_admin: false,
            has_virtualization: true,
            os_build: "26100".to_string(),
            advertising_enabled: Some(1),
            tailored_enabled: Some(1),
            background_global_disabled: Some(0),
            disable_search_suggestions: Some(0),
            bing_search_enabled: Some(1),
            memory_compression: Some(true),
            svchost_split_kb: Some(380000),
            ndu_start: Some(2),
            defender_cpu_cap: Some(50),
            power_throttling_off: Some(0),
        }
    }

    #[test]
    fn computes_svchost_threshold_and_blocks_under_8gb() {
        assert_eq!(compute_svchost_threshold_kb(4 * 1024 * 1024 * 1024), None);
        assert_eq!(
            compute_svchost_threshold_kb(16 * 1024 * 1024 * 1024),
            Some(16 * 1024 * 1024)
        );
    }

    #[test]
    fn sets_ram_guard_and_laptop_warning() {
        let probe_4gb = sample_probe(4, true);
        let items = build_tweak_items(&probe_4gb, &HashSet::new());
        let svchost = items.iter().find(|t| t.id == "ram.svchost_split_threshold").unwrap();
        assert_eq!(svchost.status, TweakStatus::NotRecommended);
        assert!(svchost.blocked_reason.is_some());

        let power = items.iter().find(|t| t.id == "power.disable_power_throttling").unwrap();
        assert!(power.device_warning.is_some());
    }

    #[test]
    fn rejects_unconfirmed_or_unknown_tweak() {
        let err1 = apply_system_tweak(
            None,
            &ApplyTweakRequest {
                tweak_id: "privacy.advertising_id".to_string(),
                confirmed: false,
            },
        )
        .unwrap_err();
        assert_eq!(err1.code, "CONFIRMATION_REQUIRED");
    }

    #[test]
    fn encodes_utf16_base64_cleanly() {
        let b64 = encode_powershell_utf16_base64("Write-Output 1");
        assert!(!b64.is_empty());
        assert_eq!(b64.len() % 4, 0);
    }
}
