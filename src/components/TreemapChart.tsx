import { useEffect, useMemo, useRef, useState } from 'react';

import type { TreemapNodeDto } from '@/types/ipc';
import { formatBytes, formatCount, formatPercent } from '@/utils/format';
import { computeSquarifiedTreemap } from '@/utils/treemap';

interface Props {
  items: TreemapNodeDto[];
  onDrillDown: (nodeId: number) => void;
}

export function TreemapChart({ items, onDrillDown }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 720, height: 288 });
  const [hovered, setHovered] = useState<{
    item: TreemapNodeDto;
    x: number;
    y: number;
  } | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0 && rect.height > 0) {
        setSize({ width: rect.width, height: rect.height });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const rects = useMemo(
    () => computeSquarifiedTreemap(items, size.width, size.height),
    [items, size.width, size.height],
  );

  const handleMouseMove = (item: TreemapNodeDto, e: React.MouseEvent) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    setHovered({
      item,
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    });
  };

  return (
    <div className="space-y-2">
      <div
        ref={containerRef}
        onMouseLeave={() => setHovered(null)}
        className="relative w-full h-72 rounded-xl overflow-hidden surface-recessed p-0.5"
      >
        {rects.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
            Belum ada item untuk ditampilkan.
          </div>
        ) : (
          rects.map((r, idx) => {
            const canDrill = r.item.kind === 'directory' && !r.item.isOtherBucket;
            const showLabel = r.width >= 76 && r.height >= 38;
            const tileLabel = `${r.item.name}, ${formatBytes(r.item.allocatedBytes)}, ${formatPercent(r.item.percentOfParent)}`;
            const sharedStyle = {
              left: r.x + 1,
              top: r.y + 1,
              width: Math.max(0, r.width - 2),
              height: Math.max(0, r.height - 2),
              backgroundColor: r.color,
              backgroundImage: 'linear-gradient(180deg, rgba(255,255,255,0.08) 0%, rgba(0,0,0,0.12) 100%)',
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.14)',
            };
            const labelContent = showLabel && (
              <div className="leading-tight [text-shadow:0_1px_2px_rgba(0,0,0,0.4)]">
                <div className="text-[11px] font-semibold truncate">{r.item.name}</div>
                <div className="text-[10px] opacity-90 tabular-nums">
                  {formatBytes(r.item.allocatedBytes)}
                </div>
              </div>
            );

            if (!canDrill) {
              return (
                <div
                  key={`${r.item.id}-${idx}`}
                  role="img"
                  aria-label={tileLabel}
                  onMouseEnter={(e) => handleMouseMove(r.item, e)}
                  onMouseMove={(e) => handleMouseMove(r.item, e)}
                  style={sharedStyle}
                  className="absolute rounded-[5px] p-2 text-left text-white overflow-hidden cursor-default transition-[filter] hover:brightness-110"
                >
                  {labelContent}
                </div>
              );
            }

            return (
              <button
                key={`${r.item.id}-${idx}`}
                type="button"
                aria-label={tileLabel}
                onClick={() => onDrillDown(r.item.id)}
                onMouseEnter={(e) => handleMouseMove(r.item, e)}
                onMouseMove={(e) => handleMouseMove(r.item, e)}
                style={sharedStyle}
                className="absolute rounded-[5px] p-2 text-left text-white overflow-hidden transition-[filter] hover:brightness-110 hover:ring-1 hover:ring-white/45 focus-visible:outline-2 focus-visible:outline-white cursor-pointer"
              >
                {labelContent}
              </button>
            );
          })
        )}

        {hovered && (
          <div
            style={{
              left: Math.min(Math.max(8, hovered.x + 14), Math.max(8, size.width - 230)),
              top: Math.min(Math.max(8, hovered.y + 14), Math.max(8, size.height - 88)),
            }}
            className="pointer-events-none absolute z-20 w-56 rounded-lg bg-slate-900/95 dark:bg-[#0B0E14]/95 text-white p-2.5 shadow-xl border border-white/10 text-xs space-y-1"
          >
            <div className="font-semibold truncate">{hovered.item.name}</div>
            <div className="flex items-center justify-between text-[11px] text-slate-300 tabular-nums">
              <span>{formatBytes(hovered.item.allocatedBytes)}</span>
              <span>{formatPercent(hovered.item.percentOfParent)}</span>
            </div>
            <div className="flex items-center justify-between text-[10px] text-slate-400">
              <span>{formatCount(hovered.item.fileCount)} file</span>
              {hovered.item.kind === 'directory' && !hovered.item.isOtherBucket && (
                <span className="text-blue-300">Klik untuk buka</span>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
