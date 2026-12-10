// Rate Limiter - uses database with atomic operations
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let supabase: SupabaseClient | undefined;

function getSupabaseClient() {
  if (!supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error('Supabase rate limiter is not configured');
    supabase = createClient(url, key);
  }
  return supabase;
}

export interface LimiterConfig {
  perUserDaily: number;
  perIpDaily: number;
  burstPerMin: number;
  geminiDaily: number;
  groqDaily: number;
  geminiPerMin: number;
  groqPerMin: number;
}

export interface RateLimiter {
  check(scope: string, key: string): Promise<{ allowed: boolean; retryAfterSec?: number }>;
  increment(scope: string, key: string): Promise<void>;
}

const DEFAULT_CONFIG: LimiterConfig = {
  perUserDaily: 10,
  perIpDaily: 50,
  burstPerMin: 5,
  geminiDaily: 1000,  // 70% of actual limit
  groqDaily: 10000,   // 70% of actual limit
  geminiPerMin: 40,   // 70% of actual RPM
  groqPerMin: 20,     // 70% of actual RPM
};

export async function checkLimit(
  scope: 'user' | 'ip' | 'global',
  key: string,
  provider?: 'gemini' | 'groq',
  config: LimiterConfig = DEFAULT_CONFIG
): Promise<{ allowed: boolean; retryAfterSec?: number }> {
  const now = new Date();
  const windowStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  let limit: number;
  let windowStartKey: Date;

  if (scope === 'global' && provider) {
    limit = provider === 'gemini' ? config.geminiDaily : config.groqDaily;
    windowStartKey = windowStart; // Daily window
    // For per-minute, we'd need a separate check
  } else if (scope === 'user') {
    limit = config.perUserDaily;
    windowStartKey = windowStart;
  } else if (scope === 'ip') {
    limit = config.perIpDaily;
    windowStartKey = windowStart;
  } else {
    return { allowed: true };
  }

  // Atomic check and increment using RPC
  const { data, error } = await getSupabaseClient().rpc('check_and_increment_limit', {
    p_scope: scope,
    p_scope_key: key,
    p_window_start: windowStartKey.toISOString(),
    p_limit: limit,
  });

  if (error) {
    console.error('Limiter error:', error);
    return { allowed: true }; // Fail open
  }

  if (!data.allowed) {
    const retryAfter = data.retry_after_sec || 3600;
    return { allowed: false, retryAfterSec: retryAfter };
  }

  return { allowed: true };
}

export async function incrementLimit(
  _scope: 'user' | 'ip' | 'global',
  _key: string,
  _provider?: 'gemini' | 'groq'
): Promise<void> {
  // The check_and_increment already increments, so this is a no-op
  // In a more complex implementation, this might track tokens
}

// Database function to create (run once):
/*
CREATE OR REPLACE FUNCTION check_and_increment_limit(
  p_scope TEXT,
  p_scope_key TEXT,
  p_window_start TIMESTAMPTZ,
  p_limit INT
) RETURNS TABLE(allowed BOOLEAN, retry_after_sec INT) AS $$
DECLARE
  current_count INT;
BEGIN
  -- Try to insert or update atomically
  INSERT INTO ai_usage (scope, scope_key, window_start, count)
  VALUES (p_scope, p_scope_key, p_window_start, 1)
  ON CONFLICT (scope, scope_key, window_start)
  DO UPDATE SET count = ai_usage.count + 1
  RETURNING count INTO current_count;

  IF current_count > p_limit THEN
    RETURN QUERY SELECT false, EXTRACT(EPOCH FROM (p_window_start + INTERVAL '1 day' - NOW()))::INT;
  ELSE
    RETURN QUERY SELECT true, 0;
  END IF;
END;
$$ LANGUAGE plpgsql;
*/