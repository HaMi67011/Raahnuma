// AI Providers - Gemini and Groq adapters
import { AIEvalInput, ProviderResult } from '@raahnuma/schema';

export interface LlmProvider {
  id: 'gemini' | 'groq';
  evaluate(input: AIEvalInput, opts: { timeoutMs: number }): Promise<ProviderResult>;
}

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-1.5-flash';
const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';

const GROQ_MODEL = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile';
const GROQ_BASE_URL = 'https://api.groq.com/openai/v1';

export async function createGeminiProvider(): Promise<LlmProvider> {
  return {
    id: 'gemini',
    async evaluate(input, { timeoutMs }) {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return { ok: false, kind: 'bad_request' };
      }

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const response = await fetch(
          `${GEMINI_BASE_URL}/models/${GEMINI_MODEL}:generateContent?key=${apiKey}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: JSON.stringify(input) }] }],
              generationConfig: {
                responseMimeType: 'application/json',
                temperature: 0.3,
              },
            }),
            signal: controller.signal,
          }
        );

        clearTimeout(timeout);

        if (!response.ok) {
          if (response.status === 429) {
            const retryAfter = response.headers.get('retry-after');
            return { ok: false, kind: 'rate_limited', retryAfterSec: retryAfter ? parseInt(retryAfter, 10) : 60 };
          }
          return { ok: false, kind: response.status >= 500 ? 'server' : 'bad_request' };
        }

        const data = await response.json() as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
        };
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
        
        if (!text) {
          return { ok: false, kind: 'bad_request' };
        }

        let json;
        try {
          json = JSON.parse(text);
        } catch {
          return { ok: false, kind: 'bad_request' };
        }

        return {
          ok: true,
          json,
          usage: {
            inputTokens: data.usageMetadata?.promptTokenCount || 0,
            outputTokens: data.usageMetadata?.candidatesTokenCount || 0,
          },
          rate: {},
        };
      } catch (error) {
        clearTimeout(timeout);
        if (error instanceof Error && error.name === 'AbortError') {
          return { ok: false, kind: 'timeout' };
        }
        return { ok: false, kind: 'server' };
      }
    },
  };
}

export async function createGroqProvider(): Promise<LlmProvider> {
  return {
    id: 'groq',
    async evaluate(input, { timeoutMs }) {
      const apiKey = process.env.GROQ_API_KEY;
      if (!apiKey) {
        return { ok: false, kind: 'bad_request' };
      }

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const response = await fetch(`${GROQ_BASE_URL}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey}`
          },
          body: JSON.stringify({
            model: GROQ_MODEL,
            messages: [{ role: 'user', content: JSON.stringify(input) }],
            response_format: { type: 'json_object' },
            temperature: 0.3,
          }),
          signal: controller.signal,
        });

        clearTimeout(timeout);

        if (!response.ok) {
          if (response.status === 429) {
            const retryAfter = response.headers.get('retry-after');
            return { ok: false, kind: 'rate_limited', retryAfterSec: retryAfter ? parseInt(retryAfter, 10) : 60 };
          }
          return { ok: false, kind: response.status >= 500 ? 'server' : 'bad_request' };
        }

        const data = await response.json() as {
          choices?: Array<{ message?: { content?: string } }>;
          usage?: { prompt_tokens?: number; completion_tokens?: number };
        };
        const text = data.choices?.[0]?.message?.content;
        
        if (!text) {
          return { ok: false, kind: 'bad_request' };
        }

        let json;
        try {
          json = JSON.parse(text);
        } catch {
          return { ok: false, kind: 'bad_request' };
        }

        return {
          ok: true,
          json,
          usage: {
            inputTokens: data.usage?.prompt_tokens || 0,
            outputTokens: data.usage?.completion_tokens || 0,
          },
          rate: {
            limit: response.headers.get('x-ratelimit-limit'),
            remaining: response.headers.get('x-ratelimit-remaining'),
            reset: response.headers.get('x-ratelimit-reset'),
          },
        };
      } catch (error) {
        clearTimeout(timeout);
        if (error instanceof Error && error.name === 'AbortError') {
          return { ok: false, kind: 'timeout' };
        }
        return { ok: false, kind: 'server' };
      }
    },
  };
}