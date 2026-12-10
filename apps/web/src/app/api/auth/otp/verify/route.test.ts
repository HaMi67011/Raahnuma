import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { POST } from './route';

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }));

const verifyOtp = vi.fn();
const mockedCreateClient = vi.mocked(createClient);
const session = { access_token: 'token', refresh_token: 'refresh' };
const user = { id: 'user-id' };

function createRequest(body: unknown) {
  return new NextRequest('http://localhost/api/auth/otp/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/auth/otp/verify', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    verifyOtp.mockResolvedValue({ data: { user, session }, error: null });
    mockedCreateClient.mockResolvedValue({ auth: { verifyOtp } } as never);
  });

  it('verifies an email OTP and returns the new session', async () => {
    const response = await POST(createRequest({
      method: 'email',
      email: ' Student@Example.com ',
      token: ' 123456 ',
    }));

    expect(response.status).toBe(200);
    expect(verifyOtp).toHaveBeenCalledWith({
      email: 'student@example.com',
      token: '123456',
      type: 'email',
    });
    expect(await response.json()).toEqual({ user, session });
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('normalizes the phone number for SMS verification', async () => {
    const response = await POST(createRequest({
      method: 'phone',
      phone: '+92 (300) 1234567',
      token: '123456',
    }));

    expect(response.status).toBe(200);
    expect(verifyOtp).toHaveBeenCalledWith({
      phone: '+923001234567',
      token: '123456',
      type: 'sms',
    });
  });

  it.each(['12345', '1234567', 'abcdef', '12 3456'])('rejects invalid token %s', async token => {
    const response = await POST(createRequest({ method: 'email', email: 'student@example.com', token }));

    expect(response.status).toBe(400);
    expect(verifyOtp).not.toHaveBeenCalled();
  });

  it('returns a generic invalid or expired code error', async () => {
    verifyOtp.mockResolvedValue({
      data: {},
      error: { code: 'otp_expired', message: 'Email link is invalid or has expired' },
    });
    const response = await POST(createRequest({
      method: 'email',
      email: 'student@example.com',
      token: '123456',
    }));

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: 'That code is invalid or expired. Request a new code and try again.',
    });
  });

  it('maps provider failures without exposing internal details', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mockedCreateClient.mockRejectedValue(new Error('private provider detail'));
    const response = await POST(createRequest({
      method: 'phone',
      phone: '03001234567',
      token: '123456',
    }));

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: 'Unable to verify the code right now.' });
    consoleError.mockRestore();
  });
});
