import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { useAppStore } from '@/store/useAppStore';
import { ExplorerView } from '@/views/ExplorerView';

describe('ExplorerView', () => {
  beforeEach(async () => {
    await useAppStore.getState().loadSyntheticFixture();
  });

  it('renders explorer toolbar, sort headers, and Inspector details', () => {
    render(<ExplorerView />);

    expect(screen.getByLabelText('Filter folder saat ini')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Ukuran/i })).toBeInTheDocument();
    expect(screen.getByText('Item Terpilih')).toBeInTheDocument();
  });
});
