import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { VerifyOtpSchema, mapOtpVerifyError } from '@/lib/auth/otp';

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  }

  const parsed = VerifyOtpSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Enter a valid destination and six-digit code.' }, {
      status: 400,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  try {
    const supabase = await createClient();
    const input = parsed.data;
    const { data, error } = input.method === 'email'
      ? await supabase.auth.verifyOtp({ email: input.email, token: input.token, type: 'email' })
      : await supabase.auth.verifyOtp({ phone: input.phone, token: input.token, type: 'sms' });

    if (error) {
      const mapped = mapOtpVerifyError(error);
      return NextResponse.json({ error: mapped.message }, {
        status: mapped.status,
        headers: { 'Cache-Control': 'no-store' },
      });
    }

    return NextResponse.json({ user: data.user, session: data.session }, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'SUPABASE_NOT_CONFIGURED') {
      return NextResponse.json({ error: 'Authentication is not configured.' }, {
        status: 503,
        headers: { 'Cache-Control': 'no-store' },
      });
    }
    console.error('Unable to verify OTP:', error);
    return NextResponse.json({ error: 'Unable to verify the code right now.' }, {
      status: 502,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
}
