import { useEffect, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { AlertTriangle, FlaskConical, Moon, Sun } from 'lucide-react';

import { AeroDiskLogo } from '@/components/AeroDiskLogo';
import { isTauriRuntime } from '@/services/ipc';
import { useAppStore } from '@/store/useAppStore';
import { formatSkippedSummary } from '@/utils/labels';

function WinMinimizeIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
      <line x1="0.5" y1="5" x2="9.5" y2="5" stroke="currentColor" strokeWidth="1.15" />
    </svg>
  );
}

function WinMaximizeIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
      <rect x="1" y="1" width="8" height="8" rx="0.8" stroke="currentColor" strokeWidth="1.15" />
    </svg>
  );
}

function WinRestoreIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
      <path
        d="M3 2.5V1.5C3 1.22 3.22 1 3.5 1H8.5C8.78 1 9 1.22 9 1.5V6.5C9 6.78 8.78 7 8.5 7H7.5"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
      <rect x="1" y="3" width="6" height="6" rx="0.8" stroke="currentColor" strokeWidth="1.1" />
    </svg>
  );
}

function WinCloseIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
      <path
        d="M1.25 1.25L8.75 8.75M8.75 1.25L1.25 8.75"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function TitleBar() {
  const isTauri = isTauriRuntime();
  const isSynthetic = useAppStore((s) => s.isSyntheticFixtureActive);
  const clearSynthetic = useAppStore((s) => s.clearSyntheticFixture);
  const scanSummary = useAppStore((s) => s.scanSummary);
  const openErrorsDrawer = useAppStore((s) => s.openErrorsDrawer);
  const resolvedTheme = useAppStore((s) => s.resolvedTheme);
  const toggleTheme = useAppStore((s) => s.toggleTheme);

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
      // ignore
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
    <header className="h-9 shrink-0 flex items-center justify-between border-b aero-border aero-chrome select-none">
      {/* Seamless Left Brand + Center Drag Region (Antigravity Style) */}
      <div
        data-tauri-drag-region
        onDoubleClick={() => void handleToggleMaximize()}
        className="flex-1 min-w-0 h-full pl-3.5 pr-2 flex items-center justify-between gap-3"
      >
        <div data-tauri-drag-region className="flex items-center gap-2.5 min-w-0">
          <div data-tauri-drag-region className="flex items-center gap-2 shrink-0">
            <AeroDiskLogo size={18} />
            <span className="text-[12.5px] font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              AeroDisk
            </span>
          </div>

          {scanSummary && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-mono font-medium bg-slate-900/[0.05] dark:bg-white/[0.06] text-slate-600 dark:text-slate-300 truncate max-w-xs">
              {scanSummary.rootPath}
            </span>
          )}

          {isSynthetic && (
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-medium bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/25 shrink-0">
              <FlaskConical className="w-3 h-3" />
              <span>Data Contoh (Preview)</span>
              <button
                type="button"
                onClick={clearSynthetic}
                className="ml-1 text-amber-800 dark:text-amber-200 hover:underline cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600"
              >
                Keluar preview
              </button>
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {scanSummary && skippedTotal > 0 && (
            <button
              type="button"
              onClick={() => void openErrorsDrawer(true)}
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-medium bg-amber-500/10 text-amber-800 dark:text-amber-300 border border-amber-500/20 hover:bg-amber-500/20 active:scale-[0.98] cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600"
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

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={resolvedTheme === 'dark' ? 'Ganti ke Light Mode' : 'Ganti ke Dark Mode'}
            title={resolvedTheme === 'dark' ? 'Ganti ke Light Mode' : 'Ganti ke Dark Mode'}
            className="h-7 w-7 rounded-md flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08] active:bg-slate-900/[0.1] dark:active:bg-white/[0.12] cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            {resolvedTheme === 'dark' ? (
              <Sun className="w-3.5 h-3.5" strokeWidth={1.8} />
            ) : (
              <Moon className="w-3.5 h-3.5" strokeWidth={1.8} />
            )}
          </button>
        </div>
      </div>

      {/* Right Native Windows 11 Controls (Tauri Desktop Only) */}
      {isTauri && (
        <div className="h-full flex items-center shrink-0">
          <button
            type="button"
            onClick={() => void handleMinimize()}
            aria-label="Perkecil jendela"
            className="h-full w-11 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08] active:bg-slate-900/[0.12] dark:active:bg-white/[0.14] cursor-pointer"
          >
            <WinMinimizeIcon />
          </button>
          <button
            type="button"
            onClick={() => void handleToggleMaximize()}
            aria-label={isMaximized ? 'Pulihkan ukuran jendela' : 'Perbesar jendela'}
            className="h-full w-11 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08] active:bg-slate-900/[0.12] dark:active:bg-white/[0.14] cursor-pointer"
          >
            {isMaximized ? <WinRestoreIcon /> : <WinMaximizeIcon />}
          </button>
          <button
            type="button"
            onClick={() => void handleClose()}
            aria-label="Tutup aplikasi"
            className="h-full w-11 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-[#C42B1C] hover:text-white active:bg-[#A62316] active:text-white cursor-pointer"
          >
            <WinCloseIcon />
          </button>
        </div>
      )}
    </header>
  );
}
