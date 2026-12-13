import type { SafetyLevel, ScanErrorKind, StorageCategory } from '@/types/ipc';

export const SAFETY_LABELS: Record<SafetyLevel, string> = {
  lowRisk: 'Safe to clean',
  reviewRequired: 'Review first',
  highImpact: 'Use caution',
  protected: 'Protected',
};

export const ERROR_KIND_LABELS: Record<ScanErrorKind, string> = {
  permissionDenied: 'Needs admin access',
  reparseSkipped: 'System link skipped',
  locked: 'In use by another app',
  notFound: 'No longer exists',
  ioError: 'Could not read',
};

export const CATEGORY_LABELS: Record<StorageCategory, string> = {
  windows: 'Windows & System',
  development: 'Development',
  aiCreative: 'AI & Media',
  mobileVirtualization: 'Backups & Virtual Disks',
  generalStorage: 'Large Files',
};

export function formatSafetyLabel(level: SafetyLevel): string {
  return SAFETY_LABELS[level] ?? 'Review first';
}

export function formatErrorKindLabel(kind: ScanErrorKind): string {
  return ERROR_KIND_LABELS[kind] ?? 'Could not read';
}

export function formatCategoryLabel(category: StorageCategory): string {
  return CATEGORY_LABELS[category] ?? 'Other';
}

export function formatSkippedSummary(
  inaccessibleCount: number,
  reparseSkippedCount: number,
): string {
  const total = Math.max(0, inaccessibleCount) + Math.max(0, reparseSkippedCount);
  return `${total} protected ${total === 1 ? 'item' : 'items'} skipped`;
}
