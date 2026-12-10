// Cache - stores AI evaluations by input hash
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { AIEvalOutput } from '@raahnuma/schema';

let supabase: SupabaseClient | undefined;

function getSupabaseClient() {
  if (!supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error('Supabase cache is not configured');
    supabase = createClient(url, key);
  }
  return supabase;
}

export interface EvaluationCache {
  get(key: string): Promise<AIEvalOutput | null>;
  set(key: string, value: AIEvalOutput): Promise<void>;
}

export function createSupabaseCache(): EvaluationCache {
  return {
    async get(key: string) {
      const { data, error } = await getSupabaseClient()
        .from('ai_evaluations')
        .select('output')
        .eq('input_hash', key)
        .eq('validation_status', 'valid')
        .order('created_at', { ascending: false })
        .limit(1)
        .single();

      if (error || !data) return null;
      return data.output as AIEvalOutput;
    },

    async set(key: string, value: AIEvalOutput) {
      const { error } = await getSupabaseClient().from('ai_evaluations').insert({
        input_hash: key,
        output: value,
        validation_status: 'valid',
      });
      if (error) throw error;
    },
  };
}

export function createInMemoryCache(): EvaluationCache {
  const store = new Map<string, AIEvalOutput>();

  return {
    async get(key: string) {
      return store.get(key) ?? null;
    },
    async set(key: string, value: AIEvalOutput) {
      store.set(key, value);
    },
  };
}