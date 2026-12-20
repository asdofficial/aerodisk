import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { useAppStore } from '@/store/useAppStore';
import { SecurityView } from '@/views/SecurityView';

describe('SecurityView', () => {
  beforeEach(() => {
    useAppStore.getState().clearSyntheticFixture();
  });

  it('shows Preview Mode guard before sample dataset is loaded', () => {
    render(<SecurityView />);
    expect(screen.getByText('Preview Mode')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Load Sample Dataset/i })).toBeInTheDocument();
  });

  it('runs synthetic security audit and displays cryptominer/masquerade findings', async () => {
    const user = userEvent.setup();
    await useAppStore.getState().loadSyntheticFixture();
    render(<SecurityView />);

    await user.click(screen.getByRole('button', { name: /Run Security Audit/i }));
    expect(await screen.findByText('xmrig-helper.exe')).toBeInTheDocument();
    expect(screen.getByText('svchost.exe')).toBeInTheDocument();
    expect(screen.getByText(/bukan pengganti antivirus\/Windows Defender/i)).toBeInTheDocument();
  });
});
