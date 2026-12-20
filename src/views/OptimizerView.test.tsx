import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { useAppStore } from '@/store/useAppStore';
import { OptimizerView } from '@/views/OptimizerView';

describe('OptimizerView', () => {
  beforeEach(() => {
    useAppStore.getState().clearSyntheticFixture();
  });

  it('renders tweaks, expandable education details, and gates apply behind confirmation checkbox', async () => {
    const user = userEvent.setup();
    await useAppStore.getState().loadSyntheticFixture();
    render(<OptimizerView />);

    expect(
      await screen.findByText('Matikan Advertising ID & Tailored Experiences'),
    ).toBeInTheDocument();
    expect(screen.getByText(/Tweak yang Sengaja TIDAK Dimasukkan AeroDisk/i)).toBeInTheDocument();

    const detailButtons = screen.getAllByRole('button', {
      name: /Baca Penjelasan Detail/i,
    });
    await user.click(detailButtons[0]);
    expect(screen.getByText(/Apa yang diubah:/i)).toBeInTheDocument();

    const applyButtons = screen.getAllByRole('button', { name: /Apply Optimization/i });
    await user.click(applyButtons[0]);

    const confirmBtn = screen.getByRole('button', { name: /Confirm & Apply/i });
    expect(confirmBtn).toBeDisabled();

    await user.click(screen.getByRole('checkbox'));
    expect(confirmBtn).toBeEnabled();
  });
});
