import { NextRequest, NextResponse } from 'next/server';
import { getDegreeCatalogPayload, type DegreeCatalogQuery } from '@/lib/degree-catalog';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const query = Object.fromEntries(request.nextUrl.searchParams.entries()) as DegreeCatalogQuery;
    const payload = await getDegreeCatalogPayload(query);
    return NextResponse.json(payload, {
      headers: {
        'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=3600',
      },
    });
  } catch (error) {
    console.error('Unable to load degree catalog:', error);
    return NextResponse.json(
      { error: 'Degree catalog is temporarily unavailable.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
