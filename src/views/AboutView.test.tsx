import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ipcClient } from '@/services/ipc';
import { AboutView } from '@/views/AboutView';

describe('AboutView', () => {
  it('displays synchronized version, license, and GitHub links', async () => {
    render(<AboutView />);

    expect(await screen.findByText('v1.1.1')).toBeInTheDocument();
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

  it('checks for updates and shows download action when newer version exists', async () => {
    const user = userEvent.setup();
    const checkSpy = vi.spyOn(ipcClient, 'checkForUpdates').mockResolvedValue({
      currentVersion: '1.1.1',
      latestVersion: '1.2.0',
      updateAvailable: true,
      releaseUrl: 'https://github.com/asdofficial/aerodisk/releases/tag/v1.2.0',
      downloadUrl: 'https://github.com/asdofficial/aerodisk/releases/download/v1.2.0/AeroDisk.exe',
      publishedAt: '2026-12-21T00:00:00Z',
      releaseNotes: 'Faster scanning',
      checkedAt: '2026-12-20T12:00:00Z',
    });
    const openSpy = vi.spyOn(ipcClient, 'openExternalUrl').mockResolvedValue(undefined);

    render(<AboutView />);
    await user.click(screen.getByRole('button', { name: /Check for Updates/i }));

    expect(await screen.findByText(/AeroDisk v1\.2\.0 is available/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Download Update/i }));
    expect(openSpy).toHaveBeenCalledWith(
      'https://github.com/asdofficial/aerodisk/releases/download/v1.2.0/AeroDisk.exe',
    );

    checkSpy.mockRestore();
    openSpy.mockRestore();
  });

  it('shows up-to-date status and clears stale result if a subsequent check fails', async () => {
    const user = userEvent.setup();
    const checkSpy = vi
      .spyOn(ipcClient, 'checkForUpdates')
      .mockResolvedValueOnce({
        currentVersion: '1.1.1',
        latestVersion: '1.1.1',
        updateAvailable: false,
        releaseUrl: 'https://github.com/asdofficial/aerodisk/releases/tag/v1.1.1',
        downloadUrl: null,
        publishedAt: '2026-12-26T00:00:00Z',
        releaseNotes: null,
        checkedAt: '2026-12-26T07:00:00Z',
      })
      .mockRejectedValueOnce(new Error('network error'));

    render(<AboutView />);
    await user.click(screen.getByRole('button', { name: /Check for Updates/i }));
    expect(await screen.findByText(/You're up to date \(v1\.1\.1\)/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Check for Updates/i }));
    expect(await screen.findByText(/Could not check for updates right now/i)).toBeInTheDocument();
    expect(screen.queryByText(/You're up to date/i)).not.toBeInTheDocument();

    checkSpy.mockRestore();
  });
});
