import { History, ShieldCheck, Trash2 } from 'lucide-react';

import { useAppStore } from '@/store/useAppStore';
import { formatBytes, formatCount, formatDurationMs, formatIsoTimestamp } from '@/utils/format';

export function HistoryView() {
  const runtimeMode = useAppStore((s) => s.runtimeMode);
  const scanHistory = useAppStore((s) => s.scanHistory);
  const auditLogs = useAppStore((s) => s.auditLogs);
  const deleteScanHistoryEntry = useAppStore((s) => s.deleteScanHistoryEntry);

  return (
    <div className="p-6 space-y-6 max-w-5xl mx-auto">
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold flex items-center gap-2 text-slate-900 dark:text-white">
            <History className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            Riwayat Scan
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {runtimeMode === 'tauri' ? 'Tersimpan lokal (SQLite)' : 'Khusus sesi ini'}
          </span>
        </div>

        {scanHistory.length === 0 ? (
          <div className="surface-card rounded-xl p-8 text-center text-xs text-slate-500 dark:text-slate-400">
            Belum ada riwayat scan.
          </div>
        ) : (
          <div className="surface-card rounded-xl divide-y divide-slate-900/[0.06] dark:divide-white/[0.06]">
            {scanHistory.map((h) => (
              <div key={h.scanId} className="p-4 flex items-center justify-between gap-4 text-xs">
                <div className="min-w-0">
                  <div className="font-mono font-semibold truncate text-slate-900 dark:text-slate-100">
                    {h.rootPath}
                  </div>
                  <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                    {formatIsoTimestamp(h.startedAt)} · {formatDurationMs(h.durationMs)} ·{' '}
                    {h.dataOrigin === 'syntheticFixture' ? 'Data Contoh' : 'Scan Drive'}
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right tabular-nums">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {formatBytes(h.totalAllocatedBytes)}
                    </div>
                    <div className="text-slate-500 dark:text-slate-400">
                      {formatCount(h.totalFiles)} file
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteScanHistoryEntry(h.scanId)}
                    aria-label={`Hapus riwayat scan untuk ${h.rootPath}`}
                    className="p-1.5 rounded-md text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold flex items-center gap-2 text-slate-900 dark:text-white">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            Log Audit Pembersihan
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {auditLogs.length} catatan
          </span>
        </div>

        {auditLogs.length === 0 ? (
          <div className="surface-card rounded-xl p-8 text-center text-xs text-slate-500 dark:text-slate-400">
            Belum ada riwayat pembersihan.
          </div>
        ) : (
          <div className="surface-card rounded-xl divide-y divide-slate-900/[0.06] dark:divide-white/[0.06]">
            {auditLogs.map((log) => (
              <div key={log.auditId} className="p-4 flex items-center justify-between gap-4 text-xs">
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    {log.mode === 'recycleBin' ? 'Recycle Bin' : 'Hapus Permanen'} — {log.summary}
                  </div>
                  <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                    {formatIsoTimestamp(log.executedAt)}
                  </div>
                </div>
                <div className="text-right tabular-nums shrink-0 font-semibold">
                  {log.mode === 'recycleBin' ? (
                    <span className="text-amber-600 dark:text-amber-400">
                      {formatBytes(log.movedToRecycleBytes ?? 0)} ke Recycle Bin
                    </span>
                  ) : (
                    <span className="text-emerald-600 dark:text-emerald-400">
                      {formatBytes(log.verifiedReclaimedBytes)} kembali
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
