import { beforeEach, describe, expect, it } from 'vitest';

import { useAppStore } from '@/store/useAppStore';

describe('useAppStore', () => {
  beforeEach(() => {
    useAppStore.getState().clearSyntheticFixture();
    useAppStore.getState().setActiveSection('overview');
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

  it('validates empty scan target path and toggles theme', async () => {
    useAppStore.getState().setCustomTargetPath('   ');
    await useAppStore.getState().startScan();
    expect(useAppStore.getState().scanError).toBe('Select a drive or directory to scan.');

    const initialTheme = useAppStore.getState().theme;
    useAppStore.getState().toggleTheme();
    expect(useAppStore.getState().theme).not.toBe(initialTheme);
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

  it('applies telemetry and carbon themes with dark class and light without dark class', () => {
    useAppStore.getState().setTheme('telemetry');
    expect(document.documentElement.getAttribute('data-theme')).toBe('telemetry');
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    useAppStore.getState().setTheme('carbon');
    expect(document.documentElement.getAttribute('data-theme')).toBe('carbon');
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    useAppStore.getState().setTheme('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });
});
