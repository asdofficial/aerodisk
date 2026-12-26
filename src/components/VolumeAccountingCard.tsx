import { useState } from 'react';
import { ChevronDown, ChevronRight, Info } from 'lucide-react';

import type { VolumeAccounting } from '@/types/ipc';
import { formatBytes, formatCount, formatPercent } from '@/utils/format';

interface Props {
  accounting: VolumeAccounting;
}

export function VolumeAccountingCard({ accounting }: Props) {
  const [showTechnical, setShowTechnical] = useState(false);

  const total = Math.max(accounting.volumeTotalBytes, accounting.scannedAllocatedBytes, 1);
  const scannedPct = (accounting.scannedAllocatedBytes / total) * 100;
  const systemPct = accounting.isFullVolumeScan
    ? (accounting.unaccountedBytes / total) * 100
    : 0;
  const freePct = accounting.isFullVolumeScan
    ? (accounting.volumeFreeBytes / total) * 100
    : 0;

  return (
    <section className="surface-card rounded-xl p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Rincian Penyimpanan
        </h3>
        <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 dark:bg-white/[0.06] text-slate-600 dark:text-slate-300">
          {accounting.isFullVolumeScan ? 'Satu Drive Penuh' : 'Folder Terpilih'}
        </span>
      </div>

      {accounting.isFullVolumeScan && (
        <>
          <div className="h-3 w-full rounded-full overflow-hidden bg-slate-200/80 dark:bg-white/[0.06] flex gap-0.5">
            <div
              style={{ width: `${Math.min(100, scannedPct)}%` }}
              className="bg-blue-600 dark:bg-blue-500 h-full rounded-l-full"
              title={`Dipakai file Anda: ${formatBytes(accounting.scannedAllocatedBytes)}`}
            />
            {accounting.unaccountedBytes > 0 && (
              <div
                style={{ width: `${Math.min(100, systemPct)}%` }}
                className="bg-amber-500 h-full"
                title={`Sistem & dilindungi: ${formatBytes(accounting.unaccountedBytes)}`}
              />
            )}
            <div
              style={{ width: `${Math.min(100, freePct)}%` }}
              className="bg-slate-300/70 dark:bg-slate-700/70 h-full rounded-r-full"
              title={`Ruang kosong: ${formatBytes(accounting.volumeFreeBytes)}`}
            />
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-600 dark:bg-blue-500" />
              <span className="text-slate-600 dark:text-slate-400">Dipakai file Anda:</span>
              <span className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {formatBytes(accounting.scannedAllocatedBytes)}
              </span>
              <span className="text-slate-400 tabular-nums">({formatPercent(scannedPct)})</span>
            </div>

            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
              <span className="text-slate-600 dark:text-slate-400">Sistem &amp; dilindungi:</span>
              <span className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {formatBytes(accounting.unaccountedBytes)}
              </span>
              <span className="text-slate-400 tabular-nums">({formatPercent(systemPct)})</span>
            </div>

            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-slate-300 dark:bg-slate-600" />
              <span className="text-slate-600 dark:text-slate-400">Ruang kosong:</span>
              <span className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {formatBytes(accounting.volumeFreeBytes)}
              </span>
              <span className="text-slate-400 tabular-nums">({formatPercent(freePct)})</span>
            </div>
          </div>
        </>
      )}

      <div className="pt-1 border-t border-slate-900/[0.06] dark:border-white/[0.06]">
        <button
          type="button"
          onClick={() => setShowTechnical((v) => !v)}
          aria-expanded={showTechnical}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
        >
          {showTechnical ? (
            <ChevronDown className="w-3.5 h-3.5" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5" />
          )}
          Detail teknis
        </button>

        {showTechnical && (
          <div className="mt-3 space-y-3">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
              <div className="p-2.5 rounded-lg surface-recessed">
                <div className="text-slate-500 dark:text-slate-400">Terpakai di disk</div>
                <div className="mt-0.5 text-sm font-semibold tabular-nums">
                  {formatBytes(accounting.scannedAllocatedBytes)}
                </div>
              </div>
              <div className="p-2.5 rounded-lg surface-recessed">
                <div className="text-slate-500 dark:text-slate-400">Ukuran logis</div>
                <div className="mt-0.5 text-sm font-semibold tabular-nums">
                  {formatBytes(accounting.scannedLogicalBytes)}
                </div>
              </div>
              <div className="p-2.5 rounded-lg surface-recessed">
                <div className="text-slate-500 dark:text-slate-400">Hemat hard-link</div>
                <div className="mt-0.5 text-sm font-semibold tabular-nums">
                  {formatBytes(accounting.hardlinkDedupBytes)}
                </div>
              </div>
              <div className="p-2.5 rounded-lg surface-recessed">
                <div className="text-slate-500 dark:text-slate-400">File cloud-only</div>
                <div className="mt-0.5 text-sm font-semibold tabular-nums">
                  {formatCount(accounting.cloudPlaceholderCount)} (
                  {formatBytes(accounting.cloudPlaceholderLogicalBytes)})
                </div>
              </div>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400 flex items-start gap-1.5">
              <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-blue-600 dark:text-blue-400" />
              <span>{accounting.accountingNote}</span>
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
