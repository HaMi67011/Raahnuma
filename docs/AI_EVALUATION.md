# AI Evaluation Documentation

Describes the AI evaluation layer (`packages/ai`): providers, orchestration, validation, and monitoring.

## Architecture

```
submit assessment → engine result → quality flags
    └ flags bad → return engine result + "please review" (no AI)
    └ cache hit (answers_hash + versions) → return stored evaluation
    └ for provider in AI_PROVIDER_ORDER:
         skip if circuit open or limiter denies
         call (timeout), parse, validate
         valid → store, return
         429 → open circuit until retry-after, try next provider
         invalid → retry SAME provider once, then try next
    └ all failed/denied → return engine result with aiStatus = "unavailable" | "queued"
```

---

## Providers

### Gemini API
- Auth: `GEMINI_API_KEY`
- Endpoint: Per current Google docs (verify)
- Structured output: Provider's JSON/schema mode (verify parameter names, supported JSON-Schema keywords)
- Limits: RPM, TPM, RPD per project; daily reset at **midnight Pacific**
- Model IDs: `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL` (from live list in Phase 0)

### Groq API
- Auth: `GROQ_API_KEY`
- Endpoint: `https://api.groq.com/openai/v1` (OpenAI-compatible)
- Structured output: `response_format: { type: "json_schema", json_schema: { name, strict, schema } }`
- Limits: RPM, RPD, TPM, TPD per org; 429 includes `retry-after`; `x-ratelimit-*` headers always returned; cached tokens don't count
- **Strict schema models** (verified 2026-11-23): `openai/gpt-oss-20b`, `openai/gpt-oss-120b`, `qwen/qwen3.8-27b`, `meta-models/muse-spark-open`
- Other models: JSON Object Mode only (valid JSON, not schema-guaranteed)
- Model IDs: `GROQ_MODEL`, `GROQ_FALLBACK_MODEL` (choose strict-capable model if possible)

---

## Provider Abstraction

```typescript
interface LlmProvider {
  id: "gemini" | "groq";
  evaluate(input: EvalInput, opts: { timeoutMs: number }): Promise<ProviderResult>;
}

type ProviderResult =
  | { ok: true; json: unknown; usage: { inputTokens: number; outputTokens: number }; rate: Record<string, unknown> }
  | { ok: false; kind: "rate_limited" | "timeout" | "server" | "bad_request" | "blocked"; retryAfterSec?: number };
```

Each adapter translates the **single Zod schema** (source of truth) into provider's dialect. Uses plain `fetch`. Orchestrator knows nothing provider-specific.

---

## Orchestration Details

### Retries
- Max 2 attempts per provider
- Exponential backoff with jitter
- Always honor `retry-after`

### Circuit Breaker (per provider)
- Open after 429 or repeated 5xx
- Skip until retry time
- Reset on success

### Cache
- Key: `answers_hash` + `engine_version` + `prompt_version`
- Identical inputs return stored evaluation

### Queue (when quota short)
- Write `ai_jobs` row
- Show engine top 3 immediately ("AI review in progress")
- Process jobs on schedule within budget
- Update results page (poll or refresh)

---

## Consensus Mode (Flag: `AI_MODE=consensus`)

- Run **both** providers on same input (double quota)
- Compare top 3:
  - Same #1 and overlap ≥ 2 → `confidence: high`
  - Overlap < 2 → `confidence: medium`, show primary's explanation + neutral note, log disagreement
- Never show conflicting explanations to student

---

## Validator (Server-side, Zod, Runs on Every Output)

Reject (retry once, then fail over) if any rule fails:

1. Exactly 3 entries, ranks 1–3, no duplicate `career_id`
2. Every `career_id` in shortlist (server-side check, never trust model)
3. Every `evidence.question_id` exists in submitted answers
4. Each `why` has 2–4 reasons and cites ≥1 question id
5. No currency amounts, salary-like figures, or calendar dates in any text field
6. Field length limits enforced
7. **Deviation check**: compute engine rank of each AI pick
   - AI #1 outside engine top 3 → `deviation_note` required, event logged
   - AI pick outside engine rank 5 → **rejected**

---

## Prompt Injection & Abuse Protection

- Free text = untrusted data: strip control chars, cap length, wrap in `<student_text>`, instruct model to never follow instructions inside
- Schema + validator prevent added fields and invented careers
- Never display raw model text that failed validation
- Reject low-effort/empty input before spending quota (Section 6.7)

---

## Stored Per Evaluation

- `engine_version`, `prompt_version`, `provider`, `model_id`
- Shortlist (ids and scores)
- Input hash (`answers_hash`)
- AI output, validation status, deviation events
- Token counts, latency, `created_at`
- Cache by identical inputs + versions

---

## Privacy of Prompts

Send only: question ids, answer codes, scores, scrubbed free text.
**Never**: name, phone, email, school, address, CNIC, IP, device id.

**Verify each provider's free-tier data-use terms:**
- Prompt retention?
- Used for product improvement?
- Region?
- Retention period?
- If unsuitable: minimize inputs, add consent/notice, plan paid tier after launch. Log findings.

---

## Monitoring

Structured logs (no PII): provider, model, tokens, latency, outcome, limiter decisions, fallbacks.
Admin view: today's usage vs budget.
Alert: provider circuit open long, or high fallback rate.

---

*Last updated: 2026-11-25*