import { useMemo, useState } from 'react';
import { Copy, File as FileIcon, Folder, Search } from 'lucide-react';

import { useAppStore } from '@/store/useAppStore';
import { formatBytes, formatPercent, formatUnixTimestamp } from '@/utils/format';

export function LargeFilesView() {
  const scanSummary = useAppStore((s) => s.scanSummary);
  const largestFiles = useAppStore((s) => s.largestFiles);
  const largestFolders = useAppStore((s) => s.largestFolders);
  const navigateToNode = useAppStore((s) => s.navigateToNode);
  const setActiveSection = useAppStore((s) => s.setActiveSection);
  const showToast = useAppStore((s) => s.showToast);

  const [mode, setMode] = useState<'files' | 'folders'>('files');
  const [search, setSearch] = useState('');

  const items = useMemo(() => {
    const source = mode === 'files' ? largestFiles : largestFolders;
    const needle = search.trim().toLowerCase();
    if (!needle) return source;
    return source.filter((i) => i.path.toLowerCase().includes(needle));
  }, [mode, largestFiles, largestFolders, search]);

  if (!scanSummary) {
    return (
      <div className="p-12 text-center text-sm text-slate-500 dark:text-slate-400">
        Jalankan scan drive untuk melihat daftar file dan folder terbesar.
      </div>
    );
  }

  const maxBytes = items[0]?.allocatedBytes ?? 1;

  const copyPath = async (p: string) => {
    try {
      await navigator.clipboard.writeText(p);
      showToast('Path disalin ke clipboard');
    } catch {
      showToast('Clipboard tidak tersedia');
    }
  };

  return (
    <div className="p-6 space-y-5 max-w-7xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg p-1 surface-recessed">
          <button
            type="button"
            onClick={() => setMode('files')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
              mode === 'files'
                ? 'bg-white dark:bg-[#1C2330] text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            File Terbesar ({largestFiles.length})
          </button>
          <button
            type="button"
            onClick={() => setMode('folders')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
              mode === 'folders'
                ? 'bg-white dark:bg-[#1C2330] text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Folder Terbesar ({largestFolders.length})
          </button>
        </div>

        <div className="relative w-64">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter berdasarkan path..."
            aria-label="Filter item terbesar"
            className="w-full h-8 pl-8 pr-3 rounded-lg surface-recessed text-xs focus:outline-2 focus:outline-blue-600"
          />
        </div>
      </div>

      <div className="surface-card rounded-xl overflow-hidden divide-y divide-slate-900/[0.06] dark:divide-white/[0.06]">
        {items.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
            Tidak ada file atau folder yang cocok.
          </div>
        ) : (
          items.map((item, idx) => {
            const pct = Math.max(2, (item.allocatedBytes / Math.max(maxBytes, 1)) * 100);
            return (
              <div
                key={item.id}
                className="relative px-4 py-3 flex items-center justify-between gap-4 text-xs overflow-hidden"
              >
                <div
                  style={{ width: `${pct}%` }}
                  className="absolute inset-y-0 left-0 bg-blue-500/[0.04] dark:bg-blue-400/[0.05] pointer-events-none"
                />
                <div className="relative flex items-center gap-3 min-w-0">
                  <span className="w-6 text-slate-400 tabular-nums">#{idx + 1}</span>
                  {item.kind === 'directory' ? (
                    <Folder className="w-4 h-4 text-amber-500 shrink-0" />
                  ) : (
                    <FileIcon className="w-4 h-4 text-slate-400 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="font-medium truncate text-slate-900 dark:text-slate-100">
                      {item.name}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {item.path}
                    </div>
                  </div>
                </div>
                <div className="relative flex items-center gap-4 shrink-0">
                  <div className="text-right tabular-nums">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {formatBytes(item.allocatedBytes)}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {formatPercent(item.percentOfVolume)} · {formatUnixTimestamp(item.modifiedAt)}
                    </div>
                  </div>
                  {item.kind === 'directory' && (
                    <button
                      type="button"
                      onClick={async () => {
                        await navigateToNode(item.id);
                        setActiveSection('explorer');
                      }}
                      className="px-2.5 py-1 rounded-md border border-slate-900/[0.1] dark:border-white/[0.1] hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
                    >
                      Buka
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => copyPath(item.path)}
                    aria-label={`Salin path untuk ${item.name}`}
                    className="p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
