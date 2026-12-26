import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import App from '@/App';

describe('AeroDisk App', () => {
  it('renders browser preview state and navigates all views after loading sample dataset', async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(screen.getByText('AeroDisk')).toBeInTheDocument();
    expect(screen.getByText(/^Preview Mode$/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Load Sample Dataset/i }));

    expect(await screen.findByText(/Sample Data \(Preview\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Storage Breakdown/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^Storage Explorer$/i }));
    expect(screen.getByText('Selected Item')).toBeInTheDocument();
    expect(screen.getByText(/6 items/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Large Files/i }));
    expect(screen.getByText(/Largest Files/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Cleanup/i }));
    expect(screen.getByText(/^Safe Cleanup$/i)).toBeInTheDocument();
    expect(screen.getByText(/^Suggested Cleanup$/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^About$/i }));
    expect(await screen.findByText('v1.1.1')).toBeInTheDocument();
    expect(screen.getByText(/GitHub Repository/i)).toBeInTheDocument();
  });
});
