import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { getAdmissionsPayload } from '@/lib/admissions';
import { GET } from './route';

vi.mock('@/lib/admissions', () => ({
  getAdmissionsPayload: vi.fn(),
}));

const mockedGetAdmissionsPayload = vi.mocked(getAdmissionsPayload);

describe('GET /api/admissions', () => {
  beforeEach(() => {
    mockedGetAdmissionsPayload.mockReset();
  });

  it('forwards validated catalog filters and returns cacheable public data', async () => {
    mockedGetAdmissionsPayload.mockResolvedValue({ summary: { programs: 1 } } as Awaited<ReturnType<typeof getAdmissionsPayload>>);
    const request = new NextRequest('http://localhost/api/admissions?university=nust&status=open&deadline=next_7_days');
    const response = await GET(request);

    expect(response.status).toBe(200);
    expect(mockedGetAdmissionsPayload).toHaveBeenCalledWith({ university: 'nust', status: 'open', deadline: 'next_7_days' });
    expect(await response.json()).toEqual({ summary: { programs: 1 } });
    expect(response.headers.get('cache-control')).toContain('s-maxage=300');
  });

  it('returns a generic unavailable response without leaking data errors', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mockedGetAdmissionsPayload.mockRejectedValue(new Error('private filesystem detail'));
    const response = await GET(new NextRequest('http://localhost/api/admissions'));

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'Admissions catalog is temporarily unavailable.' });
    expect(response.headers.get('cache-control')).toBe('no-store');
    consoleError.mockRestore();
  });
});
