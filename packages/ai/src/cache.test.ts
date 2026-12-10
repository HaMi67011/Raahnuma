import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AIEvalOutput } from '@raahnuma/schema';
import { createInMemoryCache } from './cache';
import { createCircuitBreaker } from './orchestrator';
import { createSupabaseQueue } from './queue';

const output: AIEvalOutput = {
  top3: [1, 2, 3].map(rank => ({
    rank,
    career_id: `career-${rank}`,
    why: ['Reason one', 'Reason two'],
    evidence: [],
    gaps: [],
    next_steps: [],
    confidence: 'medium',
    deviation_note: null,
  })),
  not_a_fit_note: null,
  insufficient_data: false,
};

afterEach(() => {
  vi.useRealTimers();
});

describe('AI support utilities', () => {
  it('round-trips evaluations in the in-memory cache', async () => {
    const cache = createInMemoryCache();
    expect(await cache.get('missing')).toBeNull();
    await cache.set('key', output);
    expect(await cache.get('key')).toEqual(output);
  });

  it('does not mark queued jobs complete without a processor', async () => {
    const queue = createSupabaseQueue();
    await expect(queue.process(10)).rejects.toThrow('pending jobs were left unchanged');
  });

  it('opens a circuit breaker temporarily and clears it after success', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    const breaker = createCircuitBreaker('gemini');
    expect(breaker.isOpen).toBe(false);
    breaker.recordFailure(30);
    expect(breaker.isOpen).toBe(true);
    vi.advanceTimersByTime(31_000);
    expect(breaker.isOpen).toBe(false);
    breaker.recordFailure();
    breaker.recordSuccess();
    expect(breaker.isOpen).toBe(false);
  });
});
