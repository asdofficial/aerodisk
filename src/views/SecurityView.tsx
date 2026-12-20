import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  FlaskConical,
  FolderOpen,
  Radar,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';

import { ipcClient } from '@/services/ipc';
import { useAppStore } from '@/store/useAppStore';
import type { SecurityRiskLevel } from '@/types/ipc';
import { formatBytes } from '@/utils/format';

const RISK_STYLE: Record<SecurityRiskLevel, string> = {
  high: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30',
  medium: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30',
  review: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
  safe: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
};

const RISK_LABEL: Record<SecurityRiskLevel, string> = {
  high: 'High Risk',
  medium: 'Medium Risk',
  review: 'Review',
  safe: 'Normal',
};

export function SecurityView() {
  const runtimeMode = useAppStore((s) => s.runtimeMode);
  const isSynthetic = useAppStore((s) => s.isSyntheticFixtureActive);
  const loadSyntheticFixture = useAppStore((s) => s.loadSyntheticFixture);
  const securityReport = useAppStore((s) => s.securityReport);
  const securityLoading = useAppStore((s) => s.securityLoading);
  const securityError = useAppStore((s) => s.securityError);
  const runSecurityAudit = useAppStore((s) => s.runSecurityAudit);
  const defenderScanResults = useAppStore((s) => s.defenderScanResults);
  const scanFileWithDefender = useAppStore((s) => s.scanFileWithDefender);
  const showToast = useAppStore((s) => s.showToast);

  const [tab, setTab] = useState<'processes' | 'persistence'>('processes');
  const [filter, setFilter] = useState<'all' | 'flagged' | 'high'>('flagged');
  const [search, setSearch] = useState('');

  const filteredProcesses = useMemo(() => {
    const list = securityReport?.processes ?? [];
    const q = search.trim().toLowerCase();
    return list.filter((p) => {
      if (filter === 'flagged' && p.riskLevel === 'safe') return false;
      if (filter === 'high' && p.riskLevel !== 'high') return false;
      if (q) {
        const hay = `${p.name} ${p.path ?? ''} ${p.commandLine ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [securityReport, filter, search]);

  const filteredPersistence = useMemo(() => {
    const list = securityReport?.persistence ?? [];
    const q = search.trim().toLowerCase();
    return list.filter((p) => {
      if (filter === 'flagged' && p.riskLevel === 'safe') return false;
      if (filter === 'high' && p.riskLevel !== 'high') return false;
      if (q) {
        const hay = `${p.name} ${p.source} ${p.command}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [securityReport, filter, search]);

  const handleCopySha = async (sha: string) => {
    try {
      await navigator.clipboard.writeText(sha);
      showToast('SHA-256 disalin ke clipboard');
    } catch {
      showToast('Gagal menyalin SHA-256');
    }
  };

  return (
    <div className="p-6 space-y-5 max-w-7xl mx-auto">
      <div className="surface-card rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg surface-recessed flex items-center justify-center shrink-0">
            <Radar className="w-4 h-4 text-emerald-500" />
          </div>
          <div>
            <h1 className="text-sm font-semibold text-slate-900 dark:text-white">
              Security Guard — Process &amp; Threat Auditor
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Deteksi heuristik offline untuk indikasi cryptominer, penyamaran proses Windows, skrip tersembunyi, dan autostart mencurigakan.
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={securityLoading || (runtimeMode === 'browser-preview' && !isSynthetic)}
          onClick={() => void runSecurityAudit()}
          className="shrink-0 inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold aero-accent-btn transition-colors cursor-pointer disabled:opacity-50"
        >
          <Radar className="w-3.5 h-3.5" />
          {securityLoading ? 'Scanning...' : 'Run Security Audit'}
        </button>
      </div>

      {runtimeMode === 'browser-preview' && !isSynthetic && (
        <div className="surface-card rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-sm font-semibold text-slate-900 dark:text-white">Preview Mode</div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Audit proses &amp; Windows Defender berjalan di aplikasi desktop AeroDisk. Muat sample dataset untuk melihat preview Security Guard.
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

      <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3.5 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
        <div>
          <span className="font-semibold">Penting:</span>{' '}
          {securityReport?.disclaimer ??
            'AeroDisk Security Guard adalah auditor proses & autostart berbasis heuristik offline (bukan pengganti antivirus/Windows Defender). Tidak ada proses yang dimatikan atau file yang dihapus otomatis.'}
        </div>
      </div>

      {securityError && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-xs text-red-700 dark:text-red-300">
          {securityError}
        </div>
      )}

      {securityReport && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="surface-card rounded-xl p-3.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Total Processes</div>
              <div className="text-xl font-semibold tabular-nums text-slate-900 dark:text-white mt-1">
                {securityReport.summary.totalProcesses}
              </div>
            </div>
            <div className="surface-card rounded-xl p-3.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Flagged Risks</div>
              <div className="text-xl font-semibold tabular-nums text-red-600 dark:text-red-400 mt-1">
                {securityReport.summary.flaggedProcesses}
              </div>
            </div>
            <div className="surface-card rounded-xl p-3.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Persistence Items</div>
              <div className="text-xl font-semibold tabular-nums text-slate-900 dark:text-white mt-1">
                {securityReport.summary.totalPersistenceItems}
                {securityReport.summary.flaggedPersistenceCount > 0 && (
                  <span className="ml-1.5 text-xs text-amber-500">
                    ({securityReport.summary.flaggedPersistenceCount} flagged)
                  </span>
                )}
              </div>
            </div>
            <div className="surface-card rounded-xl p-3.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Audit Duration</div>
              <div className="text-xl font-semibold tabular-nums text-slate-900 dark:text-white mt-1">
                {securityReport.durationMs} ms
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-lg p-1 surface-recessed">
              <button
                type="button"
                onClick={() => setTab('processes')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                  tab === 'processes'
                    ? 'bg-white dark:bg-[#1C2330] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Running Processes ({filteredProcesses.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('persistence')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                  tab === 'persistence'
                    ? 'bg-white dark:bg-[#1C2330] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Startup &amp; Scheduled Tasks ({filteredPersistence.length})
              </button>
            </div>

            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-lg p-1 surface-recessed text-xs">
                {(['flagged', 'high', 'all'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFilter(f)}
                    className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                      filter === f
                        ? 'bg-white dark:bg-[#1C2330] text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {f === 'flagged' ? 'Flagged' : f === 'high' ? 'High Risk' : 'All'}
                  </button>
                ))}
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari proses atau path..."
                  className="pl-8 pr-3 py-1.5 rounded-lg text-xs surface-recessed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {tab === 'processes' ? (
            <div className="space-y-3">
              {filteredProcesses.length === 0 ? (
                <div className="surface-card rounded-xl p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  Tidak ada proses yang cocok dengan filter saat ini.
                </div>
              ) : (
                filteredProcesses.map((proc) => {
                  const defRes = proc.path ? defenderScanResults[proc.path] : undefined;
                  return (
                    <div key={`${proc.pid}-${proc.name}`} className="surface-card rounded-xl p-4 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border ${RISK_STYLE[proc.riskLevel]}`}
                            >
                              {RISK_LABEL[proc.riskLevel]}
                            </span>
                            <span className="text-sm font-semibold text-slate-900 dark:text-white">
                              {proc.name}
                            </span>
                            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              PID {proc.pid}
                            </span>
                            <span className="text-[11px] px-1.5 py-0.5 rounded surface-recessed text-slate-600 dark:text-slate-300">
                              Sig: {proc.signatureStatus}
                            </span>
                          </div>
                          {proc.path && (
                            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 break-all">
                              {proc.path}
                            </div>
                          )}
                          {proc.commandLine && (
                            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 break-all">
                              CMD: {proc.commandLine}
                            </div>
                          )}
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-xs font-semibold tabular-nums text-slate-900 dark:text-white">
                            {formatBytes(proc.memoryBytes)}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            CPU {proc.cpuSeconds}s
                          </div>
                        </div>
                      </div>

                      {proc.reasons.length > 0 && (
                        <div className="surface-recessed rounded-lg p-3 space-y-1.5 text-xs">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            Kenapa Ini Ditandai:
                          </div>
                          <ul className="list-disc pl-4 space-y-0.5 text-slate-700 dark:text-slate-300">
                            {proc.reasons.map((r, i) => (
                              <li key={i}>{r}</li>
                            ))}
                          </ul>
                          <div className="text-slate-600 dark:text-slate-400 pt-1">
                            <span className="font-medium text-slate-800 dark:text-slate-200">Artinya: </span>
                            {proc.whatItMeans}
                          </div>
                          <div className="text-slate-600 dark:text-slate-400">
                            <span className="font-medium text-slate-800 dark:text-slate-200">Saran: </span>
                            {proc.recommendedAction}
                          </div>
                        </div>
                      )}

                      {proc.path && (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => void scanFileWithDefender(proc.path!)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium surface-recessed hover:opacity-80 cursor-pointer"
                          >
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                            Scan with Windows Defender
                          </button>
                          <button
                            type="button"
                            onClick={() => void ipcClient.revealSecurityPath(proc.path!)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium surface-recessed hover:opacity-80 cursor-pointer"
                          >
                            <FolderOpen className="w-3.5 h-3.5" />
                            Open File Location
                          </button>
                          {proc.sha256 && (
                            <button
                              type="button"
                              onClick={() => void handleCopySha(proc.sha256!)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium surface-recessed hover:opacity-80 cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5" />
                              Copy SHA-256
                            </button>
                          )}
                          {defRes && (
                            <span
                              className={`inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded-md ${
                                defRes.status === 'clean'
                                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                                  : 'bg-red-500/15 text-red-600 dark:text-red-300'
                              }`}
                            >
                              {defRes.status === 'clean' ? (
                                <CheckCircle2 className="w-3 h-3" />
                              ) : (
                                <ShieldAlert className="w-3 h-3" />
                              )}
                              {defRes.summary}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {filteredPersistence.map((item) => (
                <div key={item.id} className="surface-card rounded-xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border ${RISK_STYLE[item.riskLevel]}`}
                      >
                        {RISK_LABEL[item.riskLevel]}
                      </span>
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">
                        {item.name}
                      </span>
                      <span className="text-[11px] px-1.5 py-0.5 rounded surface-recessed text-slate-600 dark:text-slate-300">
                        {item.source}
                      </span>
                    </div>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 break-all">
                    {item.command}
                  </div>
                  {item.reasons.length > 0 && (
                    <div className="surface-recessed rounded-lg p-3 text-xs space-y-1">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        Alasan Ditandai: {item.reasons.join('; ')}
                      </div>
                      <div className="text-slate-600 dark:text-slate-400">{item.whatItMeans}</div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
