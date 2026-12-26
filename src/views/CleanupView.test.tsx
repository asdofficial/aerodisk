import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useAppStore } from '@/store/useAppStore';
import { CleanupView } from '@/views/CleanupView';

describe('CleanupView', () => {
  beforeEach(() => {
    useAppStore.getState().clearSyntheticFixture();
    useAppStore.getState().clearCleanupState();
  });

  it('disables protected items and requires typing DELETE for permanentDelete', async () => {
    const user = userEvent.setup();
    const executeSpy = vi.fn().mockResolvedValue(undefined);

    useAppStore.setState({
      runtimeMode: 'tauri',
      detectionReport: {
        scanId: 's1',
        categories: [],
        findings: [
          {
            ruleId: 'win.winsxs',
            ruleVersion: '1.0.0',
            displayName: 'WinSxS',
            category: 'windows',
            confidence: 'high',
            safetyLevel: 'protected',
            explanation: 'Dilindungi oleh sistem',
            recommendedAction: 'Jangan dihapus langsung',
            cleanupEligible: false,
            preconditions: [],
            exclusions: [],
            consequences: 'Merusak Windows',
            requiresAppShutdown: null,
            nodeId: 1,
            path: 'C:\\Windows\\WinSxS',
            allocatedBytes: 1024,
            logicalBytes: 1024,
            fileCount: 10,
          },
        ],
      },
      cleanupPlan: {
        planId: 'p1',
        scanId: 's1',
        planChecksum: 'chk',
        mode: 'permanentDelete',
        createdAt: '2026-12-26T00:00:00Z',
        items: [
          {
            nodeId: 2,
            path: 'C:\\Temp\\cache',
            name: 'cache',
            kind: 'directory',
            fileCount: 1,
            estimatedBytes: 4096,
            safetyLevel: 'lowRisk',
            eligible: true,
            blockReason: null,
            reason: 'Cache',
            consequences: 'Akan dibuat ulang otomatis',
            requiresAppShutdown: null,
            reversible: false,
          },
        ],
        eligibleCount: 1,
        blockedCount: 0,
        totalAffectedFiles: 1,
        estimatedReclaimableBytes: 4096,
        reversible: false,
        recycleBinNote: null,
      },
      executeCleanupPlan: executeSpy,
    });

    render(<CleanupView />);

    const protectedCheckbox = screen.getByLabelText('Pilih WinSxS');
    expect(protectedCheckbox).toBeDisabled();
    expect(screen.getAllByText('Dilindungi').length).toBeGreaterThanOrEqual(1);

    await user.click(screen.getByRole('button', { name: /Konfirmasi & Jalankan/i }));
    expect(
      screen.getAllByText('Ketik DELETE untuk mengonfirmasi hapus permanen.').length,
    ).toBeGreaterThanOrEqual(2);
    expect(executeSpy).not.toHaveBeenCalled();

    await user.type(screen.getByPlaceholderText('DELETE'), 'DELETE');
    await user.click(screen.getByRole('button', { name: /Konfirmasi & Jalankan/i }));
    expect(executeSpy).toHaveBeenCalledWith(true, true);
  });

  it('displays movedToRecycleBytes separately from verifiedReclaimedBytes for Recycle Bin reports', () => {
    useAppStore.setState({
      cleanupReport: {
        auditId: 'a1',
        planId: 'p1',
        executedAt: '2026-12-26T00:00:00Z',
        mode: 'recycleBin',
        succeededCount: 1,
        skippedCount: 0,
        failedCount: 0,
        estimatedBytes: 4096,
        verifiedReclaimedBytes: 0,
        movedToRecycleBytes: 4096,
        remainingFreeBytes: null,
        recycleBinNote: 'Item dipindahkan ke Recycle Bin Windows.',
        results: [],
      },
    });

    render(<CleanupView />);
    const reportRow = screen.getByText(/Dipindah ke Recycle Bin:/i);
    expect(reportRow).toHaveTextContent('4.0 KB');
    expect(reportRow).toHaveTextContent('Ruang kembali: 0 B');
  });
});
