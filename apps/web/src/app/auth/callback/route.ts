import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getSafeLocalPath } from '@/lib/auth/redirect';

function redirectToLogin(request: NextRequest, next: string, errorCode: string): NextResponse {
  const url = new URL('/login', request.url);
  url.searchParams.set('authError', errorCode);
  url.searchParams.set('callbackUrl', next);
  return NextResponse.redirect(url);
}

export async function GET(request: NextRequest) {
  const next = getSafeLocalPath(request.nextUrl.searchParams.get('next'));
  const code = request.nextUrl.searchParams.get('code');

  if (!code) {
    return redirectToLogin(request, next, 'missing_code');
  }

  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (error) {
      console.error('Auth callback exchange failed:', error.message);
      return redirectToLogin(request, next, 'auth_callback_failed');
    }

    return NextResponse.redirect(new URL(next, request.url));
  } catch (error) {
    if (error instanceof Error && error.message === 'SUPABASE_NOT_CONFIGURED') {
      return redirectToLogin(request, next, 'not_configured');
    }
    console.error('Auth callback failed:', error);
    return redirectToLogin(request, next, 'auth_callback_failed');
  }
}
