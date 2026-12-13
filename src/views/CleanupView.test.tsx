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
            explanation: 'Protected',
            recommendedAction: 'Do not delete',
            cleanupEligible: false,
            preconditions: [],
            exclusions: [],
            consequences: 'Breaks Windows',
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
        createdAt: '2026-12-13T00:00:00Z',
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
            consequences: 'Regenerated',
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

    const protectedCheckbox = screen.getByLabelText('Select WinSxS');
    expect(protectedCheckbox).toBeDisabled();
    expect(screen.getAllByText('Protected').length).toBeGreaterThanOrEqual(1);

    await user.click(screen.getByRole('button', { name: /Confirm & Execute/i }));
    expect(screen.getAllByText('Type DELETE to confirm permanent deletion.').length).toBeGreaterThanOrEqual(2);
    expect(executeSpy).not.toHaveBeenCalled();

    await user.type(screen.getByPlaceholderText('DELETE'), 'DELETE');
    await user.click(screen.getByRole('button', { name: /Confirm & Execute/i }));
    expect(executeSpy).toHaveBeenCalledWith(true, true);
  });
});
