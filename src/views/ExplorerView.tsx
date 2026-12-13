import { useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  ArrowUp,
  ChevronRight,
  Copy,
  File as FileIcon,
  Folder,
  FolderOpen,
  Link2,
  Search,
} from 'lucide-react';

import { ipcClient, isTauriRuntime } from '@/services/ipc';
import { useAppStore } from '@/store/useAppStore';
import type { SortField } from '@/types/ipc';
import { formatBytes, formatCount, formatPercent, formatUnixTimestamp } from '@/utils/format';

export function ExplorerView() {
  const scanSummary = useAppStore((s) => s.scanSummary);
  const explorerNode = useAppStore((s) => s.explorerNode);
  const breadcrumbs = useAppStore((s) => s.explorerBreadcrumbs);
  const children = useAppStore((s) => s.explorerChildren);
  const totalCount = useAppStore((s) => s.explorerTotalCount);
  const extensions = useAppStore((s) => s.explorerExtensions);
  const sortBy = useAppStore((s) => s.explorerSortBy);
  const sortDir = useAppStore((s) => s.explorerSortDir);
  const search = useAppStore((s) => s.explorerSearch);
  const extension = useAppStore((s) => s.explorerExtension);
  const selectedNode = useAppStore((s) => s.explorerSelectedNode);

  const navigateToNode = useAppStore((s) => s.navigateToNode);
  const setExplorerSort = useAppStore((s) => s.setExplorerSort);
  const setExplorerSearch = useAppStore((s) => s.setExplorerSearch);
  const setExplorerExtension = useAppStore((s) => s.setExplorerExtension);
  const selectNode = useAppStore((s) => s.selectNode);
  const showToast = useAppStore((s) => s.showToast);

  const parentRef = useRef<HTMLDivElement | null>(null);
  const rowVirtualizer = useVirtualizer({
    count: children.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 42,
    overscan: 12,
  });

  if (!scanSummary || !explorerNode) {
    return (
      <div className="p-12 text-center text-sm text-slate-500 dark:text-slate-400">
        Scan a drive to explore your folders and files.
      </div>
    );
  }

  const maxChildBytes = children.reduce(
    (max, item) => (item.allocatedBytes > max ? item.allocatedBytes : max),
    1,
  );

  const copyPath = async (p: string) => {
    try {
      await navigator.clipboard.writeText(p);
      showToast('Copied path to clipboard');
    } catch {
      showToast('Clipboard unavailable');
    }
  };

  const renderSortHeader = (label: string, field: SortField, alignRight = false) => (
    <button
      type="button"
      onClick={() => setExplorerSort(field)}
      className={`text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer ${
        alignRight ? 'text-right w-full' : 'text-left'
      }`}
    >
      {label} {sortBy === field ? (sortDir === 'desc' ? '↓' : '↑') : ''}
    </button>
  );

  return (
    <div className="h-full flex flex-col">
      {/* Breadcrumbs & Toolbar */}
      <div className="p-3.5 border-b border-slate-900/[0.08] dark:border-white/[0.07] bg-white/60 dark:bg-[#161B24]/60 space-y-2.5">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            disabled={explorerNode.parentId === null}
            onClick={() => explorerNode.parentId !== null && navigateToNode(explorerNode.parentId)}
            aria-label="Go to parent folder"
            className="p-1.5 rounded-md border border-slate-900/[0.1] dark:border-white/[0.1] disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>

          <nav aria-label="Breadcrumb" className="flex items-center gap-1 flex-wrap text-xs">
            {breadcrumbs.map((b, idx) => (
              <span key={b.nodeId} className="inline-flex items-center gap-1">
                {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-slate-400" />}
                <button
                  type="button"
                  onClick={() => navigateToNode(b.nodeId)}
                  className="px-2 py-0.5 rounded-md hover:bg-slate-100 dark:hover:bg-white/[0.06] font-medium cursor-pointer"
                >
                  {b.name}
                </button>
              </span>
            ))}
          </nav>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-52">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setExplorerSearch(e.target.value)}
              placeholder="Filter current folder..."
              aria-label="Filter current folder"
              className="w-full h-8 pl-8 pr-3 rounded-lg surface-recessed text-xs focus:outline-2 focus:outline-blue-600"
            />
          </div>

          <select
            value={extension}
            onChange={(e) => setExplorerExtension(e.target.value)}
            aria-label="Filter by extension"
            className="h-8 px-2.5 rounded-lg surface-recessed text-xs"
          >
            <option value="">All file types</option>
            {extensions.map((ext) => (
              <option key={ext} value={ext}>
                .{ext}
              </option>
            ))}
          </select>

          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {formatCount(totalCount)} {totalCount === 1 ? 'item' : 'items'}
          </span>
        </div>
      </div>

      {/* Main Split: Virtualized Table + Inspector */}
      <div className="flex-1 min-h-0 flex">
        <div className="flex-1 min-w-0 overflow-x-auto flex flex-col">
          <div className="min-w-[540px] flex-1 min-h-0 flex flex-col">
            <div className="grid grid-cols-12 gap-2 px-4 py-2 border-b border-slate-900/[0.08] dark:border-white/[0.07] bg-slate-100/70 dark:bg-[#0E1117]">
              <div className="col-span-5">{renderSortHeader('Name', 'name')}</div>
              <div className="col-span-4">{renderSortHeader('Size', 'allocatedBytes', true)}</div>
              <div className="col-span-1 flex items-center justify-end text-xs font-semibold text-slate-600 dark:text-slate-300">
                Share
              </div>
              <div className="col-span-2">{renderSortHeader('Items', 'fileCount', true)}</div>
            </div>

            <div ref={parentRef} className="flex-1 overflow-y-auto">
              <div style={{ height: rowVirtualizer.getTotalSize(), position: 'relative' }}>
                {rowVirtualizer.getVirtualItems().map((vRow) => {
                  const item = children[vRow.index];
                  const isSelected = selectedNode?.id === item.id;
                  const barPct = Math.max(
                    1,
                    (item.allocatedBytes / Math.max(maxChildBytes, 1)) * 100,
                  );
                  return (
                    <div
                      key={item.id}
                      role="row"
                      tabIndex={0}
                      aria-selected={isSelected}
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        width: '100%',
                        height: `${vRow.size}px`,
                        transform: `translateY(${vRow.start}px)`,
                      }}
                      onClick={() => selectNode(item)}
                      onDoubleClick={() => item.kind === 'directory' && navigateToNode(item.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && item.kind === 'directory') {
                          void navigateToNode(item.id);
                        } else if (e.key === ' ') {
                          e.preventDefault();
                          selectNode(item);
                        }
                      }}
                      className={`grid grid-cols-12 gap-2 px-4 items-center border-b border-slate-900/[0.04] dark:border-white/[0.04] text-xs cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600 ${
                        isSelected
                          ? 'bg-blue-500/10 dark:bg-blue-500/15'
                          : 'hover:bg-slate-900/[0.03] dark:hover:bg-white/[0.03]'
                      }`}
                    >
                      <div className="col-span-5 flex items-center gap-2 min-w-0">
                        {item.kind === 'directory' ? (
                          <Folder className="w-4 h-4 text-amber-500 shrink-0" />
                        ) : item.kind === 'reparsePoint' ? (
                          <Link2 className="w-4 h-4 text-purple-500 shrink-0" />
                        ) : (
                          <FileIcon className="w-4 h-4 text-slate-400 shrink-0" />
                        )}
                        <span className="truncate font-medium text-slate-900 dark:text-slate-100">
                          {item.name}
                        </span>
                        {item.isHidden && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-white/[0.08] text-slate-600 dark:text-slate-300 shrink-0">
                            Hidden
                          </span>
                        )}
                      </div>
                      <div className="col-span-4 flex items-center justify-end gap-2.5">
                        <div className="w-20 h-1.5 rounded-full bg-slate-200/70 dark:bg-white/[0.06] overflow-hidden hidden sm:block">
                          <div
                            style={{ width: `${Math.min(100, barPct)}%` }}
                            className="h-full rounded-full bg-blue-600/80 dark:bg-blue-500/80"
                          />
                        </div>
                        <span className="tabular-nums font-semibold w-16 text-right">
                          {formatBytes(item.allocatedBytes)}
                        </span>
                      </div>
                      <div className="col-span-1 text-right tabular-nums text-slate-500 dark:text-slate-400">
                        {formatPercent(item.percentOfParent)}
                      </div>
                      <div className="col-span-2 text-right tabular-nums text-slate-500 dark:text-slate-400">
                        {formatCount(item.fileCount)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Inspector Panel */}
        {selectedNode && (
          <aside className="w-80 shrink-0 border-l border-slate-900/[0.08] dark:border-white/[0.07] bg-white/70 dark:bg-[#0E1117] p-4 space-y-4 overflow-y-auto">
            <div>
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                Selected Item
              </div>
              <div className="mt-1 text-sm font-semibold break-words text-slate-900 dark:text-white">
                {selectedNode.name}
              </div>
              <div className="mt-1 text-[11px] font-mono text-slate-500 dark:text-slate-400 break-all">
                {selectedNode.path}
              </div>
            </div>

            <div className="p-3 rounded-lg surface-recessed space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Used on disk</span>
                <span className="font-semibold tabular-nums">
                  {formatBytes(selectedNode.allocatedBytes)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Logical size</span>
                <span className="tabular-nums">{formatBytes(selectedNode.logicalBytes)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Share of folder</span>
                <span className="tabular-nums">{formatPercent(selectedNode.percentOfParent)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Share of drive</span>
                <span className="tabular-nums">{formatPercent(selectedNode.percentOfVolume)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Modified</span>
                <span>{formatUnixTimestamp(selectedNode.modifiedAt)}</span>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {selectedNode.isHidden && (
                <span className="px-2 py-0.5 rounded-full text-[11px] bg-slate-200/80 dark:bg-white/[0.08]">
                  Hidden
                </span>
              )}
              {selectedNode.isSystem && (
                <span className="px-2 py-0.5 rounded-full text-[11px] bg-amber-500/15 text-amber-800 dark:text-amber-300">
                  System
                </span>
              )}
              {selectedNode.isCloudPlaceholder && (
                <span className="px-2 py-0.5 rounded-full text-[11px] bg-sky-500/15 text-sky-800 dark:text-sky-300">
                  Cloud-only
                </span>
              )}
              {selectedNode.isSparse && (
                <span className="px-2 py-0.5 rounded-full text-[11px] bg-indigo-500/15 text-indigo-800 dark:text-indigo-300">
                  Sparse
                </span>
              )}
              {selectedNode.isReparsePoint && (
                <span className="px-2 py-0.5 rounded-full text-[11px] bg-purple-500/15 text-purple-800 dark:text-purple-300">
                  System link
                </span>
              )}
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-900/[0.08] dark:border-white/[0.07]">
              {selectedNode.kind === 'directory' && selectedNode.id !== explorerNode.id && (
                <button
                  type="button"
                  onClick={() => navigateToNode(selectedNode.id)}
                  className="w-full h-8 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer"
                >
                  Open Folder
                </button>
              )}
              <button
                type="button"
                onClick={() => copyPath(selectedNode.path)}
                className="w-full h-8 rounded-lg border border-slate-900/[0.1] dark:border-white/[0.1] text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                Copy Path
              </button>
              {isTauriRuntime() && (
                <button
                  type="button"
                  onClick={() => ipcClient.revealInExplorer(selectedNode.path)}
                  className="w-full h-8 rounded-lg border border-slate-900/[0.1] dark:border-white/[0.1] text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  Reveal in Explorer
                </button>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
