import { describe, expect, it } from 'vitest';

import { formatBytes, formatCount, formatDurationMs, formatPercent } from '@/utils/format';

describe('format utilities', () => {
  it('formats byte sizes across units', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1024)).toBe('1.0 KB');
    expect(formatBytes(1024 * 1024 * 5.5)).toBe('5.5 MB');
    expect(formatBytes(1024 * 1024 * 1024 * 2)).toBe('2.0 GB');
  });

  it('formats counts, percentages, and durations', () => {
    expect(formatCount(184210)).toBe('184,210');
    expect(formatPercent(42.345)).toBe('42.3%');
    expect(formatPercent(120)).toBe('100.0%');
    expect(formatDurationMs(450)).toBe('450 ms');
    expect(formatDurationMs(14200)).toBe('14.2 s');
    expect(formatDurationMs(125000)).toBe('2m 5s');
  });
});
