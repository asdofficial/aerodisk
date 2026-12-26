use std::collections::HashSet;
use std::time::Instant;

use chrono::{NaiveDate, Utc};
use serde::Deserialize;
use uuid::Uuid;

use crate::ipc::{
    BsodStopCodeGuide, CrashEventCategory, CrashEventEntry, DataOrigin, HardwareHealthSnapshot,
    IpcError, MinidumpEntry, PhysicalDiskHealthDto, RepairActionMode, RepairActionResult,
    RepairDiagnosticsSnapshot, RepairToolSpec, RunRepairActionRequest, StopCodeLayer,
};
use crate::optimizer::encode_powershell_utf16_base64;

const MAX_OUTPUT_CHARS: usize = 32 * 1024;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RawCrashEvent {
    pub id: String,
    pub timestamp: String,
    pub event_id: u32,
    pub provider: String,
    pub message: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PsRepairDiagnosticsPayload {
    is_admin: bool,
    events: Vec<RawCrashEvent>,
    minidumps: Vec<MinidumpEntry>,
    manufacturer: Option<String>,
    model: Option<String>,
    bios_vendor: Option<String>,
    bios_version: Option<String>,
    bios_release_date: Option<String>,
    fast_startup_enabled: Option<bool>,
    battery_present: Option<bool>,
    battery_design_capacity_mwh: Option<u64>,
    battery_full_charge_capacity_mwh: Option<u64>,
    disks: Option<Vec<PhysicalDiskHealthDto>>,
}

pub fn build_repair_tools() -> Vec<RepairToolSpec> {
    vec![
        RepairToolSpec {
            id: "repair.dism_checkhealth".to_string(),
            title: "DISM CheckHealth (Cek Cepat Component Store)".to_string(),
            subtitle: "Pemeriksaan instan apakah Windows Component Store ditandai korup.".to_string(),
            command_preview: "DISM /Online /Cleanup-Image /CheckHealth".to_string(),
            mode: RepairActionMode::ReadOnly,
            requires_admin: true,
            requires_restart: false,
            estimated_duration: "~5 detik".to_string(),
            recommended_order: 1,
            what_it_does: "Membaca flag kesehatan Windows Component Store (WinSxS) tanpa mengubah file sistem.".to_string(),
            when_to_use: "Langkah pertama sebelum menjalankan ScanHealth atau sfc /scannow.".to_string(),
            safety_notes: vec![
                "100% read-only dan tidak mengubah file apa pun.".to_string(),
                "Tidak memengaruhi data pribadi.".to_string(),
            ],
        },
        RepairToolSpec {
            id: "repair.dism_scanhealth".to_string(),
            title: "DISM ScanHealth (Scan Mendalam Image Windows)".to_string(),
            subtitle: "Memindai integritas seluruh Windows Component Store secara menyeluruh.".to_string(),
            command_preview: "DISM /Online /Cleanup-Image /ScanHealth".to_string(),
            mode: RepairActionMode::ReadOnly,
            requires_admin: true,
            requires_restart: false,
            estimated_duration: "2–5 menit".to_string(),
            recommended_order: 2,
            what_it_does: "Membandingkan hash komponen Windows di WinSxS untuk menemukan kerusakan tersembunyi.".to_string(),
            when_to_use: "Saat Windows terasa tidak stabil, gagal update, atau setelah mati mendadak.".to_string(),
            safety_notes: vec![
                "Read-only: hanya memindai dan melaporkan status kesehatan image.".to_string(),
            ],
        },
        RepairToolSpec {
            id: "repair.dism_restorehealth".to_string(),
            title: "DISM RestoreHealth (Perbaiki Image Windows)".to_string(),
            subtitle: "Mengunduh & memperbaiki komponen Windows yang korup lewat Windows Update.".to_string(),
            command_preview: "DISM /Online /Cleanup-Image /RestoreHealth".to_string(),
            mode: RepairActionMode::SafeRepair,
            requires_admin: true,
            requires_restart: false,
            estimated_duration: "3–10 menit".to_string(),
            recommended_order: 3,
            what_it_does: "Memperbaiki Windows Component Store yang rusak menggunakan file resmi dari Windows Update (tanpa /ResetBase).".to_string(),
            when_to_use: "Wajib dijalankan sebelum sfc /scannow jika CheckHealth/ScanHealth menemukan kerusakan.".to_string(),
            safety_notes: vec![
                "File pribadi, aplikasi terpasang, dan pengaturan user 100% aman.".to_string(),
                "Membutuhkan koneksi internet aktif agar Windows Update dapat mengambil file pengganti.".to_string(),
            ],
        },
        RepairToolSpec {
            id: "repair.sfc_scannow".to_string(),
            title: "SFC /scannow (System File Checker)".to_string(),
            subtitle: "Memindai & memperbaiki file sistem inti Windows yang rusak akibat BSOD atau mati mendadak.".to_string(),
            command_preview: "sfc /scannow".to_string(),
            mode: RepairActionMode::SafeRepair,
            requires_admin: true,
            requires_restart: false,
            estimated_duration: "2–8 menit".to_string(),
            recommended_order: 4,
            what_it_does: "Memverifikasi seluruh file sistem terlindungi di C:\\Windows\\System32 dan mengganti file yang korup dari Component Store.".to_string(),
            when_to_use: "Setelah mengalami Blue Screen (BSOD), crash aplikasi sistem, atau restart mendadak.".to_string(),
            safety_notes: vec![
                "Hanya memperbaiki file sistem resmi Windows; dokumen dan aplikasi pribadi tidak disentuh.".to_string(),
            ],
        },
        RepairToolSpec {
            id: "repair.chkdsk_online_scan".to_string(),
            title: "CHKDSK Online Scan (Cek Filesystem NTFS C:)".to_string(),
            subtitle: "Memeriksa error NTFS tanpa unmount drive atau memaksa restart PC.".to_string(),
            command_preview: "chkdsk C: /scan".to_string(),
            mode: RepairActionMode::ReadOnly,
            requires_admin: true,
            requires_restart: false,
            estimated_duration: "1–5 menit".to_string(),
            recommended_order: 5,
            what_it_does: "Menjalankan pemeriksaan integritas NTFS secara online pada drive C: untuk mendeteksi error metadata sebelum memicu layar 'Scanning and repairing drive' saat boot.".to_string(),
            when_to_use: "Saat muncul error NTFS/Disk di Event Viewer atau setelah PC mati listrik mendadak.".to_string(),
            safety_notes: vec![
                "Menggunakan mode /scan (online), bukan /f /r, sehingga tidak memaksa reboot.".to_string(),
            ],
        },
        RepairToolSpec {
            id: "repair.network_stack_reset".to_string(),
            title: "Flush DNS & Reset Winsock".to_string(),
            subtitle: "Menyegarkan cache DNS dan socket jaringan Windows setelah crash driver.".to_string(),
            command_preview: "ipconfig /flushdns & netsh winsock reset".to_string(),
            mode: RepairActionMode::SafeRepair,
            requires_admin: true,
            requires_restart: true,
            estimated_duration: "~3 detik".to_string(),
            recommended_order: 6,
            what_it_does: "Membersihkan cache DNS lokal dan mereset katalog Winsock ke kondisi standar Windows.".to_string(),
            when_to_use: "Jika internet/browser bermasalah setelah BSOD atau gangguan driver jaringan.".to_string(),
            safety_notes: vec![
                "Membutuhkan Restart Windows agar reset Winsock aktif penuh.".to_string(),
            ],
        },
        RepairToolSpec {
            id: "repair.toggle_fast_startup_off".to_string(),
            title: "Matikan Windows Fast Startup (Hiberboot)".to_string(),
            subtitle: "Mencegah state ACPI/driver nyangkut di hiberfil.sys saat shutdown.".to_string(),
            command_preview: "Set-ItemProperty HKLM:\\...\\Power -Name HiberbootEnabled -Value 0".to_string(),
            mode: RepairActionMode::SafeRepair,
            requires_admin: true,
            requires_restart: false,
            estimated_duration: "~2 detik".to_string(),
            recommended_order: 7,
            what_it_does: "Mengatur HiberbootEnabled=0 agar Windows melakukan shutdown bersih penuh alih-alih menyimpan sesi kernel ke hiberfil.sys.".to_string(),
            when_to_use: "Sangat disarankan pada laptop yang sering mengalami glitch wake-up, ACPI_BIOS_ERROR, atau Kernel-Power 41.".to_string(),
            safety_notes: vec![
                "Aman dan mudah dikembalikan; hanya membuat waktu boot sedikit lebih panjang 1–3 detik pada SSD.".to_string(),
            ],
        },
        RepairToolSpec {
            id: "repair.reboot_to_uefi".to_string(),
            title: "Restart Langsung ke Menu UEFI / BIOS".to_string(),
            subtitle: "Masuk ke BIOS tanpa perlu menebak tombol F2/F10/Del saat booting.".to_string(),
            command_preview: "shutdown.exe /r /fw /t 5".to_string(),
            mode: RepairActionMode::SafeRepair,
            requires_admin: true,
            requires_restart: true,
            estimated_duration: "Restart dalam 5 detik".to_string(),
            recommended_order: 8,
            what_it_does: "Memerintahkan Windows untuk langsung me-restart PC/laptop ke layar pengaturan UEFI/BIOS Firmware.".to_string(),
            when_to_use: "Saat perlu Load BIOS Defaults (F9) atau memeriksa pengaturan firmware setelah error ACPI/boot.".to_string(),
            safety_notes: vec![
                "SIMPAN semua pekerjaan sebelum menjalankan! PC akan restart otomatis dalam 5 detik.".to_string(),
            ],
        },
    ]
}

pub fn bios_key_hint_for_manufacturer(manufacturer: &str) -> String {
    let m = manufacturer.to_lowercase();
    if m.contains("hp") || m.contains("hewlett") {
        "F10 (BIOS Setup) · F2 (HP Hardware Diagnostics) · Win+B (HP BIOS Recovery)".to_string()
    } else if m.contains("asus") || m.contains("rog") {
        "F2 / Del (UEFI BIOS) · Esc (Boot Menu)".to_string()
    } else if m.contains("lenovo") {
        "F2 / Fn+F2 (BIOS) · F12 (Boot Menu) · Novo Button".to_string()
    } else if m.contains("dell") {
        "F2 (BIOS Setup) · F12 (One-Time Boot & Diagnostics)".to_string()
    } else if m.contains("acer") {
        "F2 (BIOS Setup) · F12 (Boot Menu)".to_string()
    } else if m.contains("msi") {
        "Del (BIOS Setup) · F11 (Boot Menu)".to_string()
    } else {
        "F2 / Del / F10 (BIOS Setup) · F12 (Boot Menu)".to_string()
    }
}

#[allow(clippy::too_many_arguments)]
pub fn evaluate_hardware_health(
    manufacturer: String,
    model: String,
    bios_vendor: String,
    bios_version: String,
    bios_release_date: Option<String>,
    fast_startup_enabled: Option<bool>,
    battery_present: bool,
    battery_design_capacity_mwh: Option<u64>,
    battery_full_charge_capacity_mwh: Option<u64>,
    disks: Vec<PhysicalDiskHealthDto>,
    bsod_count: usize,
    unexpected_shutdown_count: usize,
) -> HardwareHealthSnapshot {
    let bios_age_years = bios_release_date.as_deref().and_then(|d| {
        NaiveDate::parse_from_str(d.trim(), "%Y-%m-%d")
            .ok()
            .map(|parsed| {
                let today = Utc::now().date_naive();
                let days = (today - parsed).num_days().max(0);
                (days / 365) as u32
            })
    });

    let battery_health_percent = match (battery_design_capacity_mwh, battery_full_charge_capacity_mwh) {
        (Some(design), Some(full)) if design > 0 && full > 0 => {
            let pct = ((full as f64 / design as f64) * 100.0).clamp(0.0, 100.0);
            Some((pct * 10.0).round() / 10.0)
        }
        _ => None,
    };

    let mut warnings = Vec::new();
    if let Some(age) = bios_age_years {
        if age >= 3 {
            warnings.push(format!(
                "Firmware BIOS berusia ~{age} tahun ({}). Cek pembaruan BIOS resmi dari situs pabrikan untuk stabilitas ACPI & keamanan.",
                bios_release_date.as_deref().unwrap_or("-")
            ));
        }
    }
    if let Some(pct) = battery_health_percent {
        if pct < 60.0 {
            warnings.push(format!(
                "Kesehatan baterai laptop menurun ({pct:.1}%). Baterai yang drop parah sering memicu Kernel-Power 41 atau ACPI_BIOS_ERROR (0xA5)."
            ));
        }
    }
    for disk in &disks {
        if !disk.health_status.is_empty() && !disk.health_status.eq_ignore_ascii_case("healthy") {
            warnings.push(format!(
                "Disk '{}' melaporkan status '{}' ({}). Segera backup data penting Anda!",
                disk.friendly_name, disk.health_status, disk.operational_status
            ));
        }
    }
    if fast_startup_enabled == Some(true) && (bsod_count > 0 || unexpected_shutdown_count > 0) {
        warnings.push(
            "Windows Fast Startup aktif di tengah riwayat crash/BSOD. Mematikan Fast Startup membantu mencegah state ACPI/driver nyangkut."
                .to_string(),
        );
    }

    let bios_key_hint = bios_key_hint_for_manufacturer(&manufacturer);
    HardwareHealthSnapshot {
        manufacturer,
        model,
        bios_vendor,
        bios_version,
        bios_release_date,
        bios_age_years,
        bios_key_hint,
        fast_startup_enabled,
        battery_present,
        battery_design_capacity_mwh,
        battery_full_charge_capacity_mwh,
        battery_health_percent,
        disks,
        warnings,
    }
}

pub fn build_bsod_guides() -> Vec<BsodStopCodeGuide> {
    vec![
        BsodStopCodeGuide {
            code_name: "ACPI_BIOS_ERROR".to_string(),
            hex_code: "0x000000A5".to_string(),
            layer: StopCodeLayer::FirmwareHardware,
            title: "ACPI / BIOS Firmware Error (0xA5)".to_string(),
            summary: "Windows gagal berkomunikasi dengan tabel daya/hardware (ACPI) milik BIOS/UEFI motherboard saat booting.".to_string(),
            common_causes: vec![
                "Embedded Controller (EC) / power state nyangkut setelah listrik tidak stabil".to_string(),
                "BIOS usang atau update BIOS via Windows Update bermasalah".to_string(),
                "Baterai laptop drop/rusak atau modul RAM kendor".to_string(),
            ],
            can_aero_disk_fix: false,
            steps: vec![
                "Hard Reset EC: Matikan paksa, cabut semua kabel & charger, tahan tombol Power 30–60 detik, lalu nyalakan dengan charger saja.".to_string(),
                "Masuk ke BIOS (F10 di HP, F2/Del di merek lain), tekan F9 (Load Setup Defaults), lalu F10 (Save & Exit).".to_string(),
                "Jalankan diagnosa hardware bawaan (F2 di HP) untuk mengetes Memory & Battery.".to_string(),
                "Jika muncul di laptop HP setelah update, coba tahan Win+B atau Win+V sambil menekan Power untuk HP BIOS/CMOS Recovery.".to_string(),
            ],
        },
        BsodStopCodeGuide {
            code_name: "CRITICAL_PROCESS_DIED".to_string(),
            hex_code: "0x000000EF".to_string(),
            layer: StopCodeLayer::DriverKernel,
            title: "Critical Windows Process Died (0xEF)".to_string(),
            summary: "Proses inti Windows (seperti csrss.exe atau wininit.exe) berhenti mendadak karena file sistem korup atau driver bermasalah.".to_string(),
            common_causes: vec![
                "File System32 korup setelah mati mendadak".to_string(),
                "Driver storage/chipset atau aplikasi keamanan pihak ketiga bermasalah".to_string(),
            ],
            can_aero_disk_fix: true,
            steps: vec![
                "Jalankan DISM RestoreHealth lalu sfc /scannow dari tab System Repair ini.".to_string(),
                "Periksa status kesehatan SSD/NVMe dan jalankan chkdsk C: /scan.".to_string(),
            ],
        },
        BsodStopCodeGuide {
            code_name: "MEMORY_MANAGEMENT".to_string(),
            hex_code: "0x0000001A".to_string(),
            layer: StopCodeLayer::MemoryRam,
            title: "Memory Management Error (0x1A)".to_string(),
            summary: "Terjadi kesalahan fatal pada pengelolaan memori fisik (RAM) atau halaman memori kernel.".to_string(),
            common_causes: vec![
                "Modul RAM bermasalah, kotor, atau XMP/overclock tidak stabil".to_string(),
                "Standby list / pagefile terkorupsi".to_string(),
            ],
            can_aero_disk_fix: false,
            steps: vec![
                "Jalankan Windows Memory Diagnostic (mdsched.exe) atau tes 1 keping RAM bergantian.".to_string(),
                "Matikan XMP/EXPO sementara di BIOS jika sedang overclock RAM.".to_string(),
            ],
        },
        BsodStopCodeGuide {
            code_name: "INACCESSIBLE_BOOT_DEVICE".to_string(),
            hex_code: "0x0000007B".to_string(),
            layer: StopCodeLayer::StorageFilesystem,
            title: "Inaccessible Boot Device (0x7B)".to_string(),
            summary: "Windows kehilangan akses ke partisi boot/SSD saat startup.".to_string(),
            common_causes: vec![
                "Mode SATA/NVMe di BIOS berubah (AHCI vs RAID/Intel VMD) setelah reset BIOS".to_string(),
                "Kabel/slot SSD longgar atau SSD mulai melemah".to_string(),
            ],
            can_aero_disk_fix: false,
            steps: vec![
                "Cek pengaturan SATA/VMD Controller di BIOS (pastikan sesuai saat Windows diinstall).".to_string(),
                "Cek kesehatan SSD di panel Hardware Pre-Check di atas.".to_string(),
            ],
        },
        BsodStopCodeGuide {
            code_name: "NTFS_FILE_SYSTEM".to_string(),
            hex_code: "0x00000024".to_string(),
            layer: StopCodeLayer::StorageFilesystem,
            title: "NTFS File System Error (0x24)".to_string(),
            summary: "Driver ntfs.sys menemukan inkonsistensi struktur filesystem pada drive.".to_string(),
            common_causes: vec![
                "Mati listrik mendadak saat sedang menulis file".to_string(),
                "Bad sector atau error controller SSD".to_string(),
            ],
            can_aero_disk_fix: true,
            steps: vec![
                "Jalankan chkdsk C: /scan di tab System Repair untuk memeriksa integritas NTFS.".to_string(),
                "Lanjutkan dengan sfc /scannow dan backup data penting.".to_string(),
            ],
        },
        BsodStopCodeGuide {
            code_name: "VIDEO_TDR_FAILURE".to_string(),
            hex_code: "0x00000116".to_string(),
            layer: StopCodeLayer::DriverKernel,
            title: "Video TDR Failure (0x116)".to_string(),
            summary: "Driver GPU (NVIDIA/AMD/Intel) gagal merespons dalam batas waktu reset Windows.".to_string(),
            common_causes: vec![
                "Driver GPU korup atau versi driver bermasalah".to_string(),
                "GPU overheat atau undervolt/overclock terlalu ekstrem".to_string(),
            ],
            can_aero_disk_fix: false,
            steps: vec![
                "Bersihkan driver GPU dengan DDU (Display Driver Uninstaller) di Safe Mode lalu install driver WHQL stabil.".to_string(),
                "Cek suhu GPU dan kembalikan clock ke default.".to_string(),
            ],
        },
        BsodStopCodeGuide {
            code_name: "WHEA_UNCORRECTABLE_ERROR".to_string(),
            hex_code: "0x00000124".to_string(),
            layer: StopCodeLayer::FirmwareHardware,
            title: "WHEA Hardware Error (0x124)".to_string(),
            summary: "Error fatal pada level hardware (CPU, VRM, PCIe/NVMe, atau tegangan tidak stabil).".to_string(),
            common_causes: vec![
                "Undervolt/overclock CPU terlalu agresif".to_string(),
                "Overheat CPU/SSD NVMe atau kerusakan hardware".to_string(),
            ],
            can_aero_disk_fix: false,
            steps: vec![
                "Kembalikan semua pengaturan undervolt/overclock CPU ke default BIOS.".to_string(),
                "Periksa suhu CPU/NVMe dan bersihkan debu kipas/heatsink.".to_string(),
            ],
        },
        BsodStopCodeGuide {
            code_name: "DRIVER_POWER_STATE_FAILURE".to_string(),
            hex_code: "0x0000009F".to_string(),
            layer: StopCodeLayer::DriverKernel,
            title: "Driver Power State Failure (0x9F)".to_string(),
            summary: "Sebuah driver gagal berpindah status daya saat laptop masuk/keluar mode Sleep atau Shutdown.".to_string(),
            common_causes: vec![
                "Konflik Windows Fast Startup dengan driver Wi-Fi/GPU".to_string(),
                "Driver chipset/ACPI laptop usang".to_string(),
            ],
            can_aero_disk_fix: true,
            steps: vec![
                "Matikan Windows Fast Startup menggunakan tombol di tab System Repair ini.".to_string(),
                "Update driver Chipset & Wi-Fi resmi dari situs laptop.".to_string(),
            ],
        },
        BsodStopCodeGuide {
            code_name: "SYSTEM_SERVICE_EXCEPTION".to_string(),
            hex_code: "0x0000003B".to_string(),
            layer: StopCodeLayer::DriverKernel,
            title: "System Service Exception (0x3B)".to_string(),
            summary: "Exception tidak tertangani terjadi di kode kernel atau driver pihak ketiga.".to_string(),
            common_causes: vec![
                "File sistem korup atau konflik driver anti-cheat/overlay".to_string(),
            ],
            can_aero_disk_fix: true,
            steps: vec![
                "Jalankan DISM RestoreHealth dan sfc /scannow.".to_string(),
                "Perbarui driver grafis dan anti-cheat game.".to_string(),
            ],
        },
        BsodStopCodeGuide {
            code_name: "PAGE_FAULT_IN_NONPAGED_AREA".to_string(),
            hex_code: "0x00000050".to_string(),
            layer: StopCodeLayer::MemoryRam,
            title: "Page Fault in Nonpaged Area (0x50)".to_string(),
            summary: "Driver atau sistem mencoba mengakses alamat memori yang tidak valid.".to_string(),
            common_causes: vec![
                "Driver usang, file sistem korup, atau RAM bermasalah".to_string(),
            ],
            can_aero_disk_fix: true,
            steps: vec![
                "Jalankan sfc /scannow dan chkdsk C: /scan.".to_string(),
                "Jika berulang, tes kesehatan RAM dengan Windows Memory Diagnostic.".to_string(),
            ],
        },
    ]
}

pub fn extract_stop_codes_from_events(
    events: &[CrashEventEntry],
    guides: &[BsodStopCodeGuide],
) -> Vec<String> {
    let mut found = Vec::new();
    let mut seen = HashSet::new();
    for ev in events {
        let msg = ev.message.to_lowercase();
        for g in guides {
            let name_match = msg.contains(&g.code_name.to_lowercase());
            let full_hex = g.hex_code.to_lowercase();
            let short_hex = format!(
                "0x{}",
                full_hex.trim_start_matches("0x").trim_start_matches('0')
            );
            let hex_match = msg.contains(&full_hex)
                || msg
                    .split(|c: char| !c.is_ascii_alphanumeric())
                    .any(|tok| tok == short_hex);
            if (name_match || hex_match) && seen.insert(g.code_name.clone()) {
                found.push(g.code_name.clone());
            }
        }
    }
    found
}

pub fn classify_crash_events(raw_events: &[RawCrashEvent]) -> Vec<CrashEventEntry> {
    raw_events
        .iter()
        .map(|ev| {
            let (category, title, explanation) = match ev.event_id {
                1001 => (
                    CrashEventCategory::Bsod,
                    "Blue Screen of Death (BugCheck 1001)".to_string(),
                    "Windows mengalami crash kernel (BSOD). Biasanya dipicu oleh driver bermasalah, ketidakstabilan RAM/overclock, atau file sistem korup.".to_string(),
                ),
                41 => (
                    CrashEventCategory::UnexpectedShutdown,
                    "Mati / Restart Mendadak (Kernel-Power 41)".to_string(),
                    "Perangkat mati atau restart tanpa shutdown bersih (listrik padam, PSU/baterai drop, overheat, atau sistem hang total).".to_string(),
                ),
                _ => (
                    CrashEventCategory::DiskNtfsError,
                    format!("Error Disk / NTFS (Event ID {})", ev.event_id),
                    "Terdeteksi error struktur filesystem NTFS atau I/O disk — penyebab umum munculnya layar 'Scanning and repairing drive' saat booting.".to_string(),
                ),
            };
            CrashEventEntry {
                id: ev.id.clone(),
                timestamp: ev.timestamp.clone(),
                event_id: ev.event_id,
                provider: ev.provider.clone(),
                category,
                title,
                message: ev.message.clone(),
                explanation,
            }
        })
        .collect()
}

pub fn build_recommendation(
    bsod: usize,
    unexpected: usize,
    disk_errors: usize,
) -> (String, String, Vec<String>) {
    if disk_errors > 0 {
        (
            "Terdeteksi Error Disk / NTFS dalam 30 Hari Terakhir".to_string(),
            "Jalankan CHKDSK Online Scan terlebih dahulu untuk mengecek integritas drive C:, lalu lanjutkan dengan DISM CheckHealth dan sfc /scannow.".to_string(),
            vec![
                "repair.chkdsk_online_scan".to_string(),
                "repair.dism_checkhealth".to_string(),
                "repair.sfc_scannow".to_string(),
            ],
        )
    } else if bsod > 0 || unexpected > 0 {
        (
            "Terdeteksi Riwayat BSOD / Mati Mendadak".to_string(),
            "Disarankan menjalankan urutan perbaikan resmi Microsoft: 1) DISM CheckHealth, 2) DISM RestoreHealth (jika perlu), lalu 3) sfc /scannow.".to_string(),
            vec![
                "repair.dism_checkhealth".to_string(),
                "repair.dism_restorehealth".to_string(),
                "repair.sfc_scannow".to_string(),
            ],
        )
    } else {
        (
            "Sistem Terlihat Stabil (0 Crash 30 Hari Terakhir)".to_string(),
            "Tidak ada BSOD, Kernel-Power 41, atau error NTFS yang tercatat. Kamu tetap bisa menjalankan CheckHealth atau sfc /scannow kapan saja jika merasa ada glitch.".to_string(),
            vec![
                "repair.dism_checkhealth".to_string(),
                "repair.sfc_scannow".to_string(),
            ],
        )
    }
}

pub fn clean_command_output(raw: &str) -> String {
    let without_nul = raw.replace('\0', "");
    let normalized = without_nul.replace("\r\n", "\n");
    let lines: Vec<&str> = normalized
        .lines()
        .map(|l| l.trim_end())
        .filter(|l| !l.trim().is_empty())
        .collect();
    let joined = lines.join("\n");
    if joined.len() <= MAX_OUTPUT_CHARS {
        joined
    } else {
        let start = joined.len() - MAX_OUTPUT_CHARS;
        format!("...[truncated]...\n{}", &joined[start..])
    }
}

fn summarize_repair_result(action_id: &str, exit_code: i32, output: &str) -> (bool, String) {
    let lower = output.to_lowercase();
    let ok = exit_code == 0;
    let summary = match action_id {
        "repair.sfc_scannow" => {
            if lower.contains("did not find any integrity violations") {
                "SFC selesai: tidak ditemukan file sistem yang korup.".to_string()
            } else if lower.contains("found corrupt files and successfully repaired them") {
                "SFC selesai: file sistem yang korup berhasil diperbaiki.".to_string()
            } else if lower.contains("found corrupt files but was unable to fix") {
                "SFC menemukan file korup tetapi belum bisa memperbaikinya. Jalankan DISM RestoreHealth terlebih dahulu.".to_string()
            } else if ok {
                "SFC /scannow selesai dijalankan.".to_string()
            } else {
                format!("SFC /scannow selesai dengan kode keluar {exit_code}.")
            }
        }
        "repair.dism_checkhealth" | "repair.dism_scanhealth" | "repair.dism_restorehealth" => {
            if lower.contains("no component store corruption detected") {
                "DISM selesai: tidak ada kerusakan pada Windows Component Store.".to_string()
            } else if lower.contains("the restore operation completed successfully") {
                "DISM RestoreHealth berhasil memperbaiki Component Store.".to_string()
            } else if ok {
                "DISM selesai dijalankan tanpa error.".to_string()
            } else {
                format!("DISM selesai dengan kode keluar {exit_code}.")
            }
        }
        "repair.chkdsk_online_scan" => {
            if ok {
                "CHKDSK online scan selesai: tidak ditemukan masalah kritis yang memaksa perbaikan offline.".to_string()
            } else {
                format!("CHKDSK online scan menemukan indikasi error (kode {exit_code}). Cek log output di bawah.")
            }
        }
        "repair.network_stack_reset" => {
            if ok {
                "Flush DNS & Reset Winsock berhasil. Restart Windows agar aktif penuh.".to_string()
            } else {
                format!("Reset jaringan selesai dengan kode {exit_code}.")
            }
        }
        "repair.toggle_fast_startup_off" => {
            if ok {
                "Windows Fast Startup berhasil dimatikan (HiberbootEnabled=0).".to_string()
            } else {
                format!("Gagal mengubah Fast Startup (kode {exit_code}).")
            }
        }
        "repair.reboot_to_uefi" => {
            if ok {
                "Perintah restart ke UEFI/BIOS dijadwalkan (5 detik).".to_string()
            } else {
                format!("Gagal menjadwalkan restart UEFI/BIOS (kode {exit_code}).")
            }
        }
        _ => format!("Perintah selesai dengan kode {exit_code}."),
    };
    (ok, summary)
}

pub fn get_system_repair_diagnostics() -> Result<RepairDiagnosticsSnapshot, IpcError> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;

        let script = r#"
$ErrorActionPreference = 'SilentlyContinue'
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
$since = (Get-Date).AddDays(-30)
$events = @(Get-WinEvent -FilterHashtable @{ LogName='System'; Id=@(1001,41,55,7,51); StartTime=$since } -MaxEvents 20 | ForEach-Object {
  $msg = [string]$_.Message
  if ($msg.Length -gt 280) { $msg = $msg.Substring(0, 280) + '...' }
  [PSCustomObject]@{
    id = ($_.TimeCreated.ToString('o') + '-' + $_.Id + '-' + $_.RecordId)
    timestamp = $_.TimeCreated.ToUniversalTime().ToString('o')
    eventId = [uint32]$_.Id
    provider = [string]$_.ProviderName
    message = $msg
  }
})
$dumps = @()
$minidumpDir = Join-Path $env:SystemRoot 'Minidump'
if (Test-Path $minidumpDir) {
  $dumps = @(Get-ChildItem -Path $minidumpDir -Filter '*.dmp' -File | Sort-Object LastWriteTimeUtc -Descending | Select-Object -First 10 | ForEach-Object {
    [PSCustomObject]@{
      fileName = $_.Name
      path = $_.FullName
      sizeBytes = [uint64]$_.Length
      modifiedAt = $_.LastWriteTimeUtc.ToString('o')
    }
  })
}
$cs = Get-CimInstance Win32_ComputerSystem
$bios = Get-CimInstance Win32_BIOS
$biosDate = $null
if ($bios -and $bios.ReleaseDate) { $biosDate = $bios.ReleaseDate.ToString('yyyy-MM-dd') }
$fastVal = (Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\Session Manager\Power' -Name HiberbootEnabled).HiberbootEnabled
$fastEnabled = $null
if ($null -ne $fastVal) { $fastEnabled = ([int]$fastVal -eq 1) }
$bat = @(Get-CimInstance Win32_Battery)
$batPresent = ($bat.Count -gt 0)
$batDesign = (Get-CimInstance -Namespace root\wmi -ClassName BatteryStaticData | Select-Object -First 1).DesignedCapacity
$batFull = (Get-CimInstance -Namespace root\wmi -ClassName BatteryFullChargedCapacity | Select-Object -First 1).FullChargedCapacity
$disks = @(Get-PhysicalDisk | ForEach-Object {
  [PSCustomObject]@{
    friendlyName = [string]$_.FriendlyName
    mediaType = [string]$_.MediaType
    healthStatus = [string]$_.HealthStatus
    operationalStatus = [string]$_.OperationalStatus
    sizeBytes = [uint64]$_.Size
  }
})
[PSCustomObject]@{
  isAdmin = $isAdmin
  events = $events
  minidumps = $dumps
  manufacturer = [string]$cs.Manufacturer
  model = [string]$cs.Model
  biosVendor = [string]$bios.Manufacturer
  biosVersion = [string]$bios.SMBIOSBIOSVersion
  biosReleaseDate = $biosDate
  fastStartupEnabled = $fastEnabled
  batteryPresent = $batPresent
  batteryDesignCapacityMwh = $batDesign
  batteryFullChargeCapacityMwh = $batFull
  disks = $disks
} | ConvertTo-Json -Depth 4 -Compress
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
            .map_err(|e| IpcError::new("REPAIR_DIAGNOSTICS_FAILED", e.to_string()))?;

        if !output.status.success() {
            let err = String::from_utf8_lossy(&output.stderr).trim().to_string();
            return Err(IpcError::new(
                "REPAIR_DIAGNOSTICS_FAILED",
                format!("PowerShell diagnostics failed: {err}"),
            ));
        }

        let stdout = String::from_utf8_lossy(&output.stdout);
        let payload: PsRepairDiagnosticsPayload = serde_json::from_str(stdout.trim()).map_err(|e| {
            IpcError::new(
                "REPAIR_PARSE_FAILED",
                format!("Failed to parse repair diagnostics: {e}"),
            )
        })?;

        let recent_events = classify_crash_events(&payload.events);
        let bsod_count_30d = recent_events
            .iter()
            .filter(|e| e.category == CrashEventCategory::Bsod)
            .count();
        let unexpected_shutdown_count_30d = recent_events
            .iter()
            .filter(|e| e.category == CrashEventCategory::UnexpectedShutdown)
            .count();
        let disk_error_count_30d = recent_events
            .iter()
            .filter(|e| e.category == CrashEventCategory::DiskNtfsError)
            .count();

        let (recommendation_title, recommendation_detail, recommended_tool_ids) =
            build_recommendation(bsod_count_30d, unexpected_shutdown_count_30d, disk_error_count_30d);

        let hardware_health = evaluate_hardware_health(
            payload.manufacturer.unwrap_or_else(|| "Unknown".to_string()),
            payload.model.unwrap_or_else(|| "PC".to_string()),
            payload.bios_vendor.unwrap_or_else(|| "Unknown".to_string()),
            payload.bios_version.unwrap_or_else(|| "Unknown".to_string()),
            payload.bios_release_date,
            payload.fast_startup_enabled,
            payload.battery_present.unwrap_or(false),
            payload.battery_design_capacity_mwh,
            payload.battery_full_charge_capacity_mwh,
            payload.disks.unwrap_or_default(),
            bsod_count_30d,
            unexpected_shutdown_count_30d,
        );
        let bsod_guides = build_bsod_guides();
        let detected_stop_codes = extract_stop_codes_from_events(&recent_events, &bsod_guides);

        Ok(RepairDiagnosticsSnapshot {
            fetched_at: Utc::now().to_rfc3339(),
            data_origin: DataOrigin::LiveScan,
            is_admin: payload.is_admin,
            bsod_count_30d,
            unexpected_shutdown_count_30d,
            disk_error_count_30d,
            minidumps: payload.minidumps,
            recent_events,
            recommendation_title,
            recommendation_detail,
            recommended_tool_ids,
            tools: build_repair_tools(),
            hardware_health,
            detected_stop_codes,
            bsod_guides,
        })
    }

    #[cfg(not(windows))]
    {
        Err(IpcError::new(
            "UNSUPPORTED_OS",
            "System Repair hanya didukung di Windows.",
        ))
    }
}

pub fn run_repair_action(request: &RunRepairActionRequest) -> Result<RepairActionResult, IpcError> {
    if !request.confirmed {
        return Err(IpcError::new(
            "CONFIRMATION_REQUIRED",
            "Konfirmasi pengguna wajib dicentang sebelum menjalankan alat perbaikan.",
        ));
    }

    let tool = build_repair_tools()
        .into_iter()
        .find(|t| t.id == request.action_id)
        .ok_or_else(|| {
            IpcError::new(
                "UNKNOWN_REPAIR_ACTION",
                format!("Unknown repair action: {}", request.action_id),
            )
        })?;

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;

        let timer = Instant::now();
        let uid = Uuid::new_v4().to_string();
        let private_log_dir = std::env::var_os("LOCALAPPDATA")
            .map(std::path::PathBuf::from)
            .unwrap_or_else(std::env::temp_dir)
            .join("AeroDisk")
            .join("repair-logs");
        std::fs::create_dir_all(&private_log_dir).map_err(|e| {
            IpcError::new(
                "REPAIR_LOG_DIR_FAILED",
                format!("Gagal menyiapkan folder log privat: {e}"),
            )
        })?;
        if let Ok(meta) = std::fs::symlink_metadata(&private_log_dir) {
            if meta.file_type().is_symlink() {
                return Err(IpcError::new(
                    "REPAIR_LOG_SYMLINK_BLOCKED",
                    "Folder log privat tidak boleh berupa symlink/reparse point.",
                ));
            }
        }
        let log_path = private_log_dir.join(format!("repair_{uid}.log"));
        let exit_path = private_log_dir.join(format!("repair_{uid}.exit"));
        let log_str = log_path.to_string_lossy().replace('\'', "''");
        let exit_str = exit_path.to_string_lossy().replace('\'', "''");

        let sys32 = |exe: &str| {
            crate::windows_integration::system32_exe(exe)
                .to_string_lossy()
                .replace('\'', "''")
        };
        let sys_drive = std::env::var("SystemDrive").unwrap_or_else(|_| "C:".to_string());
        let cmd_body = match request.action_id.as_str() {
            "repair.dism_checkhealth" => format!("& '{}' /Online /Cleanup-Image /CheckHealth", sys32("DISM.exe")),
            "repair.dism_scanhealth" => format!("& '{}' /Online /Cleanup-Image /ScanHealth", sys32("DISM.exe")),
            "repair.dism_restorehealth" => format!("& '{}' /Online /Cleanup-Image /RestoreHealth", sys32("DISM.exe")),
            "repair.sfc_scannow" => format!("& '{}' /scannow", sys32("sfc.exe")),
            "repair.chkdsk_online_scan" => format!("& '{}' {} /scan", sys32("chkdsk.exe"), sys_drive),
            "repair.network_stack_reset" => format!(
                "& '{}' /flushdns; & '{}' winsock reset",
                sys32("ipconfig.exe"),
                sys32("netsh.exe")
            ),
            "repair.toggle_fast_startup_off" => {
                "Set-ItemProperty -Path 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Power' -Name 'HiberbootEnabled' -Type DWord -Value 0".to_string()
            }
            "repair.reboot_to_uefi" => format!("& '{}' /r /fw /t 5", sys32("shutdown.exe")),
            _ => unreachable!(),
        };

        let inner_script = format!(
            "$ErrorActionPreference = 'Continue'\n$out = & {{ {cmd_body} }} 2>&1 | Out-String\n$code = $LASTEXITCODE\nif ($null -eq $code) {{ $code = 0 }}\n[System.IO.File]::WriteAllText('{log_str}', $out, [System.Text.Encoding]::UTF8)\n[System.IO.File]::WriteAllText('{exit_str}', [string]$code, [System.Text.Encoding]::UTF8)\nexit $code"
        );
        let encoded = encode_powershell_utf16_base64(&inner_script);
        let ps_exe = crate::windows_integration::powershell_exe();
        let ps_exe_escaped = ps_exe.to_string_lossy().replace('\'', "''");

        let check_admin = std::process::Command::new(&ps_exe)
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-Command",
                "([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)",
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map(|o| String::from_utf8_lossy(&o.stdout).trim().eq_ignore_ascii_case("true"))
            .unwrap_or(false);

        let exec_ok = if check_admin {
            std::process::Command::new(&ps_exe)
                .args([
                    "-NoProfile",
                    "-NonInteractive",
                    "-ExecutionPolicy",
                    "Bypass",
                    "-EncodedCommand",
                    &encoded,
                ])
                .creation_flags(CREATE_NO_WINDOW)
                .status()
                .is_ok()
        } else {
            let launcher = format!(
                "$p = Start-Process -FilePath '{ps_exe_escaped}' -Verb RunAs -PassThru -Wait -WindowStyle Hidden -ArgumentList '-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-EncodedCommand','{encoded}'; if ($null -eq $p) {{ exit 1 }}; exit 0"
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
            out.status.success()
        };

        let raw_log = match std::fs::symlink_metadata(&log_path) {
            Ok(m) if !m.file_type().is_symlink() => std::fs::read_to_string(&log_path).unwrap_or_default(),
            _ => String::new(),
        };
        let exit_code = match std::fs::symlink_metadata(&exit_path) {
            Ok(m) if !m.file_type().is_symlink() => std::fs::read_to_string(&exit_path)
                .ok()
                .and_then(|s| s.trim().parse::<i32>().ok())
                .unwrap_or(if exec_ok { 0 } else { 1 }),
            _ => if exec_ok { 0 } else { 1 },
        };

        let _ = std::fs::remove_file(&log_path);
        let _ = std::fs::remove_file(&exit_path);

        if !exec_ok && raw_log.is_empty() {
            return Err(IpcError::new(
                "UAC_CANCELLED_OR_FAILED",
                "UAC dibatalkan oleh pengguna atau gagal dijalankan sebagai Administrator.",
            ));
        }

        let cleaned = clean_command_output(&raw_log);
        let (succeeded, summary) = summarize_repair_result(&request.action_id, exit_code, &cleaned);

        Ok(RepairActionResult {
            action_id: request.action_id.clone(),
            succeeded,
            exit_code,
            duration_ms: timer.elapsed().as_millis() as u64,
            summary,
            output_log: cleaned,
            requires_restart: tool.requires_restart,
            executed_at: Utc::now().to_rfc3339(),
        })
    }

    #[cfg(not(windows))]
    {
        let _ = tool;
        Err(IpcError::new(
            "UNSUPPORTED_OS",
            "System Repair hanya didukung di Windows.",
        ))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_unconfirmed_or_unknown_repair_action() {
        let err1 = run_repair_action(&RunRepairActionRequest {
            action_id: "repair.sfc_scannow".to_string(),
            confirmed: false,
        })
        .unwrap_err();
        assert_eq!(err1.code, "CONFIRMATION_REQUIRED");

        let err2 = run_repair_action(&RunRepairActionRequest {
            action_id: "repair.unknown".to_string(),
            confirmed: true,
        })
        .unwrap_err();
        assert_eq!(err2.code, "UNKNOWN_REPAIR_ACTION");
    }

    #[test]
    fn classifies_crash_events_and_builds_recommendations() {
        let raw = vec![
            RawCrashEvent {
                id: "1".to_string(),
                timestamp: "2026-12-16T00:00:00Z".to_string(),
                event_id: 1001,
                provider: "BugCheck".to_string(),
                message: "The computer has rebooted from a bugcheck.".to_string(),
            },
            RawCrashEvent {
                id: "2".to_string(),
                timestamp: "2026-12-15T00:00:00Z".to_string(),
                event_id: 41,
                provider: "Microsoft-Windows-Kernel-Power".to_string(),
                message: "The system has rebooted without cleanly shutting down first.".to_string(),
            },
            RawCrashEvent {
                id: "3".to_string(),
                timestamp: "2026-12-14T00:00:00Z".to_string(),
                event_id: 55,
                provider: "Ntfs".to_string(),
                message: "A corruption was discovered in the file system structure.".to_string(),
            },
        ];

        let classified = classify_crash_events(&raw);
        assert_eq!(classified[0].category, CrashEventCategory::Bsod);
        assert_eq!(classified[1].category, CrashEventCategory::UnexpectedShutdown);
        assert_eq!(classified[2].category, CrashEventCategory::DiskNtfsError);

        let (_, _, rec_disk) = build_recommendation(1, 1, 1);
        assert_eq!(rec_disk[0], "repair.chkdsk_online_scan");

        let (_, _, rec_bsod) = build_recommendation(1, 0, 0);
        assert_eq!(rec_bsod[0], "repair.dism_checkhealth");
    }

    #[test]
    fn cleans_nul_bytes_from_sfc_output() {
        let raw = "W\0i\0n\0d\0o\0w\0s\0 \0R\0e\0s\0o\0u\0r\0c\0e\0\r\n\r\nVerification 100% complete.\r\n";
        let cleaned = clean_command_output(raw);
        assert_eq!(cleaned, "Windows Resource\nVerification 100% complete.");
    }

    #[test]
    fn allowlisted_tools_never_contain_destructive_flags() {
        for tool in build_repair_tools() {
            let lower = tool.command_preview.to_lowercase();
            assert!(!lower.contains("/resetbase"));
            if lower.contains("chkdsk") {
                assert!(!lower.contains(" /f ") && !lower.ends_with(" /f"));
                assert!(!lower.contains(" /r ") && !lower.ends_with(" /r"));
            }
        }
    }

    #[test]
    fn detects_brand_bios_hints_and_hardware_warnings() {
        let hp_hint = bios_key_hint_for_manufacturer("HP");
        assert!(hp_hint.contains("F10"));
        assert!(hp_hint.contains("Win+B"));

        let snap = evaluate_hardware_health(
            "HP".to_string(),
            "HP Pavilion Gaming Laptop 15".to_string(),
            "AMI".to_string(),
            "F.68".to_string(),
            Some("2021-01-15".to_string()),
            Some(true),
            true,
            Some(52500),
            Some(28000),
            vec![PhysicalDiskHealthDto {
                friendly_name: "NVMe".to_string(),
                media_type: "SSD".to_string(),
                health_status: "Warning".to_string(),
                operational_status: "Degraded".to_string(),
                size_bytes: 512_000_000_000,
            }],
            1,
            0,
        );
        assert!(snap.battery_health_percent.unwrap() < 60.0);
        assert!(snap.warnings.len() >= 4);
    }

    #[test]
    fn extracts_stop_codes_from_bugcheck_messages() {
        let guides = build_bsod_guides();
        let events = classify_crash_events(&[RawCrashEvent {
            id: "1".to_string(),
            timestamp: "2026-12-16T00:00:00Z".to_string(),
            event_id: 1001,
            provider: "BugCheck".to_string(),
            message: "The bugcheck was: 0x000000a5 (0x00000011, 0x00000008).".to_string(),
        }]);
        let codes = extract_stop_codes_from_events(&events, &guides);
        assert_eq!(codes, vec!["ACPI_BIOS_ERROR".to_string()]);
    }
}
