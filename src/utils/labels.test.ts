import { describe, expect, it } from 'vitest';

import {
  formatCategoryLabel,
  formatErrorKindLabel,
  formatSafetyLabel,
  formatSkippedSummary,
} from '@/utils/labels';

describe('human-readable Indonesian labels', () => {
  it('maps safety levels without raw enum leakage', () => {
    expect(formatSafetyLabel('lowRisk')).toBe('Aman dibersihkan');
    expect(formatSafetyLabel('reviewRequired')).toBe('Cek dulu');
    expect(formatSafetyLabel('highImpact')).toBe('Hati-hati');
    expect(formatSafetyLabel('protected')).toBe('Dilindungi');
  });

  it('maps error kinds and categories to plain Indonesian', () => {
    expect(formatErrorKindLabel('permissionDenied')).toBe('Butuh akses admin');
    expect(formatErrorKindLabel('reparseSkipped')).toBe('Tautan sistem dilewati');
    expect(formatErrorKindLabel('locked')).toBe('Dipakai aplikasi lain');
    expect(formatErrorKindLabel('notFound')).toBe('Sudah tidak ada');
    expect(formatErrorKindLabel('ioError')).toBe('Gagal dibaca');
    expect(formatCategoryLabel('mobileVirtualization')).toBe('Backup & Disk Virtual');
  });

  it('formats skipped item summaries consistently', () => {
    expect(formatSkippedSummary(1, 0)).toBe('1 item sistem dilewati');
    expect(formatSkippedSummary(3, 1)).toBe('4 item sistem dilewati');
  });
});
