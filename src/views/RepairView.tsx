import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BatteryCharging,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  FlaskConical,
  FolderOpen,
  HardDrive,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Terminal,
  Wrench,
} from 'lucide-react';

import { ipcClient } from '@/services/ipc';
import { useAppStore } from '@/store/useAppStore';
import type { RepairToolSpec } from '@/types/ipc';
import { formatBytes } from '@/utils/format';

export function RepairView() {
  const runtimeMode = useAppStore((s) => s.runtimeMode);
  const isSynthetic = useAppStore((s) => s.isSyntheticFixtureActive);
  const loadSyntheticFixture = useAppStore((s) => s.loadSyntheticFixture);
  const diagnostics = useAppStore((s) => s.repairDiagnostics);
  const loading = useAppStore((s) => s.repairLoading);
  const error = useAppStore((s) => s.repairError);
  const repairResults = useAppStore((s) => s.repairResults);
  const activeRepairId = useAppStore((s) => s.activeRepairId);
  const loadRepairDiagnostics = useAppStore((s) => s.loadRepairDiagnostics);
  const runRepairAction = useAppStore((s) => s.runRepairAction);

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [pendingTool, setPendingTool] = useState<RepairToolSpec | null>(null);
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [stopCodeQuery, setStopCodeQuery] = useState('');
  const [selectedStopCode, setSelectedStopCode] = useState<string>('ACPI_BIOS_ERROR');

  useEffect(() => {
    if (runtimeMode === 'tauri' || isSynthetic) {
      void loadRepairDiagnostics();
    }
  }, [runtimeMode, isSynthetic, loadRepairDiagnostics]);

  const filteredGuides = useMemo(() => {
    const guides = diagnostics?.bsodGuides ?? [];
    const q = stopCodeQuery.trim().toLowerCase();
    if (!q) return guides;
    return guides.filter(
      (g) =>
        g.codeName.toLowerCase().includes(q) ||
        g.hexCode.toLowerCase().includes(q) ||
        g.title.toLowerCase().includes(q),
    );
  }, [diagnostics, stopCodeQuery]);

  const activeGuide = useMemo(() => {
    const guides = diagnostics?.bsodGuides ?? [];
    return (
      filteredGuides.find((g) => g.codeName === selectedStopCode) ??
      filteredGuides[0] ??
      guides[0] ??
      null
    );
  }, [diagnostics, filteredGuides, selectedStopCode]);

  const handleConfirmRun = async () => {
    if (!pendingTool || !confirmChecked) return;
    const toolId = pendingTool.id;
    setPendingTool(null);
    setConfirmChecked(false);
    await runRepairAction(toolId, true);
  };

  return (
    <div className="p-6 space-y-5 max-w-6xl mx-auto">
      <div className="surface-card rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg surface-recessed flex items-center justify-center shrink-0">
            <Wrench className="w-4 h-4 text-blue-500" />
          </div>
          <div>
            <h1 className="text-sm font-semibold text-slate-900 dark:text-white">
              System Repair &amp; Crash Diagnostics
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Perbaiki file sistem Windows yang korup setelah BSOD, mati mendadak, atau layar &ldquo;Scanning and repairing drive&rdquo; menggunakan alat resmi Microsoft.
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={loading || (runtimeMode === 'browser-preview' && !isSynthetic)}
          onClick={() => void loadRepairDiagnostics()}
          className="shrink-0 inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium surface-recessed hover:opacity-80 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Diagnostics
        </button>
      </div>

      {runtimeMode === 'browser-preview' && !isSynthetic && (
        <div className="surface-card rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-sm font-semibold text-slate-900 dark:text-white">Preview Mode</div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Pembacaan Event Log &amp; eksekusi DISM / SFC / CHKDSK berjalan di aplikasi desktop AeroDisk. Muat sample dataset untuk melihat preview System Repair.
            </p>
          </div>
          <button
            type="button"
            onClick={loadSyntheticFixture}
            className="shrink-0 inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
          >
            <FlaskConical className="w-3.5 h-3.5" />
            Load Sample Dataset
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {diagnostics && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="surface-card rounded-xl p-3.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">BSOD (30d)</div>
              <div className="text-xl font-semibold tabular-nums text-red-600 dark:text-red-400 mt-1">
                {diagnostics.bsodCount30d}
              </div>
            </div>
            <div className="surface-card rounded-xl p-3.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Mati Mendadak (KP 41)</div>
              <div className="text-xl font-semibold tabular-nums text-amber-600 dark:text-amber-400 mt-1">
                {diagnostics.unexpectedShutdownCount30d}
              </div>
            </div>
            <div className="surface-card rounded-xl p-3.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Error Disk / NTFS</div>
              <div className="text-xl font-semibold tabular-nums text-orange-600 dark:text-orange-400 mt-1">
                {diagnostics.diskErrorCount30d}
              </div>
            </div>
            <div className="surface-card rounded-xl p-3.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Minidump Files</div>
              <div className="text-xl font-semibold tabular-nums text-slate-900 dark:text-white mt-1">
                {diagnostics.minidumps.length}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3.5 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <div>
              <div className="font-semibold">{diagnostics.recommendationTitle}</div>
              <div className="mt-0.5">{diagnostics.recommendationDetail}</div>
            </div>
          </div>

          <section className="surface-card rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold flex items-center gap-2 text-slate-900 dark:text-white">
                <Cpu className="w-4 h-4 text-emerald-500" />
                Firmware, Battery &amp; Disk Health Pre-Check
              </h2>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                {diagnostics.hardwareHealth.manufacturer} {diagnostics.hardwareHealth.model}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="surface-recessed rounded-lg p-3 space-y-1">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">BIOS / UEFI Firmware</div>
                <div className="font-semibold text-slate-900 dark:text-white">
                  {diagnostics.hardwareHealth.biosVersion} ({diagnostics.hardwareHealth.biosReleaseDate ?? 'N/A'})
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Shortcut: {diagnostics.hardwareHealth.biosKeyHint}
                </div>
              </div>

              <div className="surface-recessed rounded-lg p-3 space-y-1">
                <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                  <BatteryCharging className="w-3.5 h-3.5" /> Battery &amp; Fast Startup
                </div>
                <div className="font-semibold text-slate-900 dark:text-white">
                  {diagnostics.hardwareHealth.batteryPresent
                    ? `Battery Health: ${diagnostics.hardwareHealth.batteryHealthPercent ?? '?'}%`
                    : 'Desktop (No Battery)'}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Fast Startup:{' '}
                  {diagnostics.hardwareHealth.fastStartupEnabled === null
                    ? 'Unknown'
                    : diagnostics.hardwareHealth.fastStartupEnabled
                      ? 'Active'
                      : 'Disabled'}
                </div>
              </div>

              <div className="surface-recessed rounded-lg p-3 space-y-1">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Physical Disk Health</div>
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {diagnostics.hardwareHealth.disks.map((d, idx) => (
                    <span
                      key={idx}
                      className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                        d.healthStatus.toLowerCase() === 'healthy'
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-red-500/15 text-red-700 dark:text-red-300'
                      }`}
                    >
                      {d.friendlyName}: {d.healthStatus}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {diagnostics.hardwareHealth.warnings.length > 0 && (
              <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 p-3 text-xs space-y-1 text-amber-900 dark:text-amber-200">
                <div className="font-semibold">Peringatan Dini Hardware / Firmware:</div>
                <ul className="list-disc pl-4 space-y-0.5">
                  {diagnostics.hardwareHealth.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          <section className="surface-card rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  BSOD Stop Code Decoder (Offline)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Cek apakah kode Blue Screen berasal dari Windows/driver atau level BIOS/hardware.
                </p>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={stopCodeQuery}
                  onChange={(e) => setStopCodeQuery(e.target.value)}
                  placeholder="Cari Stop Code (0xA5, ACPI...)"
                  className="pl-8 pr-3 py-1.5 rounded-lg text-xs surface-recessed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {filteredGuides.map((g) => {
                const isDetected = diagnostics.detectedStopCodes.includes(g.codeName);
                const isSelected = activeGuide?.codeName === g.codeName;
                return (
                  <button
                    key={g.codeName}
                    type="button"
                    onClick={() => setSelectedStopCode(g.codeName)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-mono cursor-pointer transition-colors ${
                      isSelected
                        ? 'aero-accent-btn font-semibold'
                        : 'surface-recessed text-slate-700 dark:text-slate-300 hover:opacity-80'
                    }`}
                  >
                    {g.codeName} ({g.hexCode}){isDetected ? ' • Detected' : ''}
                  </button>
                );
              })}
            </div>

            {activeGuide && (
              <div className="surface-recessed rounded-lg p-3.5 space-y-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-sm text-slate-900 dark:text-white">
                    {activeGuide.title}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                      activeGuide.canAeroDiskFix
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                    }`}
                  >
                    {activeGuide.canAeroDiskFix
                      ? 'Bisa dibantu perbaikan dari Windows'
                      : 'Butuh langkah BIOS / Hardware'}
                  </span>
                </div>
                <p className="text-slate-700 dark:text-slate-300">{activeGuide.summary}</p>
                <div>
                  <span className="font-semibold text-slate-900 dark:text-white">Langkah Penanganan:</span>
                  <ol className="list-decimal pl-4 mt-1 space-y-0.5 text-slate-700 dark:text-slate-300">
                    {activeGuide.steps.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ol>
                </div>
              </div>
            )}
          </section>

          <div className="surface-card rounded-xl p-4 space-y-2">
            <div className="text-xs font-semibold text-slate-900 dark:text-white">
              Urutan Perbaikan Resmi Microsoft (Data Pribadi 100% Aman)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              <div className="surface-recessed rounded-lg p-2.5">
                <span className="font-semibold text-blue-600 dark:text-blue-400">1. DISM Check / RestoreHealth</span>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Perbaiki gudang file sistem (WinSxS) agar SFC punya sumber yang sehat.
                </p>
              </div>
              <div className="surface-recessed rounded-lg p-2.5">
                <span className="font-semibold text-blue-600 dark:text-blue-400">2. sfc /scannow</span>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Pindai &amp; ganti file System32 yang rusak akibat BSOD atau restart mendadak.
                </p>
              </div>
              <div className="surface-recessed rounded-lg p-2.5">
                <span className="font-semibold text-blue-600 dark:text-blue-400">3. chkdsk C: /scan</span>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Cek struktur NTFS secara online tanpa memaksa restart atau layar repairing disk.
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-3">
            {diagnostics.tools.map((tool) => {
              const isExpanded = expandedId === tool.id;
              const isRecommended = diagnostics.recommendedToolIds.includes(tool.id);
              const result = repairResults[tool.id];
              const isRunning = activeRepairId === tool.id;

              return (
                <div key={tool.id} className="surface-card rounded-xl p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-white">
                          {tool.title}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                            tool.mode === 'readOnly'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                          }`}
                        >
                          {tool.mode === 'readOnly' ? 'Read-Only' : 'Safe Repair'}
                        </span>
                        {isRecommended && (
                          <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-500/15 text-amber-800 dark:text-amber-300">
                            Recommended
                          </span>
                        )}
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          • {tool.estimatedDuration}
                        </span>
                        {tool.requiresRestart && (
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            • Restart Required
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{tool.subtitle}</p>
                      <div className="text-[11px] font-mono text-slate-600 dark:text-slate-300 pt-0.5">
                        $ {tool.commandPreview}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isRunning || activeRepairId !== null}
                      onClick={() => {
                        setPendingTool(tool);
                        setConfirmChecked(false);
                      }}
                      className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold aero-accent-btn cursor-pointer disabled:opacity-45"
                    >
                      <Play className="w-3.5 h-3.5" />
                      {isRunning ? 'Running...' : 'Run Tool'}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : tool.id)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    Penjelasan &amp; Kapan Dipakai
                  </button>

                  {isExpanded && (
                    <div className="surface-recessed rounded-lg p-3.5 space-y-1.5 text-xs">
                      <div>
                        <span className="font-semibold text-slate-900 dark:text-white">Cara kerja: </span>
                        <span className="text-slate-700 dark:text-slate-300">{tool.whatItDoes}</span>
                      </div>
                      <div>
                        <span className="font-semibold text-slate-900 dark:text-white">Kapan dipakai: </span>
                        <span className="text-slate-700 dark:text-slate-300">{tool.whenToUse}</span>
                      </div>
                      <ul className="list-disc pl-4 text-slate-600 dark:text-slate-300">
                        {tool.safetyNotes.map((n, i) => (
                          <li key={i}>{n}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {result && (
                    <div className="surface-recessed rounded-lg p-3 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold flex items-center gap-1.5 text-slate-900 dark:text-white">
                          <CheckCircle2
                            className={`w-4 h-4 ${result.succeeded ? 'text-emerald-500' : 'text-amber-500'}`}
                          />
                          {result.summary}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          Exit {result.exitCode} • {result.durationMs} ms
                        </span>
                      </div>
                      {result.outputLog && (
                        <pre className="p-2.5 rounded bg-black/80 text-slate-200 font-mono text-[11px] max-h-48 overflow-y-auto whitespace-pre-wrap">
                          {result.outputLog}
                        </pre>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section className="surface-card rounded-xl p-4 space-y-3">
              <h2 className="text-sm font-semibold flex items-center gap-2 text-slate-900 dark:text-white">
                <HardDrive className="w-4 h-4 text-amber-500" />
                Riwayat Crash &amp; Disk Event (30 Hari)
              </h2>
              {diagnostics.recentEvents.length === 0 ? (
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Tidak ada event BSOD, Kernel-Power 41, atau error NTFS dalam 30 hari terakhir.
                </div>
              ) : (
                <div className="space-y-2">
                  {diagnostics.recentEvents.map((ev) => (
                    <div key={ev.id} className="surface-recessed rounded-lg p-3 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 dark:text-white">{ev.title}</span>
                        <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                          {ev.timestamp.slice(0, 19).replace('T', ' ')}
                        </span>
                      </div>
                      <div className="text-slate-600 dark:text-slate-300">{ev.explanation}</div>
                      <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 break-all">
                        {ev.message}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="surface-card rounded-xl p-4 space-y-3">
              <h2 className="text-sm font-semibold flex items-center gap-2 text-slate-900 dark:text-white">
                <Terminal className="w-4 h-4 text-blue-500" />
                Windows Minidump Files (C:\Windows\Minidump)
              </h2>
              {diagnostics.minidumps.length === 0 ? (
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Tidak ditemukan file minidump (.dmp).
                </div>
              ) : (
                <div className="space-y-2">
                  {diagnostics.minidumps.map((d) => (
                    <div
                      key={d.path}
                      className="surface-recessed rounded-lg p-3 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-mono font-semibold text-slate-900 dark:text-white truncate">
                          {d.fileName}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {formatBytes(d.sizeBytes)} • {d.modifiedAt.slice(0, 19).replace('T', ' ')}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void ipcClient.revealSecurityPath(d.path)}
                        className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] surface-card hover:opacity-80 cursor-pointer"
                      >
                        <FolderOpen className="w-3 h-3" />
                        Open
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      )}

      {pendingTool && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
        >
          <div className="surface-card rounded-2xl max-w-lg w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-blue-500 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Konfirmasi Jalankan: {pendingTool.title}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {pendingTool.whatItDoes}
                </p>
              </div>
            </div>

            <div className="surface-recessed rounded-lg p-3 text-xs font-mono space-y-1">
              <div>Command : {pendingTool.commandPreview}</div>
              <div>Estimasi: {pendingTool.estimatedDuration}</div>
            </div>

            {pendingTool.id === 'repair.reboot_to_uefi' && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-2.5 text-xs text-red-700 dark:text-red-300">
                Simpan semua pekerjaan Anda! PC akan restart dalam 5 detik langsung masuk ke menu BIOS/UEFI.
              </div>
            )}

            <label className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={confirmChecked}
                onChange={(e) => setConfirmChecked(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                Saya paham proses ini memakan waktu beberapa menit, membutuhkan UAC Administrator, dan tidak menghapus data pribadi.
              </span>
            </label>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingTool(null)}
                className="px-3.5 py-1.5 rounded-lg text-xs font-medium surface-recessed cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!confirmChecked}
                onClick={() => void handleConfirmRun()}
                className="px-4 py-1.5 rounded-lg text-xs font-semibold aero-accent-btn cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                Confirm &amp; Run
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
