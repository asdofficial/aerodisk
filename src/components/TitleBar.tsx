import { useEffect, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { AlertTriangle, FlaskConical, Minus, Square, Copy, X } from 'lucide-react';

import { AeroDiskLogo } from '@/components/AeroDiskLogo';
import { isTauriRuntime } from '@/services/ipc';
import { useAppStore } from '@/store/useAppStore';
import { formatSkippedSummary } from '@/utils/labels';

export function TitleBar() {
  const isTauri = isTauriRuntime();
  const isSynthetic = useAppStore((s) => s.isSyntheticFixtureActive);
  const clearSynthetic = useAppStore((s) => s.clearSyntheticFixture);
  const scanSummary = useAppStore((s) => s.scanSummary);
  const openErrorsDrawer = useAppStore((s) => s.openErrorsDrawer);

  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    if (!isTauri) return;
    let unlisten: (() => void) | undefined;
    const win = getCurrentWindow();
    void win.isMaximized().then(setIsMaximized).catch(() => {});
    void win
      .onResized(() => {
        void win.isMaximized().then(setIsMaximized).catch(() => {});
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});
    return () => {
      if (unlisten) unlisten();
    };
  }, [isTauri]);

  const handleMinimize = async () => {
    if (!isTauri) return;
    try {
      await getCurrentWindow().minimize();
    } catch {
      // ignore in non-windowed environments
    }
  };

  const handleToggleMaximize = async () => {
    if (!isTauri) return;
    try {
      await getCurrentWindow().toggleMaximize();
    } catch {
      // ignore
    }
  };

  const handleClose = async () => {
    if (!isTauri) return;
    try {
      await getCurrentWindow().close();
    } catch {
      // ignore
    }
  };

  const skippedTotal = scanSummary
    ? scanSummary.inaccessibleCount + scanSummary.reparseSkippedCount
    : 0;

  return (
    <header className="h-10 shrink-0 flex items-center justify-between border-b border-slate-900/[0.08] dark:border-white/[0.07] bg-[#F3F5F8] dark:bg-[#0E1117] select-none">
      {/* Left Brand Area */}
      <div
        data-tauri-drag-region
        className="w-60 shrink-0 h-full px-4 flex items-center gap-2.5 border-r border-slate-900/[0.08] dark:border-white/[0.07]"
      >
        <AeroDiskLogo size={20} />
        <span className="text-[13px] font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          AeroDisk
        </span>
      </div>

      {/* Center Drag Region & Contextual Status */}
      <div
        data-tauri-drag-region
        onDoubleClick={() => void handleToggleMaximize()}
        className="flex-1 min-w-0 h-full px-4 flex items-center justify-between gap-3"
      >
        <div data-tauri-drag-region className="flex items-center gap-2 min-w-0">
          {scanSummary && (
            <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-mono font-medium bg-slate-200/70 dark:bg-white/[0.06] text-slate-700 dark:text-slate-300 truncate max-w-xs">
              {scanSummary.rootPath}
            </span>
          )}

          {isSynthetic && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/25 shrink-0">
              <FlaskConical className="w-3 h-3" />
              <span>Sample Data (Preview)</span>
              <button
                type="button"
                onClick={clearSynthetic}
                className="ml-1 text-amber-700 dark:text-amber-200 hover:underline cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600"
              >
                Exit preview
              </button>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {scanSummary && skippedTotal > 0 && (
            <button
              type="button"
              onClick={() => void openErrorsDrawer(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium bg-amber-500/10 text-amber-800 dark:text-amber-300 border border-amber-500/20 hover:bg-amber-500/20 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600"
            >
              <AlertTriangle className="w-3 h-3" />
              <span>
                {formatSkippedSummary(
                  scanSummary.inaccessibleCount,
                  scanSummary.reparseSkippedCount,
                )}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Right Native Windows 11 Controls (Tauri Desktop Only) */}
      {isTauri && (
        <div className="h-full flex items-center shrink-0">
          <button
            type="button"
            onClick={() => void handleMinimize()}
            aria-label="Minimize window"
            className="h-full w-[46px] flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
          >
            <Minus className="w-3.5 h-3.5" strokeWidth={1.6} />
          </button>
          <button
            type="button"
            onClick={() => void handleToggleMaximize()}
            aria-label={isMaximized ? 'Restore window' : 'Maximize window'}
            className="h-full w-[46px] flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
          >
            {isMaximized ? (
              <Copy className="w-3 h-3" strokeWidth={1.6} />
            ) : (
              <Square className="w-3 h-3" strokeWidth={1.6} />
            )}
          </button>
          <button
            type="button"
            onClick={() => void handleClose()}
            aria-label="Close window"
            className="h-full w-[46px] flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-[#C42B1C] hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" strokeWidth={1.6} />
          </button>
        </div>
      )}
    </header>
  );
}
