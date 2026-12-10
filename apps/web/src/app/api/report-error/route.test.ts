import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';

const COOKIE_NAME = 'raahnuma_error_reports';
const validReport = {
  entityType: 'entry test',
  entityId: 'NUST NET',
  message: 'Please verify the current registration window.',
};

function createRequest(body: unknown = validReport, cookie?: string) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (cookie) headers.cookie = `${COOKIE_NAME}=${cookie}`;

  return new NextRequest('http://localhost/api/report-error', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
}

function readStoredReports(response: Awaited<ReturnType<typeof POST>>): unknown[] {
  const value = response.cookies.get(COOKIE_NAME)?.value;
  if (!value) throw new Error('Expected an error-report cookie');
  return JSON.parse(value) as unknown[];
}

describe('error report API', () => {
  it('persists a report in a browser-safe encoded cookie', async () => {
    const response = await POST(createRequest());
    const reports = readStoredReports(response);

    expect(response.status).toBe(200);
    expect(reports).toEqual([expect.objectContaining(validReport)]);
    expect(response.headers.get('set-cookie')).toContain(
      `${COOKIE_NAME}=${encodeURIComponent(JSON.stringify(reports))}`
    );
  });

  it('evicts older reports until the encoded cookie fits', async () => {
    const oldReports = Array.from({ length: 19 }, (_, index) => ({
      ...validReport,
      entityId: `old-report-${index}`,
      message: 'x'.repeat(300),
    }));
    const response = await POST(createRequest(validReport, encodeURIComponent(JSON.stringify(oldReports))));
    const reports = readStoredReports(response);

    expect(response.status).toBe(200);
    expect(reports.length).toBeGreaterThan(0);
    expect(reports.length).toBeLessThan(20);
    expect(reports[0]).not.toMatchObject({ entityId: 'old-report-0' });
    expect(reports.at(-1)).toMatchObject(validReport);
    expect(encodeURIComponent(JSON.stringify(reports)).length).toBeLessThanOrEqual(3500);
  });

  it('returns 413 when a single report cannot fit', async () => {
    const response = await POST(createRequest({ ...validReport, message: '😀'.repeat(500) }));

    expect(response.status).toBe(413);
    expect(response.headers.get('set-cookie')).toBeNull();
  });

  it('recovers from a malformed existing cookie', async () => {
    const response = await POST(createRequest(validReport, 'not-json'));

    expect(response.status).toBe(200);
    expect(readStoredReports(response)).toEqual([expect.objectContaining(validReport)]);
  });
});
