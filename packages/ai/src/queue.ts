// Queue - processes AI jobs within budget
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { AIEvalInput } from '@raahnuma/schema';

let supabase: SupabaseClient | undefined;

function getSupabaseClient() {
  if (!supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error('Supabase queue is not configured');
    supabase = createClient(url, key);
  }
  return supabase;
}

export interface QueuedJob {
  id: string;
  input: AIEvalInput;
  priority: number;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  attempts: number;
  provider?: 'gemini' | 'groq';
  createdAt: Date;
  updatedAt: Date;
}

export interface EvaluationQueue {
  enqueue(job: Omit<QueuedJob, 'status' | 'attempts' | 'updatedAt'>): Promise<void>;
  process(batchSize: number): Promise<number>;
  getPending(limit: number): Promise<QueuedJob[]>;
}

export function createSupabaseQueue(): EvaluationQueue {
  return {
    async enqueue(job) {
      const { error } = await getSupabaseClient().from('ai_jobs').insert({
        id: job.id,
        input: job.input,
        priority: job.priority,
        status: 'pending',
        attempts: 0,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
      if (error) throw error;
    },

    async getPending(limit: number) {
      const { data, error } = await getSupabaseClient()
        .from('ai_jobs')
        .select('*')
        .eq('status', 'pending')
        .order('priority', { ascending: false })
        .order('created_at', { ascending: true })
        .limit(limit);

      if (error) throw error;
      return (data || []) as QueuedJob[];
    },

    async process(_batchSize: number) {
      throw new Error('AI job processing requires a configured orchestrator; pending jobs were left unchanged');
    },
  };
}