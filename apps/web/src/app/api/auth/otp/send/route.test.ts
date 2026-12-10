import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { POST } from './route';

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }));

const signInWithOtp = vi.fn();
const mockedCreateClient = vi.mocked(createClient);

function createRequest(body: unknown) {
  return new NextRequest('http://localhost/api/auth/otp/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/auth/otp/send', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    signInWithOtp.mockResolvedValue({ data: {}, error: null });
    mockedCreateClient.mockResolvedValue({ auth: { signInWithOtp } } as never);
  });

  it('sends an email OTP with user creation enabled and a generic response', async () => {
    const response = await POST(createRequest({ method: 'email', email: ' Student@Example.com ' }));

    expect(response.status).toBe(200);
    expect(signInWithOtp).toHaveBeenCalledWith({
      email: 'student@example.com',
      options: { shouldCreateUser: true },
    });
    expect(await response.json()).toEqual({
      message: 'If this email can be used, a verification code has been sent.',
    });
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('normalizes Pakistani phone numbers before sending SMS', async () => {
    const response = await POST(createRequest({ method: 'phone', phone: '0300 1234567' }));

    expect(response.status).toBe(200);
    expect(signInWithOtp).toHaveBeenCalledWith({ phone: '+923001234567' });
    expect(await response.json()).toEqual({
      message: 'If this number can be used, a verification code has been sent.',
    });
  });

  it.each([
    {},
    { method: 'email', email: 'not-an-email' },
    { method: 'phone', phone: '0421234567' },
    { method: 'sms', phone: '03001234567' },
  ])('rejects invalid input %#', async body => {
    const response = await POST(createRequest(body));

    expect(response.status).toBe(400);
    expect(mockedCreateClient).not.toHaveBeenCalled();
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('maps provider rate limits without exposing provider details', async () => {
    signInWithOtp.mockResolvedValue({
      data: {},
      error: { code: 'over_sms_send_rate_limit', message: 'SMS rate limit exceeded' },
    });
    const response = await POST(createRequest({ method: 'phone', phone: '03001234567' }));

    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ error: 'Too many requests. Please wait before trying again.' });
  });

  it('maps disabled providers to a generic unavailable response', async () => {
    signInWithOtp.mockResolvedValue({
      data: {},
      error: { code: 'phone_provider_disabled', message: 'Unsupported phone provider' },
    });
    const response = await POST(createRequest({ method: 'phone', phone: '03001234567' }));

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      error: 'Verification is currently unavailable for this sign-in method.',
    });
  });

  it('returns a configuration error when Supabase is unavailable', async () => {
    mockedCreateClient.mockRejectedValue(new Error('SUPABASE_NOT_CONFIGURED'));
    const response = await POST(createRequest({ method: 'email', email: 'student@example.com' }));

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'Authentication is not configured.' });
  });
});
