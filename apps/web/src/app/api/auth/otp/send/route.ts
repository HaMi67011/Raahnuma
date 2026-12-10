import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { SendOtpSchema, mapOtpSendError } from '@/lib/auth/otp';

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  }

  const parsed = SendOtpSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Enter a valid email address or Pakistani mobile number.' }, {
      status: 400,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  try {
    const supabase = await createClient();
    const input = parsed.data;
    const { error } = input.method === 'email'
      ? await supabase.auth.signInWithOtp({
          email: input.email,
          options: { shouldCreateUser: true },
        })
      : await supabase.auth.signInWithOtp({ phone: input.phone });

    if (error) {
      const mapped = mapOtpSendError(error);
      return NextResponse.json({ error: mapped.message }, {
        status: mapped.status,
        headers: { 'Cache-Control': 'no-store' },
      });
    }

    return NextResponse.json({
      message: input.method === 'email'
        ? 'If this email can be used, a verification code has been sent.'
        : 'If this number can be used, a verification code has been sent.',
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof Error && error.message === 'SUPABASE_NOT_CONFIGURED') {
      return NextResponse.json({ error: 'Authentication is not configured.' }, {
        status: 503,
        headers: { 'Cache-Control': 'no-store' },
      });
    }
    console.error('Unable to send OTP:', error);
    return NextResponse.json({ error: 'Unable to send a verification code right now.' }, {
      status: 502,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
}
