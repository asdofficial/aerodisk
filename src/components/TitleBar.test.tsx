import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { TitleBar } from '@/components/TitleBar';
import { useAppStore } from '@/store/useAppStore';

describe('TitleBar', () => {
  beforeEach(() => {
    useAppStore.getState().clearSyntheticFixture();
  });

  it('renders AeroDisk brand and hides native window controls in browser preview', () => {
    render(<TitleBar />);
    expect(screen.getByText('AeroDisk')).toBeInTheDocument();
    expect(screen.queryByLabelText('Minimize window')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Close window')).not.toBeInTheDocument();
  });

  it('shows Sample Data (Preview) and human-readable skipped summary when fixture is active', async () => {
    await useAppStore.getState().loadSyntheticFixture();
    render(<TitleBar />);
    expect(screen.getByText('Sample Data (Preview)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Exit preview/i })).toBeInTheDocument();
    expect(screen.getByText('4 protected items skipped')).toBeInTheDocument();
  });
});
