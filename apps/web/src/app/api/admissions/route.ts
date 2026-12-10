import { NextRequest, NextResponse } from 'next/server';
import { getAdmissionsPayload, type AdmissionsQuery } from '@/lib/admissions';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const query = Object.fromEntries(request.nextUrl.searchParams.entries()) as AdmissionsQuery;
    const payload = await getAdmissionsPayload(query);
    return NextResponse.json(payload, {
      headers: {
        'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=3600',
      },
    });
  } catch (error) {
    console.error('Unable to load admissions catalog:', error);
    return NextResponse.json(
      { error: 'Admissions catalog is temporarily unavailable.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
