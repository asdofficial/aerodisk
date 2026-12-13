import type { TreemapNodeDto } from '@/types/ipc';

export interface TreemapRect {
  item: TreemapNodeDto;
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
}

const DIR_PALETTE = [
  '#1E3A8A',
  '#1D4ED8',
  '#0369A1',
  '#0F766E',
  '#4338CA',
  '#6D28D9',
  '#B45309',
  '#047857',
];

const FILE_PALETTE = [
  '#1E40AF',
  '#075985',
  '#115E59',
  '#3730A3',
  '#92400E',
  '#065F46',
];

export function pickTreemapColor(item: TreemapNodeDto, index: number): string {
  if (item.isOtherBucket) return '#475569';
  if (item.kind === 'directory') {
    return DIR_PALETTE[index % DIR_PALETTE.length];
  }
  return FILE_PALETTE[index % FILE_PALETTE.length];
}

function worstAspectRatio(row: number[], length: number): number {
  if (row.length === 0 || length <= 0) return Infinity;
  const sum = row.reduce((a, b) => a + b, 0);
  const maxVal = Math.max(...row);
  const minVal = Math.min(...row);
  if (minVal <= 0) return Infinity;
  const l2 = length * length;
  const s2 = sum * sum;
  return Math.max((l2 * maxVal) / s2, s2 / (l2 * minVal));
}

export function computeSquarifiedTreemap(
  items: TreemapNodeDto[],
  width: number,
  height: number,
): TreemapRect[] {
  if (width <= 0 || height <= 0) return [];
  const valid = items
    .filter((i) => i.allocatedBytes > 0)
    .sort((a, b) => b.allocatedBytes - a.allocatedBytes);

  if (valid.length === 0) return [];

  const totalBytes = valid.reduce((acc, i) => acc + i.allocatedBytes, 0);
  const totalArea = width * height;
  const scaled = valid.map((item, idx) => ({
    item,
    area: (item.allocatedBytes / totalBytes) * totalArea,
    color: pickTreemapColor(item, idx),
  }));

  const rects: TreemapRect[] = [];
  let x = 0;
  let y = 0;
  let w = width;
  let h = height;

  let i = 0;
  while (i < scaled.length) {
    const row: typeof scaled = [];
    const rowAreas: number[] = [];
    const shortSide = Math.min(w, h);

    while (i < scaled.length) {
      const candidate = scaled[i];
      const nextAreas = [...rowAreas, candidate.area];
      if (
        row.length === 0 ||
        worstAspectRatio(nextAreas, shortSide) <= worstAspectRatio(rowAreas, shortSide)
      ) {
        row.push(candidate);
        rowAreas.push(candidate.area);
        i++;
      } else {
        break;
      }
    }

    const rowArea = rowAreas.reduce((a, b) => a + b, 0);
    if (w >= h) {
      const stripW = rowArea / Math.max(h, 1e-6);
      let cy = y;
      for (const entry of row) {
        const eh = entry.area / Math.max(stripW, 1e-6);
        rects.push({
          item: entry.item,
          x,
          y: cy,
          width: stripW,
          height: eh,
          color: entry.color,
        });
        cy += eh;
      }
      x += stripW;
      w = Math.max(0, w - stripW);
    } else {
      const stripH = rowArea / Math.max(w, 1e-6);
      let cx = x;
      for (const entry of row) {
        const ew = entry.area / Math.max(stripH, 1e-6);
        rects.push({
          item: entry.item,
          x: cx,
          y,
          width: ew,
          height: stripH,
          color: entry.color,
        });
        cx += ew;
      }
      y += stripH;
      h = Math.max(0, h - stripH);
    }
  }

  return rects;
}
