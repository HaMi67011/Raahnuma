import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { GET } from './route';

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }));

const exchangeCodeForSession = vi.fn();
const mockedCreateClient = vi.mocked(createClient);

function createRequest(query: string) {
  return new NextRequest(`http://localhost:3000/auth/callback${query}`);
}

describe('GET /auth/callback', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    exchangeCodeForSession.mockResolvedValue({ data: {}, error: null });
    mockedCreateClient.mockResolvedValue({ auth: { exchangeCodeForSession } } as never);
  });

  it('exchanges the OAuth code and redirects to a validated local path', async () => {
    const response = await GET(createRequest('?code=oauth-code&next=%2Fdashboard%3Ftab%3Dsaved'));

    expect(exchangeCodeForSession).toHaveBeenCalledWith('oauth-code');
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe('http://localhost:3000/dashboard?tab=saved');
  });

  it.each(['//evil.example', 'https://evil.example', '/%2Fevil.example', '/%5Cevil.example']) (
    'does not redirect externally for next=%s',
    async next => {
      const response = await GET(createRequest(`?code=oauth-code&next=${encodeURIComponent(next)}`));

      expect(response.headers.get('location')).toBe('http://localhost:3000/');
    }
  );

  it('returns a safe login redirect when the code is missing', async () => {
    const response = await GET(createRequest('?next=%2Fdashboard'));

    expect(exchangeCodeForSession).not.toHaveBeenCalled();
    expect(response.headers.get('location')).toBe(
      'http://localhost:3000/login?authError=missing_code&callbackUrl=%2Fdashboard'
    );
  });

  it('returns a generic login error when the exchange fails', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    exchangeCodeForSession.mockResolvedValue({ data: {}, error: new Error('provider detail') });
    const response = await GET(createRequest('?code=bad-code&next=%2Fdashboard'));

    expect(response.headers.get('location')).toBe(
      'http://localhost:3000/login?authError=auth_callback_failed&callbackUrl=%2Fdashboard'
    );
    consoleError.mockRestore();
  });
});
