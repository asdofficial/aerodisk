import { useState } from 'react';
import {
  CheckCircle2,
  Code2,
  Cpu,
  FileArchive,
  HardDrive,
  Lock,
  Monitor,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';

import { useAppStore } from '@/store/useAppStore';
import type { CleanupMode, SafetyLevel, StorageCategory } from '@/types/ipc';
import { formatBytes, formatCount } from '@/utils/format';
import { formatSafetyLabel } from '@/utils/labels';

const BADGE_STYLE: Record<SafetyLevel, string> = {
  lowRisk: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  reviewRequired: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  highImpact: 'bg-orange-500/15 text-orange-800 dark:text-orange-300',
  protected: 'bg-red-500/15 text-red-700 dark:text-red-300',
};

const CATEGORY_ICON: Record<StorageCategory, typeof Monitor> = {
  windows: Monitor,
  development: Code2,
  aiCreative: Cpu,
  mobileVirtualization: HardDrive,
  generalStorage: FileArchive,
};

export function CleanupView() {
  const runtimeMode = useAppStore((s) => s.runtimeMode);
  const detectionReport = useAppStore((s) => s.detectionReport);
  const cleanupPlan = useAppStore((s) => s.cleanupPlan);
  const cleanupReport = useAppStore((s) => s.cleanupReport);
  const createCleanupPlan = useAppStore((s) => s.createCleanupPlan);
  const executeCleanupPlan = useAppStore((s) => s.executeCleanupPlan);
  const clearCleanupState = useAppStore((s) => s.clearCleanupState);

  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [mode, setMode] = useState<CleanupMode>('recycleBin');
  const [confirmText, setConfirmText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const toggleId = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const selectedBytes =
    detectionReport?.findings
      .filter((f) => selectedIds.includes(f.nodeId))
      .reduce((sum, f) => sum + f.allocatedBytes, 0) ?? 0;

  const handlePreview = async () => {
    setErrorMsg(null);
    try {
      await createCleanupPlan(selectedIds, mode);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat rencana pembersihan');
    }
  };

  const handleExecute = async () => {
    if (!cleanupPlan) return;
    setErrorMsg(null);
    const isPerm = cleanupPlan.mode === 'permanentDelete';
    if (isPerm && confirmText.trim().toUpperCase() !== 'DELETE') {
      setErrorMsg('Ketik DELETE untuk mengonfirmasi hapus permanen.');
      return;
    }
    try {
      await executeCleanupPlan(true, isPerm);
      setSelectedIds([]);
      setConfirmText('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menjalankan pembersihan');
    }
  };

  return (
    <div className="p-6 space-y-5 max-w-6xl mx-auto">
      <div className="surface-card rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg surface-recessed flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Pembersihan Aman
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Tidak ada item yang dipilih otomatis, dan folder sistem yang dilindungi tidak bisa dihapus.
            </p>
          </div>
        </div>
        <div className="text-left sm:text-right shrink-0">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Dipilih untuk dibersihkan</div>
          <div className="text-xl font-semibold tracking-tight tabular-nums text-slate-900 dark:text-white">
            {formatBytes(selectedBytes)}
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-xs text-red-700 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {cleanupReport && (
        <section className="surface-card rounded-xl p-4 border-emerald-500/30 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold flex items-center gap-2 text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4" />
              Pembersihan Selesai
            </h3>
            <button
              type="button"
              onClick={clearCleanupState}
              className="text-xs font-medium hover:underline cursor-pointer"
            >
              Tutup
            </button>
          </div>
          <div className="text-xs tabular-nums text-slate-700 dark:text-slate-300">
            Berhasil: <strong>{cleanupReport.succeededCount}</strong> · Dilewati:{' '}
            <strong>{cleanupReport.skippedCount}</strong> · Gagal:{' '}
            <strong>{cleanupReport.failedCount}</strong> ·{' '}
            {cleanupReport.mode === 'recycleBin' ? (
              <>
                Dipindah ke Recycle Bin:{' '}
                <strong>{formatBytes(cleanupReport.movedToRecycleBytes)}</strong> (Ruang kembali:{' '}
                <strong>{formatBytes(cleanupReport.verifiedReclaimedBytes)}</strong>)
              </>
            ) : (
              <>
                Ruang kembali: <strong>{formatBytes(cleanupReport.verifiedReclaimedBytes)}</strong>
              </>
            )}
          </div>
          {cleanupReport.recycleBinNote && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {cleanupReport.recycleBinNote}
            </p>
          )}
        </section>
      )}

      {cleanupPlan && (
        <section className="surface-card rounded-xl p-5 border-amber-500/35 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold flex items-center gap-2 text-slate-900 dark:text-white">
              <ShieldAlert className="w-4 h-4 text-amber-500" />
              Tinjau Rencana ({cleanupPlan.eligibleCount} siap, {cleanupPlan.blockedCount} dilindungi)
            </h3>
            <span className="text-xs font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
              Estimasi: {formatBytes(cleanupPlan.estimatedReclaimableBytes)}
            </span>
          </div>

          <div className="divide-y divide-slate-900/[0.06] dark:divide-white/[0.06] max-h-60 overflow-y-auto">
            {cleanupPlan.items.map((item) => (
              <div key={item.nodeId} className="py-2.5 text-xs flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="font-mono truncate text-slate-900 dark:text-slate-100">
                    {item.path}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {item.eligible ? item.consequences : item.blockReason}
                  </div>
                </div>
                <span className="tabular-nums font-semibold shrink-0">
                  {formatBytes(item.estimatedBytes)}
                </span>
              </div>
            ))}
          </div>

          {cleanupPlan.mode === 'permanentDelete' && (
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-red-600 dark:text-red-400 block">
                Ketik DELETE untuk mengonfirmasi hapus permanen.
              </label>
              <input
                type="text"
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder="DELETE"
                className="h-8 px-3 rounded-lg surface-recessed border-red-500/40 text-xs font-mono"
              />
            </div>
          )}

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleExecute}
              disabled={cleanupPlan.eligibleCount === 0}
              className="px-4 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white text-xs font-semibold cursor-pointer"
            >
              Konfirmasi &amp; Jalankan
            </button>
            <button
              type="button"
              onClick={clearCleanupState}
              className="px-3.5 py-1.5 rounded-lg border border-slate-900/[0.1] dark:border-white/[0.1] text-xs font-medium cursor-pointer"
            >
              Batal
            </button>
          </div>
        </section>
      )}

      <section className="surface-card rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Saran Pembersihan
          </h3>
          <div className="flex items-center gap-2.5">
            <div className="inline-flex rounded-lg p-1 surface-recessed">
              <button
                type="button"
                onClick={() => setMode('recycleBin')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                  mode === 'recycleBin'
                    ? 'bg-white dark:bg-[#1C2330] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Recycle Bin
              </button>
              <button
                type="button"
                onClick={() => setMode('permanentDelete')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                  mode === 'permanentDelete'
                    ? 'bg-white dark:bg-[#1C2330] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Hapus Permanen
              </button>
            </div>
            <button
              type="button"
              onClick={handlePreview}
              disabled={runtimeMode !== 'tauri' || selectedIds.length === 0}
              className="h-8 px-3.5 rounded-lg aero-accent-btn disabled:bg-slate-200 disabled:text-slate-500 dark:disabled:bg-white/[0.07] dark:disabled:text-slate-400 disabled:cursor-not-allowed text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Pratinjau ({selectedIds.length})
            </button>
          </div>
        </div>

        {!detectionReport || detectionReport.findings.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
            Jalankan scan drive untuk menemukan saran pembersihan yang aman.
          </div>
        ) : (
          <div className="divide-y divide-slate-900/[0.06] dark:divide-white/[0.06]">
            {detectionReport.findings.map((f) => {
              const locked = !f.cleanupEligible || f.safetyLevel === 'protected';
              const CatIcon = CATEGORY_ICON[f.category] ?? FileArchive;
              return (
                <div key={`${f.ruleId}-${f.nodeId}`} className="py-3.5 flex items-start justify-between gap-4 text-xs">
                  <div className="flex items-start gap-3 min-w-0">
                    <input
                      type="checkbox"
                      disabled={locked}
                      checked={selectedIds.includes(f.nodeId)}
                      onChange={() => toggleId(f.nodeId)}
                      aria-label={`Pilih ${f.displayName}`}
                      className="mt-1 h-4 w-4 rounded accent-blue-600 cursor-pointer disabled:cursor-not-allowed"
                    />
                    <div className="w-7 h-7 rounded-md surface-recessed flex items-center justify-center shrink-0 mt-0.5">
                      <CatIcon className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {f.displayName}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${BADGE_STYLE[f.safetyLevel]}`}>
                          {formatSafetyLabel(f.safetyLevel)}
                        </span>
                        {locked && <Lock className="w-3 h-3 text-red-500" />}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {f.path}
                      </div>
                      <div className="text-slate-600 dark:text-slate-400">{f.explanation}</div>
                    </div>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {formatBytes(f.allocatedBytes)}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {formatCount(f.fileCount)} file
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
