// Orchestrator - coordinates providers, cache, queue, circuit breakers
import { createHash } from 'node:crypto';
import { AIEvalInput, AIEvalOutput, ProviderResult } from '@raahnuma/schema';
import { validateAIEvalOutput } from './validator';
import { LlmProvider } from './providers';
import type { EvaluationCache } from './cache';
import type { RateLimiter } from './limiter';
import type { EvaluationQueue } from './queue';

export interface OrchestratorOptions {
  providers: LlmProvider[];
  providerOrder: ('gemini' | 'groq')[];
  cache: EvaluationCache;
  limiter: RateLimiter;
  queue: EvaluationQueue;
  circuitBreakers: CircuitBreaker[];
}

export interface CircuitBreaker {
  providerId: 'gemini' | 'groq';
  isOpen: boolean;
  openUntil?: Date;
  recordSuccess(): void;
  recordFailure(retryAfterSec?: number): void;
}

export function createCircuitBreaker(providerId: 'gemini' | 'groq'): CircuitBreaker {
  let openUntil: Date | undefined;
  
  return {
    providerId,
    get isOpen() {
      return openUntil !== undefined && openUntil > new Date();
    },
    recordSuccess() {
      openUntil = undefined;
    },
    recordFailure(retryAfterSec?: number) {
      openUntil = new Date(Date.now() + (retryAfterSec || 60) * 1000);
    },
  };
}

type ProviderResultSuccess = {
  ok: true;
  json: unknown;
  usage: { inputTokens: number; outputTokens: number };
  rate: Record<string, unknown>;
};

type ProviderResultError = {
  ok: false;
  kind: 'rate_limited' | 'timeout' | 'server' | 'bad_request' | 'blocked';
  retryAfterSec?: number;
};

type RateLimitedResult = ProviderResultError & { kind: 'rate_limited' };

function isSuccess(result: ProviderResult): result is ProviderResultSuccess {
  return result.ok === true;
}

function isRateLimited(result: ProviderResult): result is RateLimitedResult {
  return result.ok === false && result.kind === 'rate_limited';
}

function isTimeoutOrServer(result: ProviderResult): boolean {
  return result.ok === false && (result.kind === 'timeout' || result.kind === 'server');
}

export async function evaluateWithOrchestrator(
  input: AIEvalInput,
  options: OrchestratorOptions
): Promise<{ result: AIEvalOutput | null; aiStatus: 'ready' | 'queued' | 'unavailable' | 'skipped' }> {
  const { providers, providerOrder, cache, limiter, queue, circuitBreakers } = options;

  // Generate cache key
  const cacheKey = generateCacheKey(input);
  
  // Check cache
  const cached = await cache.get(cacheKey);
  if (cached) {
    return { result: cached, aiStatus: 'ready' };
  }

  // Check global limiter
  const globalCheck = await limiter.check('global', 'ai');
  if (!globalCheck.allowed) {
    await queue.enqueue({ id: crypto.randomUUID(), input, priority: 0, createdAt: new Date() });
    return { result: null, aiStatus: 'queued' };
  }

  // Try providers in order
  for (const providerId of providerOrder) {
    const provider = providers.find(p => p.id === providerId);
    const circuit = circuitBreakers.find(c => c.providerId === providerId);
    
    if (!provider || circuit?.isOpen) continue;

    const limiterCheck = await limiter.check(providerId, 'global');
    if (!limiterCheck.allowed) continue;

    // Attempt up to 2 times
    for (let attempt = 0; attempt < 2; attempt++) {
      const result = await provider.evaluate(input, { timeoutMs: 30000 });
      
      if (isSuccess(result)) {
        // Validate output
        const validated = validateOutput(result.json, input);
        if (validated) {
          await limiter.increment(providerId, 'global');
          await cache.set(cacheKey, validated);
          circuit?.recordSuccess();
          return { result: validated, aiStatus: 'ready' };
        }
        // Invalid output - will retry
      } else if (isRateLimited(result)) {
        circuit?.recordFailure(result.retryAfterSec ?? 60);
        break; // Try next provider
      } else if (isTimeoutOrServer(result)) {
        // Retry same provider once
        continue;
      } else {
        break; // Bad request - don't retry
      }
    }
  }

  // All providers failed or rate limited
  await queue.enqueue({ id: crypto.randomUUID(), input, priority: 0, createdAt: new Date() });
  return { result: null, aiStatus: 'unavailable' };
}

function generateCacheKey(input: AIEvalInput): string {
  // Hash the input for cache key
  const str = JSON.stringify({
    shortlist: input.shortlist.map(s => s.career_id),
    answers: input.answers.map(a => ({ q: a.question_id, a: a.answer })),
    scores: input.scores,
  });
  return `eval:${createHash('sha256').update(str).digest('hex')}`;
}

function validateOutput(output: unknown, input: AIEvalInput): AIEvalOutput | null {
  return validateAIEvalOutput(output, input);
}