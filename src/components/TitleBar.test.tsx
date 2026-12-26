import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { TitleBar } from '@/components/TitleBar';
import { useAppStore } from '@/store/useAppStore';

describe('TitleBar', () => {
  beforeEach(() => {
    useAppStore.getState().clearSyntheticFixture();
    useAppStore.getState().setTheme('dark');
  });

  it('renders AeroDisk brand, quick theme toggle, and hides native window controls in browser preview', async () => {
    const user = userEvent.setup();
    render(<TitleBar />);
    expect(screen.getByText('AeroDisk')).toBeInTheDocument();
    expect(screen.queryByLabelText('Perkecil jendela')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Tutup aplikasi')).not.toBeInTheDocument();

    const toggleBtn = screen.getByRole('button', { name: /Ganti ke Light Mode/i });
    await user.click(toggleBtn);
    expect(useAppStore.getState().resolvedTheme).toBe('light');
  });

  it('shows Data Contoh (Preview) and Indonesian skipped summary when fixture is active', async () => {
    await useAppStore.getState().loadSyntheticFixture();
    render(<TitleBar />);
    expect(screen.getByText('Data Contoh (Preview)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Keluar preview/i })).toBeInTheDocument();
    expect(screen.getByText('4 item sistem dilewati')).toBeInTheDocument();
  });
});
