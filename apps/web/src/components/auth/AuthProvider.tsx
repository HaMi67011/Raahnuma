'use client';

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { buildOAuthCallbackUrl } from '@/lib/auth/redirect';
import type { UserProfile } from '@raahnuma/schema';

interface AuthUser {
  id: string;
  email: string | undefined;
  email_confirmed_at: string | null | undefined;
  phone: string | null | undefined;
  phone_confirmed_at: string | null | undefined;
  created_at: string;
  updated_at: string | undefined;
  last_sign_in_at: string | null | undefined;
  app_metadata: Record<string, unknown>;
  user_metadata: Record<string, unknown>;
}

interface AuthContextType {
  user: AuthUser | null;
  profile: UserProfile | null;
  loading: boolean;
  configured: boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signUp: (email: string, password: string, fullName?: string) => Promise<{ error: string | null }>;
  signInWithGoogle: (next: string) => Promise<{ error: string | null }>;
  sendEmailOtp: (email: string) => Promise<{ error: string | null }>;
  sendPhoneOtp: (phone: string) => Promise<{ error: string | null }>;
  verifyEmailOtp: (email: string, token: string) => Promise<{ error: string | null }>;
  verifyPhoneOtp: (phone: string, token: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

async function postAuthRequest(path: string, body: unknown): Promise<{ error: string | null }> {
  try {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await response.json().catch(() => ({}));
    if (typeof data.error === 'string') return { error: data.error };
    if (!response.ok) return { error: 'Unable to complete authentication right now.' };
    return { error: null };
  } catch {
    return { error: 'Unable to reach the authentication service.' };
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const configured = isSupabaseConfigured();
  const [supabase] = useState(() => configured ? createClient() : null);

  const fetchSession = useCallback(async () => {
    if (!supabase) {
      setUser(null);
      setProfile(null);
      setLoading(false);
      return;
    }

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        setUser({
          id: user.id,
          email: user.email ?? '',
          email_confirmed_at: user.email_confirmed_at,
          phone: user.phone,
          phone_confirmed_at: user.phone_confirmed_at,
          created_at: user.created_at,
          updated_at: user.updated_at,
          last_sign_in_at: user.last_sign_in_at,
          app_metadata: user.app_metadata,
          user_metadata: user.user_metadata,
        });
        const { data: profile } = await supabase
          .from('user_profiles')
          .select('*')
          .eq('user_id', user.id)
          .single();
        setProfile(profile);
      } else {
        setUser(null);
        setProfile(null);
      }
    } catch (error) {
      console.error('Unable to load auth session:', error);
      setUser(null);
      setProfile(null);
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    void fetchSession();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        setUser({
          id: session.user.id,
          email: session.user.email ?? '',
          email_confirmed_at: session.user.email_confirmed_at,
          phone: session.user.phone,
          phone_confirmed_at: session.user.phone_confirmed_at,
          created_at: session.user.created_at,
          updated_at: session.user.updated_at,
          last_sign_in_at: session.user.last_sign_in_at,
          app_metadata: session.user.app_metadata,
          user_metadata: session.user.user_metadata,
        });
        supabase
          .from('user_profiles')
          .select('*')
          .eq('user_id', session.user.id)
          .single()
          .then(({ data }) => setProfile(data));
      } else {
        setUser(null);
        setProfile(null);
      }
      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, [supabase, fetchSession]);

  const signIn = async (email: string, password: string) => {
    const result = await postAuthRequest('/api/auth/login', { email, password });
    if (!result.error) await fetchSession();
    return result;
  };

  const signUp = async (email: string, password: string, fullName?: string) => {
    const result = await postAuthRequest('/api/auth/register', { email, password, fullName });
    if (!result.error) await fetchSession();
    return result;
  };

  const signInWithGoogle = async (next: string) => {
    if (!supabase) return { error: 'Authentication is not configured.' };

    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: buildOAuthCallbackUrl(window.location.origin, next),
        },
      });
      return { error: error?.message ?? null };
    } catch {
      return { error: 'Unable to start Google sign-in.' };
    }
  };

  const sendEmailOtp = async (email: string) => {
    return postAuthRequest('/api/auth/otp/send', { method: 'email', email });
  };

  const sendPhoneOtp = async (phone: string) => {
    return postAuthRequest('/api/auth/otp/send', { method: 'phone', phone });
  };

  const verifyEmailOtp = async (email: string, token: string) => {
    const result = await postAuthRequest('/api/auth/otp/verify', { method: 'email', email, token });
    if (!result.error) await fetchSession();
    return result;
  };

  const verifyPhoneOtp = async (phone: string, token: string) => {
    const result = await postAuthRequest('/api/auth/otp/verify', { method: 'phone', phone, token });
    if (!result.error) await fetchSession();
    return result;
  };

  const signOut = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    setUser(null);
    setProfile(null);
  };

  const refresh = async () => {
    await fetchSession();
  };

  return (
    <AuthContext.Provider value={{
      user,
      profile,
      loading,
      configured,
      signIn,
      signUp,
      signInWithGoogle,
      sendEmailOtp,
      sendPhoneOtp,
      verifyEmailOtp,
      verifyPhoneOtp,
      signOut,
      refresh,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}