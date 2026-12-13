import { describe, expect, it } from 'vitest';

import {
  formatCategoryLabel,
  formatErrorKindLabel,
  formatSafetyLabel,
  formatSkippedSummary,
} from '@/utils/labels';

describe('human-readable labels', () => {
  it('maps safety levels without raw enum leakage', () => {
    expect(formatSafetyLabel('lowRisk')).toBe('Safe to clean');
    expect(formatSafetyLabel('reviewRequired')).toBe('Review first');
    expect(formatSafetyLabel('highImpact')).toBe('Use caution');
    expect(formatSafetyLabel('protected')).toBe('Protected');
  });

  it('maps error kinds and categories to plain English', () => {
    expect(formatErrorKindLabel('permissionDenied')).toBe('Needs admin access');
    expect(formatErrorKindLabel('reparseSkipped')).toBe('System link skipped');
    expect(formatErrorKindLabel('locked')).toBe('In use by another app');
    expect(formatErrorKindLabel('notFound')).toBe('No longer exists');
    expect(formatErrorKindLabel('ioError')).toBe('Could not read');
    expect(formatCategoryLabel('mobileVirtualization')).toBe('Backups & Virtual Disks');
  });

  it('formats skipped item summaries with singular/plural grammar', () => {
    expect(formatSkippedSummary(1, 0)).toBe('1 protected item skipped');
    expect(formatSkippedSummary(3, 1)).toBe('4 protected items skipped');
  });
});
