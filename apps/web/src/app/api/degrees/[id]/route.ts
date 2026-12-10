import { NextRequest, NextResponse } from 'next/server';
import { getDegreeDetails } from '@/lib/degree-catalog';

export const dynamic = 'force-dynamic';

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const payload = await getDegreeDetails(id);
    if (!payload) {
      return NextResponse.json(
        { error: 'Degree discipline not found.' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    return NextResponse.json(payload, {
      headers: {
        'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=3600',
      },
    });
  } catch (error) {
    console.error('Unable to load degree details:', error);
    return NextResponse.json(
      { error: 'Degree details are temporarily unavailable.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
