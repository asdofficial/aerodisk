import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { useAppStore } from '@/store/useAppStore';
import { RepairView } from '@/views/RepairView';

describe('RepairView', () => {
  beforeEach(() => {
    useAppStore.getState().clearSyntheticFixture();
  });

  it('shows Preview Mode guard before sample dataset is loaded', () => {
    render(<RepairView />);
    expect(screen.getByText('Preview Mode')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Load Sample Dataset/i })).toBeInTheDocument();
  });

  it('renders crash diagnostics, repair tools, and gates run behind confirmation checkbox', async () => {
    const user = userEvent.setup();
    await useAppStore.getState().loadSyntheticFixture();
    render(<RepairView />);

    expect(
      await screen.findByText('SFC /scannow (System File Checker)'),
    ).toBeInTheDocument();
    expect(screen.getByText(/Terdeteksi Error Disk \/ NTFS/i)).toBeInTheDocument();
    expect(screen.getByText(/HP Pavilion Gaming Laptop 15-ec1xxx/i)).toBeInTheDocument();
    expect(screen.getByText(/Battery Health: 54\.1%/i)).toBeInTheDocument();
    expect(screen.getByText(/ACPI \/ BIOS Firmware Error \(0xA5\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Butuh langkah BIOS \/ Hardware/i)).toBeInTheDocument();

    const detailButtons = screen.getAllByRole('button', {
      name: /Penjelasan & Kapan Dipakai/i,
    });
    await user.click(detailButtons[0]);
    expect(screen.getByText(/Cara kerja:/i)).toBeInTheDocument();

    const runButtons = screen.getAllByRole('button', { name: /Run Tool/i });
    await user.click(runButtons[0]);

    const confirmBtn = screen.getByRole('button', { name: /Confirm & Run/i });
    expect(confirmBtn).toBeDisabled();

    await user.click(screen.getByRole('checkbox'));
    expect(confirmBtn).toBeEnabled();
  });
});
