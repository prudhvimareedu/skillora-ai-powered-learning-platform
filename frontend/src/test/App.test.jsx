import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import App from '../App';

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
      return Promise.resolve({ data: { site_name: 'Skillora', tagline: 'Learn. Improve. Achieve.', support_email: 'prudhvimareedu89@gmail.com', maintenance_mode: false } });
    }),
    post: vi.fn(),
    put: vi.fn(),
  },
  getErrorMessage: (e) => e?.message || 'error',
  streamSSE: vi.fn(),
}));

describe('Skillora App', () => {
  it('renders the public landing page hero and branding', async () => {
    render(<App />);
    expect(await screen.findByText(/YOUR PERSONAL AI LEARNING SPACE/i)).toBeInTheDocument();
    expect(screen.getAllByText(/SKILLORA/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/RECOMMENDED/i)).toBeInTheDocument();
  });
});
