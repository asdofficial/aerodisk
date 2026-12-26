import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ipcClient } from '@/services/ipc';
import { AboutView } from '@/views/AboutView';

describe('AboutView', () => {
  it('displays synchronized v1.2.0 version, ASD Open Source Project branding, and GitHub links', async () => {
    render(<AboutView />);

    expect(await screen.findByText('v1.2.0')).toBeInTheDocument();
    expect(screen.getAllByText(/ASD Open Source Project/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Lisensi MIT/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Repositori GitHub/i)).toBeInTheDocument();
    expect(screen.getByText(/Rilis & Pembaruan/i)).toBeInTheDocument();
    expect(screen.getByText(/Catatan Perubahan/i)).toBeInTheDocument();
    expect(screen.getByText(/Laporkan Bug atau Saran Fitur/i)).toBeInTheDocument();
  });

  it('opens official GitHub URL when a link is clicked', async () => {
    const user = userEvent.setup();
    const openSpy = vi.spyOn(ipcClient, 'openExternalUrl').mockResolvedValue(undefined);
    render(<AboutView />);

    await user.click(screen.getByRole('button', { name: /Repositori GitHub/i }));
    expect(openSpy).toHaveBeenCalledWith('https://github.com/asdofficial/aerodisk');
    openSpy.mockRestore();
  });

  it('checks for updates and shows download, SHA256SUMS, and Authenticode note when newer version exists', async () => {
    const user = userEvent.setup();
    const checkSpy = vi.spyOn(ipcClient, 'checkForUpdates').mockResolvedValue({
      currentVersion: '1.2.0',
      latestVersion: '1.3.0',
      updateAvailable: true,
      releaseUrl: 'https://github.com/asdofficial/aerodisk/releases/tag/v1.3.0',
      downloadUrl: 'https://github.com/asdofficial/aerodisk/releases/download/v1.3.0/AeroDisk.exe',
      checksumsUrl:
        'https://github.com/asdofficial/aerodisk/releases/download/v1.3.0/SHA256SUMS.txt',
      expectedSha256: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      authenticodeNote: 'Verifikasi SHA-256 terhadap SHA256SUMS.txt resmi.',
      publishedAt: '2026-12-27T00:00:00Z',
      releaseNotes: 'Pemindaian lebih cepat',
      checkedAt: '2026-12-26T15:00:00Z',
    });
    const openSpy = vi.spyOn(ipcClient, 'openExternalUrl').mockResolvedValue(undefined);

    render(<AboutView />);
    await user.click(screen.getByRole('button', { name: /Cek Update/i }));

    expect(await screen.findByText(/AeroDisk v1\.3\.0 tersedia/i)).toBeInTheDocument();
    expect(screen.getByText(/SHA-256 \(AeroDisk\.exe\): aaaa/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /SHA256SUMS\.txt/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Unduh Update/i }));
    expect(openSpy).toHaveBeenCalledWith(
      'https://github.com/asdofficial/aerodisk/releases/download/v1.3.0/AeroDisk.exe',
    );

    checkSpy.mockRestore();
    openSpy.mockRestore();
  });

  it('shows up-to-date status and clears stale result if a subsequent check fails', async () => {
    const user = userEvent.setup();
    const checkSpy = vi
      .spyOn(ipcClient, 'checkForUpdates')
      .mockResolvedValueOnce({
        currentVersion: '1.2.0',
        latestVersion: '1.2.0',
        updateAvailable: false,
        releaseUrl: 'https://github.com/asdofficial/aerodisk/releases/tag/v1.2.0',
        downloadUrl: null,
        checksumsUrl: null,
        expectedSha256: null,
        authenticodeNote: 'Verifikasi SHA-256.',
        publishedAt: '2026-12-26T00:00:00Z',
        releaseNotes: null,
        checkedAt: '2026-12-26T15:00:00Z',
      })
      .mockRejectedValueOnce(new Error('network error'));

    render(<AboutView />);
    await user.click(screen.getByRole('button', { name: /Cek Update/i }));
    expect(await screen.findByText(/Aplikasi sudah versi terbaru \(v1\.2\.0\)/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Cek Update/i }));
    expect(await screen.findByText(/Gagal memeriksa pembaruan saat ini/i)).toBeInTheDocument();
    expect(screen.queryByText(/Aplikasi sudah versi terbaru/i)).not.toBeInTheDocument();

    checkSpy.mockRestore();
  });
});
