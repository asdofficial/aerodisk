import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  FlaskConical,
  Gauge,
  Laptop,
  Monitor,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  SlidersHorizontal,
} from 'lucide-react';

import { useAppStore } from '@/store/useAppStore';
import type { SystemTweakItem, TweakCategory, TweakRiskTier } from '@/types/ipc';
import { formatBytes } from '@/utils/format';

const TIER_BADGE: Record<TweakRiskTier, { label: string; style: string }> = {
  safeStandard: {
    label: 'Safe · No Admin',
    style: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  },
  safeAdmin: {
    label: 'Safe · Admin',
    style: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  },
  conditional: {
    label: 'Trade-off',
    style: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  },
  caution: {
    label: 'Caution',
    style: 'bg-orange-500/15 text-orange-800 dark:text-orange-300',
  },
};

export function OptimizerView() {
  const runtimeMode = useAppStore((s) => s.runtimeMode);
  const isSynthetic = useAppStore((s) => s.isSyntheticFixtureActive);
  const loadSyntheticFixture = useAppStore((s) => s.loadSyntheticFixture);
  const snapshot = useAppStore((s) => s.optimizerSnapshot);
  const loading = useAppStore((s) => s.optimizerLoading);
  const error = useAppStore((s) => s.optimizerError);
  const loadOptimizerState = useAppStore((s) => s.loadOptimizerState);
  const applySystemTweak = useAppStore((s) => s.applySystemTweak);
  const restoreSystemTweak = useAppStore((s) => s.restoreSystemTweak);

  const [category, setCategory] = useState<'all' | TweakCategory>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [pendingTweak, setPendingTweak] = useState<SystemTweakItem | null>(null);
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (runtimeMode === 'tauri' || isSynthetic) {
      void loadOptimizerState();
    }
  }, [runtimeMode, isSynthetic, loadOptimizerState]);

  const filteredTweaks = useMemo(() => {
    const list = snapshot?.tweaks ?? [];
    if (category === 'all') return list;
    return list.filter((t) => t.category === category);
  }, [snapshot, category]);

  const handleConfirmApply = async () => {
    if (!pendingTweak || !confirmChecked) return;
    setBusyId(pendingTweak.id);
    try {
      await applySystemTweak(pendingTweak.id, true);
      setPendingTweak(null);
      setConfirmChecked(false);
    } finally {
      setBusyId(null);
    }
  };

  const handleRestore = async (tweakId: string) => {
    setBusyId(tweakId);
    try {
      await restoreSystemTweak(tweakId);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="p-6 space-y-5 max-w-6xl mx-auto">
      <div className="surface-card rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg surface-recessed flex items-center justify-center shrink-0">
            <Gauge className="w-4 h-4 text-blue-500" />
          </div>
          <div>
            <h1 className="text-sm font-semibold text-slate-900 dark:text-white">
              System Optimizer — Safe Windows Tweaks
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Optimasi Windows terkurasi dengan backup otomatis ke SQLite, penjelasan detail, dan tombol Restore Default.
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={loading || (runtimeMode === 'browser-preview' && !isSynthetic)}
          onClick={() => void loadOptimizerState()}
          className="shrink-0 inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium surface-recessed hover:opacity-80 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh State
        </button>
      </div>

      {runtimeMode === 'browser-preview' && !isSynthetic && (
        <div className="surface-card rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-sm font-semibold text-slate-900 dark:text-white">Preview Mode</div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Pembacaan &amp; penerapan tweak Windows berjalan di aplikasi desktop AeroDisk. Muat sample dataset untuk melihat preview System Optimizer.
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
          <span className="font-semibold">Peringatan &amp; Transparansi:</span> Semua tweak di sini bersifat opsional, dapat dikembalikan (reversible), dan nilai asli Windows otomatis di-backup sebelum diubah. Baca detail efek samping pada setiap kartu sebelum menerapkan.
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {snapshot && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="surface-card rounded-xl p-3.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Total RAM</div>
              <div className="text-lg font-semibold tabular-nums text-slate-900 dark:text-white mt-0.5">
                {formatBytes(snapshot.environment.totalRamBytes)}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Used {snapshot.environment.ramUsagePercent}%
              </div>
            </div>
            <div className="surface-card rounded-xl p-3.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Device Profile</div>
              <div className="text-sm font-semibold text-slate-900 dark:text-white mt-1 flex items-center gap-1.5">
                {snapshot.environment.isLaptop ? (
                  <>
                    <Laptop className="w-4 h-4 text-amber-500" /> Laptop (Battery)
                  </>
                ) : (
                  <>
                    <Monitor className="w-4 h-4 text-blue-500" /> Desktop
                  </>
                )}
              </div>
            </div>
            <div className="surface-card rounded-xl p-3.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Privilege Mode</div>
              <div className="text-sm font-semibold text-slate-900 dark:text-white mt-1">
                {snapshot.environment.isAdmin ? 'Administrator' : 'Standard User (UAC on demand)'}
              </div>
            </div>
            <div className="surface-card rounded-xl p-3.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Windows Build</div>
              <div className="text-sm font-semibold font-mono text-slate-900 dark:text-white mt-1">
                Build {snapshot.environment.osBuild}
              </div>
            </div>
          </div>

          <div className="inline-flex flex-wrap rounded-lg p-1 surface-recessed text-xs">
            {(
              [
                ['all', 'All Tweaks'],
                ['privacy', 'Privacy'],
                ['memory', 'Memory & RAM'],
                ['cpu', 'CPU & Defender'],
                ['power', 'Power'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setCategory(id)}
                className={`px-3 py-1.5 rounded-md font-medium cursor-pointer ${
                  category === id
                    ? 'bg-white dark:bg-[#1C2330] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="space-y-3">
            {filteredTweaks.map((tweak) => {
              const tier = TIER_BADGE[tweak.riskTier];
              const isExpanded = expandedId === tweak.id;
              return (
                <div key={tweak.id} className="surface-card rounded-xl p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-white">
                          {tweak.title}
                        </span>
                        <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${tier.style}`}>
                          {tier.label}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-medium ${
                            tweak.status === 'optimized'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : tweak.status === 'notRecommended'
                                ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                                : 'surface-recessed text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {tweak.status === 'optimized'
                            ? 'Optimized'
                            : tweak.status === 'notRecommended'
                              ? 'Not Recommended'
                              : 'Default'}
                        </span>
                        {tweak.requiresRestart && (
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            • Restart Required
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{tweak.subtitle}</p>
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 pt-0.5">
                        Current: <span className="text-slate-800 dark:text-slate-200">{tweak.currentValue}</span> | Recommended: <span className="text-slate-800 dark:text-slate-200">{tweak.recommendedValue}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {(tweak.status === 'optimized' || tweak.hasBackup) && (
                        <button
                          type="button"
                          disabled={busyId === tweak.id}
                          onClick={() => void handleRestore(tweak.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium surface-recessed hover:opacity-80 cursor-pointer disabled:opacity-50"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Restore Default
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={Boolean(tweak.blockedReason) || tweak.status === 'optimized' || busyId === tweak.id}
                        onClick={() => {
                          setPendingTweak(tweak);
                          setConfirmChecked(false);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold aero-accent-btn cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                        Apply Optimization
                      </button>
                    </div>
                  </div>

                  {tweak.blockedReason && (
                    <div className="rounded-lg border border-red-500/25 bg-red-500/10 p-2.5 text-xs text-red-700 dark:text-red-300">
                      {tweak.blockedReason}
                    </div>
                  )}

                  {tweak.deviceWarning && (
                    <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 p-2.5 text-xs text-amber-800 dark:text-amber-200">
                      {tweak.deviceWarning}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : tweak.id)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    Baca Penjelasan Detail (Cara Kerja &amp; Efek Samping)
                  </button>

                  {isExpanded && (
                    <div className="surface-recessed rounded-lg p-3.5 space-y-2 text-xs">
                      <div>
                        <span className="font-semibold text-slate-900 dark:text-white">Apa yang diubah: </span>
                        <span className="text-slate-700 dark:text-slate-300">{tweak.whatItDoes}</span>
                      </div>
                      <div>
                        <span className="font-semibold text-slate-900 dark:text-white">Manfaat: </span>
                        <span className="text-slate-700 dark:text-slate-300">{tweak.whyItHelps}</span>
                      </div>
                      <div>
                        <span className="font-semibold text-slate-900 dark:text-white">Peringatan &amp; Efek Samping:</span>
                        <ul className="list-disc pl-4 mt-0.5 space-y-0.5 text-slate-700 dark:text-slate-300">
                          {tweak.warningsAndTradeoffs.map((w, i) => (
                            <li key={i}>{w}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        Target: {tweak.technicalTarget}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <section className="surface-card rounded-xl p-4 space-y-3">
            <h2 className="text-sm font-semibold flex items-center gap-2 text-slate-900 dark:text-white">
              <ShieldAlert className="w-4 h-4 text-red-500" />
              Tweak yang Sengaja TIDAK Dimasukkan AeroDisk
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {snapshot.excludedTweaks.map((ex) => (
                <div key={ex.name} className="surface-recessed rounded-lg p-3 space-y-1 text-xs">
                  <div className="font-semibold text-slate-900 dark:text-white">{ex.name}</div>
                  <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {ex.commandOrTarget}
                  </div>
                  <div className="text-slate-600 dark:text-slate-300">{ex.reasonExcluded}</div>
                </div>
              ))}
            </div>
          </section>
        </>
      )}

      {pendingTweak && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
        >
          <div className="surface-card rounded-2xl max-w-lg w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Konfirmasi Penerapan: {pendingTweak.title}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {pendingTweak.whatItDoes}
                </p>
              </div>
            </div>

            <div className="surface-recessed rounded-lg p-3 text-xs space-y-1 font-mono">
              <div>Before: {pendingTweak.currentValue}</div>
              <div>After : {pendingTweak.recommendedValue}</div>
            </div>

            <div className="text-xs space-y-1 text-slate-700 dark:text-slate-300">
              <div className="font-semibold">Risiko &amp; Catatan:</div>
              <ul className="list-disc pl-4 space-y-0.5">
                {pendingTweak.warningsAndTradeoffs.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>

            <label className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={confirmChecked}
                onChange={(e) => setConfirmChecked(e.target.checked)}
                className="mt-0.5"
              />
              <span>Saya paham risiko dan efek sampingnya, dan ingin menerapkan tweak ini.</span>
            </label>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingTweak(null)}
                className="px-3.5 py-1.5 rounded-lg text-xs font-medium surface-recessed cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!confirmChecked || busyId === pendingTweak.id}
                onClick={() => void handleConfirmApply()}
                className="px-4 py-1.5 rounded-lg text-xs font-semibold aero-accent-btn cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                Confirm &amp; Apply
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
