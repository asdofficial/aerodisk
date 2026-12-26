import type { SafetyLevel, ScanErrorKind, StorageCategory } from '@/types/ipc';

export const SAFETY_LABELS: Record<SafetyLevel, string> = {
  lowRisk: 'Aman dibersihkan',
  reviewRequired: 'Cek dulu',
  highImpact: 'Hati-hati',
  protected: 'Dilindungi',
};

export const ERROR_KIND_LABELS: Record<ScanErrorKind, string> = {
  permissionDenied: 'Butuh akses admin',
  reparseSkipped: 'Tautan sistem dilewati',
  locked: 'Dipakai aplikasi lain',
  notFound: 'Sudah tidak ada',
  ioError: 'Gagal dibaca',
};

export const CATEGORY_LABELS: Record<StorageCategory, string> = {
  windows: 'Windows & Sistem',
  development: 'Pengembangan',
  aiCreative: 'AI & Media',
  mobileVirtualization: 'Backup & Disk Virtual',
  generalStorage: 'File Besar',
};

export function formatSafetyLabel(level: SafetyLevel): string {
  return SAFETY_LABELS[level] ?? 'Cek dulu';
}

export function formatErrorKindLabel(kind: ScanErrorKind): string {
  return ERROR_KIND_LABELS[kind] ?? 'Gagal dibaca';
}

export function formatCategoryLabel(category: StorageCategory): string {
  return CATEGORY_LABELS[category] ?? 'Lainnya';
}

export function formatSkippedSummary(
  inaccessibleCount: number,
  reparseSkippedCount: number,
): string {
  const total = Math.max(0, inaccessibleCount) + Math.max(0, reparseSkippedCount);
  return `${total} item sistem dilewati`;
}
