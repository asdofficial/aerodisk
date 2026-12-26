import { beforeEach, describe, expect, it, vi } from 'vitest';

import { parseThemeMode, resolveThemeMode, useAppStore } from '@/store/useAppStore';

describe('useAppStore', () => {
  beforeEach(() => {
    useAppStore.getState().clearSyntheticFixture();
    useAppStore.getState().setActiveSection('overview');
    useAppStore.getState().setTheme('system');
  });

  it('defaults to empty state in browser preview without fake live data', async () => {
    await useAppStore.getState().loadDrives();
    expect(useAppStore.getState().drives).toEqual([]);
    expect(useAppStore.getState().isSyntheticFixtureActive).toBe(false);
    expect(useAppStore.getState().scanSummary).toBeNull();
  });

  it('loads and unloads the synthetic fixture explicitly', async () => {
    await useAppStore.getState().loadSyntheticFixture();
    expect(useAppStore.getState().isSyntheticFixtureActive).toBe(true);
    expect(useAppStore.getState().drives.length).toBeGreaterThan(0);
    expect(useAppStore.getState().scanSummary?.dataOrigin).toBe('syntheticFixture');

    useAppStore.getState().clearSyntheticFixture();
    expect(useAppStore.getState().isSyntheticFixtureActive).toBe(false);
    expect(useAppStore.getState().scanSummary).toBeNull();
  });

  it('clamps worker count between 1 and 16', () => {
    useAppStore.getState().updateScanOptions({ maxWorkers: 99 });
    expect(useAppStore.getState().scanOptions.maxWorkers).toBe(16);
    useAppStore.getState().updateScanOptions({ maxWorkers: 0 });
    expect(useAppStore.getState().scanOptions.maxWorkers).toBe(1);
  });

  it('validates empty scan target path and toggles resolved theme', async () => {
    useAppStore.getState().setCustomTargetPath('   ');
    await useAppStore.getState().startScan();
    expect(useAppStore.getState().scanError).toBe('Pilih drive atau folder yang ingin di-scan.');

    const initialResolved = useAppStore.getState().resolvedTheme;
    useAppStore.getState().toggleTheme();
    expect(useAppStore.getState().resolvedTheme).not.toBe(initialResolved);
  });

  it('deletes scan history entry and clears cleanup state', async () => {
    await useAppStore.getState().loadSyntheticFixture();
    expect(useAppStore.getState().scanHistory.length).toBeGreaterThan(0);
    const id = useAppStore.getState().scanHistory[0].scanId;
    await useAppStore.getState().deleteScanHistoryEntry(id);
    expect(useAppStore.getState().scanHistory.some((h) => h.scanId === id)).toBe(false);

    useAppStore.getState().clearCleanupState();
    expect(useAppStore.getState().cleanupPlan).toBeNull();
    expect(useAppStore.getState().cleanupReport).toBeNull();
  });

  it('supports system auto-theme (with dark fallback), dark/light modes, and migrates legacy themes', () => {
    // Legacy themes migrate cleanly to dark
    expect(parseThemeMode('telemetry')).toBe('dark');
    expect(parseThemeMode('carbon')).toBe('dark');
    expect(parseThemeMode('unknown')).toBe('system');

    // System theme falls back to dark when matchMedia prefers dark or is unset
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('dark'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })) as unknown as typeof window.matchMedia;

    expect(resolveThemeMode('system')).toBe('dark');
    useAppStore.getState().setTheme('system');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme-pref')).toBe('system');
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    // System theme follows light when OS prefers light
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('light'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })) as unknown as typeof window.matchMedia;

    expect(resolveThemeMode('system')).toBe('light');
    useAppStore.getState().setTheme('system');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    window.matchMedia = originalMatchMedia;

    useAppStore.getState().setTheme('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    useAppStore.getState().setTheme('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });
});
