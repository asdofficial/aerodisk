import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import App from '@/App';

describe('AeroDisk App', () => {
  it('renders browser preview state, onboarding steps, and navigates all views after loading sample dataset', async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(screen.getByText('AeroDisk')).toBeInTheDocument();
    expect(screen.getByText(/^Mode Preview$/i)).toBeInTheDocument();
    expect(screen.getByText(/Pilih Drive atau Folder/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Muat Data Contoh/i }));

    expect(await screen.findByText(/Data Contoh \(Preview\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Rincian Penyimpanan/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^Jelajah Folder$/i }));
    expect(screen.getByText('Item Terpilih')).toBeInTheDocument();
    expect(screen.getByText(/6 item/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /File Besar/i }));
    expect(screen.getByText(/File Terbesar/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Pembersihan/i }));
    expect(screen.getByText(/^Pembersihan Aman$/i)).toBeInTheDocument();
    expect(screen.getByText(/^Saran Pembersihan$/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^Tentang$/i }));
    expect(await screen.findByText('v1.2.0')).toBeInTheDocument();
    expect(screen.getByText(/Repositori GitHub/i)).toBeInTheDocument();
  });
});
