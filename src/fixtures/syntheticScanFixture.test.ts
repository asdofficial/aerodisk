import { describe, expect, it } from 'vitest';

import {
  querySyntheticChildren,
  querySyntheticErrors,
  querySyntheticLargest,
  querySyntheticTreemap,
  SYNTHETIC_SCAN_ID,
} from '@/fixtures/syntheticScanFixture';

describe('syntheticScanFixture', () => {
  it('supports zero-rescan nested navigation, sorting, and filtering', () => {
    const root = querySyntheticChildren({
      scanId: SYNTHETIC_SCAN_ID,
      nodeId: 0,
      sortBy: 'allocatedBytes',
      sortDir: 'desc',
      offset: 0,
      limit: 50,
    });
    expect(root.items[0].name).toBe('Users');
    expect(root.breadcrumbs).toHaveLength(1);

    const models = querySyntheticChildren({
      scanId: SYNTHETIC_SCAN_ID,
      nodeId: 12,
      sortBy: 'name',
      sortDir: 'asc',
      extension: 'gguf',
      offset: 0,
      limit: 50,
    });
    expect(models.totalCount).toBe(1);
    expect(models.items[0].extension).toBe('gguf');
  });

  it('returns largest files, treemap items, and inaccessible errors', () => {
    const files = querySyntheticLargest('file', { scanId: SYNTHETIC_SCAN_ID, limit: 5 });
    expect(files.length).toBeGreaterThan(0);
    expect(files[0].allocatedBytes).toBeGreaterThanOrEqual(files[1].allocatedBytes);

    const treemap = querySyntheticTreemap(0, 3);
    expect(treemap.items.some((i) => i.isOtherBucket)).toBe(true);

    const errors = querySyntheticErrors(0, 10);
    expect(errors.totalCount).toBe(4);
  });
});
