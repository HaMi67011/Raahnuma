import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

const ErrorReportSchema = z.object({
  entityType: z.string().min(1).max(100),
  entityId: z.string().min(1).max(500),
  field: z.string().max(100).optional(),
  message: z.string().min(1).max(1000),
});

const ERROR_REPORT_COOKIE = 'raahnuma_error_reports';
const MAX_STORED_REPORTS = 20;
const MAX_ENCODED_COOKIE_LENGTH = 3500;

function readExistingReports(request: NextRequest): unknown[] {
  const rawReports = request.cookies.get(ERROR_REPORT_COOKIE)?.value;
  if (!rawReports) return [];

  try {
    const decodedReports = rawReports.startsWith('%') ? decodeURIComponent(rawReports) : rawReports;
    const existing: unknown = JSON.parse(decodedReports);
    return Array.isArray(existing) ? existing : [];
  } catch {
    return [];
  }
}

function encodedReportsLength(reports: unknown[]): number {
  return encodeURIComponent(JSON.stringify(reports)).length;
}

export async function POST(request: NextRequest) {
  try {
    const body: unknown = await request.json();
    const parsed = ErrorReportSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: 'Invalid request', details: parsed.error.flatten() }, { status: 400 });

    const report = { ...parsed.data, createdAt: new Date().toISOString() };
    const reports = readExistingReports(request).slice(-(MAX_STORED_REPORTS - 1));
    reports.push(report);

    while (reports.length > 0 && encodedReportsLength(reports) > MAX_ENCODED_COOKIE_LENGTH) {
      reports.shift();
    }

    if (reports.length === 0) {
      return NextResponse.json(
        { error: 'Report is too large to save on this device. Please shorten it and try again.' },
        { status: 413 }
      );
    }

    const response = NextResponse.json({ success: true, persisted: 'device', message: 'Report saved on this device. A shared reporting service is not configured yet.' });
    response.cookies.set(ERROR_REPORT_COOKIE, JSON.stringify(reports), { httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', maxAge: 60 * 60 * 24 * 30, path: '/' });
    return response;
  } catch (error) {
    console.error('Error report error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
