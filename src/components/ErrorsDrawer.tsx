import { useEffect } from 'react';
import { Copy, X } from 'lucide-react';

import { useAppStore } from '@/store/useAppStore';
import { formatErrorKindLabel } from '@/utils/labels';

export function ErrorsDrawer() {
  const open = useAppStore((s) => s.scanErrorsOpen);
  const errors = useAppStore((s) => s.scanErrors);
  const total = useAppStore((s) => s.scanErrorsTotal);
  const openErrorsDrawer = useAppStore((s) => s.openErrorsDrawer);
  const showToast = useAppStore((s) => s.showToast);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        void openErrorsDrawer(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, openErrorsDrawer]);

  if (!open) return null;

  const copyPath = async (p: string) => {
    try {
      await navigator.clipboard.writeText(p);
      showToast('Copied path to clipboard');
    } catch {
      showToast('Clipboard unavailable');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Skipped items"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          void openErrorsDrawer(false);
        }
      }}
    >
      <div className="w-full max-w-xl h-full bg-white dark:bg-[#11151C] border-l border-slate-900/[0.08] dark:border-white/[0.08] flex flex-col shadow-2xl">
        <div className="h-14 px-5 border-b border-slate-900/[0.08] dark:border-white/[0.07] flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Skipped Items
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {total} protected or inaccessible {total === 1 ? 'item' : 'items'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => openErrorsDrawer(false)}
            aria-label="Close drawer"
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {errors.map((err, i) => (
            <div
              key={`${err.path}-${i}`}
              className="p-3.5 rounded-lg surface-recessed space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-500/15 text-amber-800 dark:text-amber-300">
                  {formatErrorKindLabel(err.kind)}
                </span>
                <button
                  type="button"
                  onClick={() => copyPath(err.path)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600"
                >
                  <Copy className="w-3 h-3" />
                  Copy path
                </button>
              </div>
              <div className="font-mono text-xs text-slate-800 dark:text-slate-200 break-all">
                {err.path}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">{err.message}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
