import {
  AlertCircle,
  ArrowRight,
  FlaskConical,
  FolderOpen,
  HardDrive,
  Play,
  Square,
} from 'lucide-react';

import { TreemapChart } from '@/components/TreemapChart';
import { VolumeAccountingCard } from '@/components/VolumeAccountingCard';
import { useAppStore } from '@/store/useAppStore';
import { formatBytes, formatCount, formatDurationMs, formatPercent } from '@/utils/format';

export function OverviewView() {
  const runtimeMode = useAppStore((s) => s.runtimeMode);
  const isSynthetic = useAppStore((s) => s.isSyntheticFixtureActive);
  const drives = useAppStore((s) => s.drives);
  const selectedDriveId = useAppStore((s) => s.selectedDriveId);
  const customTargetPath = useAppStore((s) => s.customTargetPath);
  const scanStatus = useAppStore((s) => s.scanStatus);
  const scanProgress = useAppStore((s) => s.scanProgress);
  const scanSummary = useAppStore((s) => s.scanSummary);
  const scanError = useAppStore((s) => s.scanError);
  const treemapNodes = useAppStore((s) => s.treemapNodes);
  const largestFolders = useAppStore((s) => s.largestFolders);
  const detectionReport = useAppStore((s) => s.detectionReport);

  const selectDrive = useAppStore((s) => s.selectDrive);
  const setCustomTargetPath = useAppStore((s) => s.setCustomTargetPath);
  const pickTargetDirectory = useAppStore((s) => s.pickTargetDirectory);
  const startScan = useAppStore((s) => s.startScan);
  const cancelScan = useAppStore((s) => s.cancelScan);
  const loadSyntheticFixture = useAppStore((s) => s.loadSyntheticFixture);
  const navigateToNode = useAppStore((s) => s.navigateToNode);
  const setActiveSection = useAppStore((s) => s.setActiveSection);

  const handleDrillDown = async (nodeId: number) => {
    await navigateToNode(nodeId);
    setActiveSection('explorer');
  };

  const canBeFreedBytes =
    detectionReport?.findings
      .filter((f) => f.cleanupEligible && f.safetyLevel !== 'protected')
      .reduce((sum, f) => sum + f.allocatedBytes, 0) ?? 0;

  const maxFolderBytes = largestFolders[0]?.allocatedBytes ?? 1;

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-white">
            Storage Overview
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            See what takes up space on your drives and what can be safely cleaned.
          </p>
        </div>
      </div>

      {runtimeMode === 'browser-preview' && !isSynthetic && (
        <div className="surface-card rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-sm font-semibold text-slate-900 dark:text-white">
              Preview Mode
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 max-w-2xl">
              Live drive scanning runs in the AeroDisk desktop app. Load a sample dataset to
              preview the treemap, explorer, and cleanup tools.
            </p>
          </div>
          <button
            type="button"
            onClick={loadSyntheticFixture}
            className="shrink-0 inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            <FlaskConical className="w-3.5 h-3.5" />
            Load Sample Dataset
          </button>
        </div>
      )}

      {/* Drive Cards */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Drives
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {drives.length} {drives.length === 1 ? 'drive' : 'drives'}
          </span>
        </div>

        {drives.length === 0 ? (
          <div className="surface-card rounded-xl p-8 text-center text-xs text-slate-500 dark:text-slate-400">
            No drives detected in browser preview.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {drives.map((d) => {
              const usedPct = d.totalBytes > 0 ? (d.usedBytes / d.totalBytes) * 100 : 0;
              const selected = selectedDriveId === d.id;
              const barColor =
                usedPct > 90
                  ? 'bg-red-500'
                  : usedPct > 75
                    ? 'bg-amber-500'
                    : 'bg-blue-600 dark:bg-blue-500';
              return (
                <div
                  key={d.id}
                  onClick={() => selectDrive(d.id)}
                  className={`surface-card rounded-xl p-4 transition-all cursor-pointer ${
                    selected
                      ? 'ring-2 ring-blue-600/80 dark:ring-blue-500/80'
                      : 'hover:border-slate-300 dark:hover:border-white/[0.15]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg surface-recessed flex items-center justify-center shrink-0">
                        <HardDrive className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold truncate text-slate-900 dark:text-white">
                          {d.label}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                          {d.mountPoint} · {d.filesystem}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={runtimeMode !== 'tauri' || scanStatus === 'running'}
                      onClick={(e) => {
                        e.stopPropagation();
                        selectDrive(d.id);
                        void startScan(d.mountPoint);
                      }}
                      className="px-2.5 py-1 rounded-md text-xs font-medium bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white transition-colors cursor-pointer shrink-0"
                    >
                      Scan
                    </button>
                  </div>

                  <div className="mt-4">
                    <div className="flex items-baseline justify-between">
                      <span className="text-lg font-semibold tracking-tight tabular-nums text-slate-900 dark:text-white">
                        {formatBytes(d.freeBytes)} free
                      </span>
                      <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
                        of {formatBytes(d.totalBytes)}
                      </span>
                    </div>
                    <div className="mt-2 h-2 w-full rounded-full bg-slate-200/80 dark:bg-white/[0.06] overflow-hidden">
                      <div
                        style={{ width: `${Math.min(100, usedPct)}%` }}
                        className={`h-full rounded-full ${barColor}`}
                      />
                    </div>
                    <div className="mt-1.5 text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                      {Math.round(usedPct)}% used ({formatBytes(d.usedBytes)})
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Compact Custom Folder Row */}
      <section className="surface-card rounded-xl px-4 py-3 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400 shrink-0">
          Or scan a specific folder:
        </span>
        <div className="flex-1 flex items-center gap-2">
          <input
            type="text"
            value={customTargetPath}
            onChange={(e) => setCustomTargetPath(e.target.value)}
            placeholder="e.g. C:\Users"
            aria-label="Scan target path"
            className="flex-1 h-8 px-3 rounded-lg surface-recessed text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-2 focus:outline-blue-600"
          />
          {runtimeMode === 'tauri' && (
            <button
              type="button"
              onClick={pickTargetDirectory}
              className="h-8 px-3 rounded-lg border border-slate-900/[0.1] dark:border-white/[0.1] text-xs font-medium hover:bg-slate-100 dark:hover:bg-white/[0.06] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Browse
            </button>
          )}
        </div>

        {scanStatus === 'running' ? (
          <button
            type="button"
            onClick={cancelScan}
            className="h-8 px-3.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Square className="w-3.5 h-3.5" />
            Cancel
          </button>
        ) : (
          <button
            type="button"
            onClick={() => startScan()}
            disabled={runtimeMode !== 'tauri' || !customTargetPath.trim()}
            className="h-8 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            Scan Folder
          </button>
        )}
      </section>

      {scanError && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{scanError}</span>
        </div>
      )}

      {scanStatus === 'running' && scanProgress && (
        <section className="surface-card rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="text-blue-600 dark:text-blue-400">Scanning drive…</span>
            <span className="tabular-nums text-slate-500">{formatDurationMs(scanProgress.elapsedMs)}</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-white/[0.06] overflow-hidden">
            <div className="h-full w-1/3 bg-blue-600 dark:bg-blue-500 rounded-full animate-pulse" />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs tabular-nums text-slate-600 dark:text-slate-300">
            <div>
              Files: <strong>{formatCount(scanProgress.filesScanned)}</strong>
            </div>
            <div>
              Folders: <strong>{formatCount(scanProgress.dirsScanned)}</strong>
            </div>
            <div>
              Size: <strong>{formatBytes(scanProgress.allocatedBytes)}</strong>
            </div>
          </div>
          <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {scanProgress.currentPath}
          </div>
        </section>
      )}

      {scanSummary && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
            <div className="surface-card rounded-xl p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Space Scanned</div>
              <div className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums text-slate-900 dark:text-white">
                {formatBytes(scanSummary.totalAllocatedBytes)}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setActiveSection('cleanup')}
              className="surface-card rounded-xl p-4 text-left hover:border-blue-500/40 transition-colors cursor-pointer group"
            >
              <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between">
                <span>Can Be Freed</span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-500 transition-colors" />
              </div>
              <div className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums text-emerald-600 dark:text-emerald-400">
                {formatBytes(canBeFreedBytes)}
              </div>
            </button>

            <div className="surface-card rounded-xl p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Files &amp; Folders</div>
              <div className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums text-slate-900 dark:text-white">
                {formatCount(scanSummary.totalFiles)}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                in {formatCount(scanSummary.totalDirs)} folders
              </div>
            </div>

            <div className="surface-card rounded-xl p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Scan Time</div>
              <div className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums text-slate-900 dark:text-white">
                {formatDurationMs(scanSummary.durationMs)}
              </div>
            </div>
          </div>

          <VolumeAccountingCard accounting={scanSummary.volumeAccounting} />

          <section className="surface-card rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Storage Map</h3>
              <button
                type="button"
                onClick={() => setActiveSection('explorer')}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                Open Explorer
              </button>
            </div>
            <TreemapChart items={treemapNodes} onDrillDown={handleDrillDown} />
          </section>

          <section className="surface-card rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Largest Folders</h3>
            <div className="space-y-1.5">
              {largestFolders.slice(0, 8).map((folder) => {
                const pct = Math.max(2, (folder.allocatedBytes / Math.max(maxFolderBytes, 1)) * 100);
                return (
                  <button
                    key={folder.id}
                    type="button"
                    onClick={() => handleDrillDown(folder.id)}
                    className="relative w-full py-2 px-3 rounded-lg flex items-center justify-between gap-4 text-left hover:bg-slate-100/80 dark:hover:bg-white/[0.04] transition-colors cursor-pointer overflow-hidden"
                  >
                    <div
                      style={{ width: `${pct}%` }}
                      className="absolute inset-y-0 left-0 bg-blue-500/[0.06] dark:bg-blue-400/[0.07] pointer-events-none"
                    />
                    <div className="relative min-w-0">
                      <div className="text-xs font-medium truncate text-slate-900 dark:text-slate-100">
                        {folder.name}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                        {folder.path}
                      </div>
                    </div>
                    <div className="relative text-right shrink-0 tabular-nums">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {formatBytes(folder.allocatedBytes)}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {formatPercent(folder.percentOfVolume)}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
