import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ipcClient } from '@/services/ipc';
import { AboutView } from '@/views/AboutView';

describe('AboutView', () => {
  it('displays synchronized version, license, and GitHub links', async () => {
    render(<AboutView />);

    expect(await screen.findByText('v1.0.0')).toBeInTheDocument();
    expect(screen.getAllByText(/MIT License/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/GitHub Repository/i)).toBeInTheDocument();
    expect(screen.getByText(/Releases & Updates/i)).toBeInTheDocument();
    expect(screen.getByText(/Changelog/i)).toBeInTheDocument();
    expect(screen.getByText(/Report a Bug or Request Feature/i)).toBeInTheDocument();
  });

  it('opens official GitHub URL when a link is clicked', async () => {
    const user = userEvent.setup();
    const openSpy = vi.spyOn(ipcClient, 'openExternalUrl').mockResolvedValue(undefined);
    render(<AboutView />);

    await user.click(screen.getByRole('button', { name: /GitHub Repository/i }));
    expect(openSpy).toHaveBeenCalledWith('https://github.com/asdofficial/aerodisk');
    openSpy.mockRestore();
  });
});
