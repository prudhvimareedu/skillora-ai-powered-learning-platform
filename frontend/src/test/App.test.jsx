import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import App from '../App';
import { PasswordInput } from '../components/PasswordInput';

vi.mock('../services/api', () => ({
  API_BASE_URL: '',
  tokenStorage: {
    getAccess: () => null,
    getRefresh: () => null,
    setTokens: () => {},
    clear: () => {},
  },
  api: {
    get: vi.fn((url) => {
      if (url === '/api/subscriptions/plans') {
        return Promise.resolve({
          data: {
            plans: [
              { code: 'free', name: 'Free', price_inr: 0, description: 'Starter', features: ['AI Chat: 5 requests/day'], is_recommended: false },
              { code: 'pro', name: 'Pro', price_inr: 19, description: 'Best value', features: ['AI Chat: 25 requests/day'], is_recommended: true },
            ],
          },
        });
      }
      return Promise.resolve({
        data: { site_name: 'Skillora', tagline: 'Learn. Improve. Achieve.', support_email: 'support@skillora.app', maintenance_mode: false },
      });
    }),
    post: vi.fn(),
    put: vi.fn(),
  },
  getErrorMessage: (e) => e?.message || 'error',
  streamSSE: vi.fn(),
}));

describe('Skillora UI & Auth', () => {
  it('opens in Light Mode by default with unified User and Admin entry options', async () => {
    localStorage.clear();
    render(<App />);
    expect(await screen.findByText(/YOUR PERSONAL AI LEARNING SPACE/i)).toBeInTheDocument();
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(screen.getAllByText(/Continue as User/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Continue as Admin/i).length).toBeGreaterThan(0);
    // Pricing MUST NOT appear to public visitors or on login/register pages
    expect(screen.queryByText(/RECOMMENDED/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/₹19/)).not.toBeInTheDocument();
  });

  it('toggles password visibility with eye icon', () => {
    render(<PasswordInput value="secret123" onChange={() => {}} placeholder="Enter password" />);
    const input = screen.getByPlaceholderText('Enter password');
    expect(input).toHaveAttribute('type', 'password');
    const toggle = screen.getByRole('button', { name: /show password/i });
    fireEvent.click(toggle);
    expect(input).toHaveAttribute('type', 'text');
    fireEvent.click(screen.getByRole('button', { name: /hide password/i }));
    expect(input).toHaveAttribute('type', 'password');
  });
});
