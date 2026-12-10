import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { getDegreeDetails } from '@/lib/degree-catalog';
import { GET } from './route';

vi.mock('@/lib/degree-catalog', () => ({
  getDegreeDetails: vi.fn(),
}));

const mockedGetDegreeDetails = vi.mocked(getDegreeDetails);

describe('GET /api/degrees/[id]', () => {
  beforeEach(() => {
    mockedGetDegreeDetails.mockReset();
  });

  it('returns the joined canonical payload with public cache headers', async () => {
    const payload = {
      generatedAt: '2026-11-25T12:00:00.000Z',
      discipline: { id: 'curr_test' },
      details: [],
      offerings: [],
      coverage: { verifiedUniversities: 0, verifiedPrograms: 0 },
    };
    mockedGetDegreeDetails.mockResolvedValue(payload as unknown as Awaited<ReturnType<typeof getDegreeDetails>>);
    const response = await GET(new NextRequest('http://localhost/api/degrees/curr_test'), {
      params: Promise.resolve({ id: 'curr_test' }),
    });

    expect(response.status).toBe(200);
    expect(mockedGetDegreeDetails).toHaveBeenCalledWith('curr_test');
    expect(await response.json()).toEqual(payload);
    expect(response.headers.get('cache-control')).toContain('s-maxage=300');
  });

  it('returns 404 for an unknown canonical ID', async () => {
    mockedGetDegreeDetails.mockResolvedValue(null);
    const response = await GET(new NextRequest('http://localhost/api/degrees/missing'), {
      params: Promise.resolve({ id: 'missing' }),
    });

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'Degree discipline not found.' });
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('returns a generic 503 when generated data is unavailable', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mockedGetDegreeDetails.mockRejectedValue(new Error('private filesystem detail'));
    const response = await GET(new NextRequest('http://localhost/api/degrees/curr_test'), {
      params: Promise.resolve({ id: 'curr_test' }),
    });

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'Degree details are temporarily unavailable.' });
    expect(response.headers.get('cache-control')).toBe('no-store');
    consoleError.mockRestore();
  });
});
