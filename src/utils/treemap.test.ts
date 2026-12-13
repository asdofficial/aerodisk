import { describe, expect, it } from 'vitest';

import type { TreemapNodeDto } from '@/types/ipc';
import { computeSquarifiedTreemap } from '@/utils/treemap';

const makeItem = (id: number, allocatedBytes: number): TreemapNodeDto => ({
  id,
  name: `item-${id}`,
  path: `C:\\item-${id}`,
  kind: 'directory',
  allocatedBytes,
  logicalBytes: allocatedBytes,
  fileCount: 10,
  percentOfParent: 0,
  extension: null,
  isOtherBucket: false,
});

describe('computeSquarifiedTreemap', () => {
  it('filters non-positive items and conserves bounding box area', () => {
    const items = [makeItem(1, 600), makeItem(2, 300), makeItem(3, 100), makeItem(4, 0)];
    const rects = computeSquarifiedTreemap(items, 800, 400);

    expect(rects).toHaveLength(3);
    const totalArea = rects.reduce((sum, r) => sum + r.width * r.height, 0);
    expect(totalArea).toBeCloseTo(800 * 400, 2);

    for (const r of rects) {
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.width).toBeLessThanOrEqual(800.01);
      expect(r.y + r.height).toBeLessThanOrEqual(400.01);
    }
  });
});
