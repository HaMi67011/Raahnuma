# Addendum: Gemini evaluation module and Pakistan career catalog

> Companion to `CAREER_PLATFORM_PLAN.md` (same working agreement applies: verify before building, never invent real-world facts, report honestly).
> Where this file conflicts with the main plan, **this file wins**. The conflicts are listed in section 1.

---

## 1. Amendments to the main plan

| Main plan | Amendment |
|---|---|
| Section 4: "No LLM in scoring." | **Hybrid.** The deterministic engine still computes the scores and builds a shortlist of candidate careers. Gemini then picks and explains the **top 3 from that shortlist only**. The engine's own top 3 is always computed and stored, and is the fallback. |
| Phase 4: AI assistant comes late. | The **evaluation** call moves into Phase 2 (it is the product's core). The free-form chat assistant stays in Phase 4. |
| Section 3: careers hand-written. | Careers are seeded from the **official Pakistan occupation classification**, then curated (section 6). |
| Zero-cost rule | Still applies. Gemini runs on the free tier, so the design assumes quota is scarce (section 4). |

---

## 2. What Gemini does, and what it must not do

**Does**
1. **Evaluates** a finished assessment (answers plus any free-text the student wrote) and returns the **top 3 careers** with reasons tied to the student's own answers, gaps, and next steps.
2. **Reads free-text** answers (for example "what do you enjoy doing?") that the rule engine cannot score.
3. **Drafts** content offline (career page drafts, question-bank drafts). Everything it drafts is `DRAFT` until a human reviews it.

**Must not**
- State salaries, fees, deadlines, merit cutoffs, or demand figures. Those come only from the verified catalog.
- Recommend a career that is not in the candidate list passed to it.
- Be the only source of a recommendation: the deterministic result is always stored beside it.
- Receive the student's name, contact details, school, or CNIC. Send answer codes and scrubbed free text only.

> Interpretation note: I read "using the questions asked by the students" as the answers the student gives to the platform's questions, plus any free-text they type. If you also want students to *ask* the AI questions (chat), that is the Phase 4 assistant, which should reuse the same limiter and grounding rules below.

---

## 3. Evaluation pipeline

```
Student answers ──► Engine (deterministic)
                       │  scores every career in catalog
                       ▼
                 Shortlist: top 8 candidates (ids + scores + short catalog facts)
                       │
        limiter says OK? ──no──► Engine top 3 + "AI review unavailable right now"
                       │yes
                       ▼
                 Gemini (server side) ── structured JSON ──► validator
                       │                                        │ invalid
                       │ valid                                  ▼
                       ▼                              retry once, else fallback
                 Store: engine result + AI result + model id + prompt version
                       │
                       ▼
                 Results page (labels the AI part clearly)
```

### 3.1 One call per assessment
Do **one** Gemini call per completed assessment, not one per question. Pre-generate and review the question bank offline.

### 3.2 Input to Gemini (built server-side)
- A system instruction: role, rules, output schema.
- The shortlist: `[{career_id, name, engine_score, dimension_scores, catalog_summary}]`.
- The student's answers as `[{question_id, question_text, answer}]`.
- Free text, wrapped as untrusted data (section 3.4).

### 3.3 Output schema (enforce with Gemini's structured-output / JSON-schema mode, then validate again with Zod)
```ts
{
  top3: [
    {
      rank: 1 | 2 | 3,
      career_id: string,                 // must be one of the shortlist ids
      why: string[],                     // 2-4 reasons, each citing question_ids
      evidence: { question_id: string, note: string }[],
      gaps: string[],
      next_steps: string[],
      confidence: "high" | "medium" | "low"
    }
  ],
  not_a_fit_note?: string,               // optional, plain language
  insufficient_data?: boolean            // true if answers were too thin to judge
}
```

**Validator rules (reject and retry once, then fall back):**
- Exactly 3 entries, ranks 1-3, no duplicate `career_id`.
- Every `career_id` is in the shortlist.
- Every `question_id` in `evidence` exists in the submitted answers.
- No currency amounts, percentages that look like salaries, or dates in any text field.
- Total length limits per field (keeps the UI predictable).

### 3.4 Prompt-injection and abuse
- Free text is untrusted. Wrap it in clear delimiters, tell the model it is data, strip control characters, cap its length.
- Output is schema-constrained and validated, so an injected instruction cannot add fields or invent careers.
- If the validator fails twice, fall back. Never show raw model text that failed validation.
- Reject empty, repeated-character, or all-identical answers before spending quota (return "please answer more carefully").

### 3.5 Reproducibility
Store with every result: `engine_version`, `prompt_version`, `model_id`, the shortlist, the AI output, and an `answers_hash`. The same `answers_hash` + versions returns the cached result.

---

## 4. Rate limiting and quota (free tier)

### 4.1 Facts verified from Google's documentation (as of its "last updated 2026-10-28")
- Limits are measured in **requests per minute (RPM), input tokens per minute (TPM) and requests per day (RPD)**. Exceeding any one triggers an error.
- Limits apply **per project, not per API key**. Extra keys in one project do not add quota.
- Daily limits **reset at midnight Pacific time**.
- Per-model numbers vary by tier and change; the page points to **Google AI Studio's rate-limit view** for the live values, and says the limits are not guaranteed.

> **Do not hard-code quota numbers from this file or from memory.** In Phase 0, read the live values for the chosen model in AI Studio, log them in `docs/VERIFICATION_LOG.md`, and put them in environment variables.

### 4.2 Our own limiter (three layers)
| Layer | Rule | Purpose |
|---|---|---|
| Per user (or anonymous device id) | e.g. N evaluations per day | One student cannot drain the shared quota |
| Per IP | e.g. M per day, plus a short burst limit | Basic abuse protection |
| **Global budget** | Daily counter capped at a fraction of the model's real RPD (for example 70%), plus a per-minute cap below the real RPM | We stop *before* Google starts returning 429s |

All three N/M/fraction values are configuration, set after reading the real limits.

Implementation (free): a small `ai_usage` table in Supabase with an atomic increment function (or Cloudflare KV / Durable Objects if hosting there). Verify the free-tier terms of whichever store you pick.

### 4.3 When quota is short
1. **Cache first:** same `answers_hash` and versions returns the stored result and costs nothing.
2. **Queue instead of failing:** write an `ai_jobs` row, show the engine's top 3 immediately labelled "AI review in progress", and process jobs on a schedule within the budget. Update the page when done.
3. **429 handling:** honor `Retry-After` if present, otherwise exponential backoff with jitter, **max 2 retries**, then fall back.
4. **Model fallback:** primary model, then a cheaper/lighter model from env config, then engine-only.
5. **Never block the student.** The worst case is the rule-based result with a clear note.

### 4.4 Key handling
- The Gemini key lives **only in server environment variables** (never `NEXT_PUBLIC_*`, never in the repo, never in the mobile app).
- The browser and the future mobile app call **your** endpoint. Only the server calls Gemini.
- Add a spending/usage alarm in the Google project and rotate the key if it ever leaks.

### 4.5 Privacy (important: students may be minors)
- **Verify the Gemini API free-tier data-use terms** before launch: specifically whether prompts on the free tier may be used to improve Google's products. If so, either upgrade to a paid tier later, or minimize and scrub inputs and show a plain-language notice and consent step. Log the finding.
- Send no identifying data (section 2). Store AI results under the user's own row-level-security rules.

---

## 5. Reference sketch (not production code, verify the SDK before use)

The official Google Gen AI SDK package name, model ids, and the structured-output option names must be **checked against current docs** in Phase 0. Treat this as shape only.

```ts
// apps/web/app/api/evaluate/route.ts  (server only)
export async function POST(req: Request) {
  const body = EvaluateRequest.parse(await req.json());      // zod
  const who = await identify(req);                           // user id or anon device id + ip

  // 1. cheap rejects before spending anything
  if (isLowEffort(body.answers)) return json({ error: "LOW_EFFORT" }, 422);

  // 2. deterministic result (always computed, always stored)
  const engineResult = scoreAssessment(body.answers, CATALOG);   // packages/engine
  const shortlist = engineResult.ranked.slice(0, 8);

  // 3. cache
  const key = hash(body.answers, ENGINE_VERSION, PROMPT_VERSION, MODEL_ID);
  const cached = await getCachedEvaluation(key);
  if (cached) return json(cached);

  // 4. limiter (user, ip, global)
  const gate = await checkAndReserve(who);                   // atomic, returns ok | retryAfter
  if (!gate.ok) {
    await enqueueJob(who, key, body);                        // optional async path
    return json({ source: "engine", top3: engineResult.top3, aiStatus: "queued" });
  }

  // 5. Gemini call with timeout, structured output, <=2 retries on 429/5xx
  const ai = await callGeminiWithRetry({ shortlist, answers: body.answers, freeText: scrub(body.freeText) });

  // 6. validate, else fall back
  const parsed = validateAiResult(ai, shortlist, body.answers);
  const result = parsed.ok
    ? { source: "engine+ai", top3: parsed.top3, engine: engineResult.top3 }
    : { source: "engine", top3: engineResult.top3, aiStatus: "failed_validation" };

  await storeEvaluation(key, result, { ENGINE_VERSION, PROMPT_VERSION, MODEL_ID });
  return json(result);
}
```

Config (all env, none hard-coded): `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL`, `AI_DAILY_BUDGET`, `AI_RPM_BUDGET`, `AI_PER_USER_DAILY`, `AI_PER_IP_DAILY`.

---

## 6. Career catalog: "all careers available in Pakistan"

### 6.1 Honest scope
No source lists *every* career, and new ones appear constantly. The achievable goal is **complete coverage of the official occupation classification, with quality tiers**, plus Pakistan-specific pathways the classification misses. Say this on the site ("we cover X careers; more are added regularly") instead of claiming "all".

### 6.2 Backbone: Pakistan's official occupation list
- The **Pakistan Bureau of Statistics (PBS)** publishes the **Pakistan Standard Classification of Occupations (PSCO)**. The edition I could open (the 2012 PDF used by the Labour Force Survey) has **ten major groups and roughly 430-440 four-digit unit groups** by my count. PBS also lists a 2015 edition. **Verify which edition is current and its licence/reuse terms in Phase 0**, and use that edition's codes as `psco_code`.
- Its structure resembles ISCO-08, but the page I read does not say so explicitly, so **do not claim that mapping until confirmed**. If confirmed, ISCO links make O*NET/ESCO enrichment easier.
- Major groups: Managers · Professionals · Technicians and associate professionals · Clerical support · Service and sales · Skilled agriculture/forestry/fishery · Craft and related trades · Plant and machine operators · Elementary occupations · Armed forces.

### 6.3 Tiers
| Tier | What it is | Target for MVP |
|---|---|---|
| **A: Full career page** | Reviewed, sourced, linked to degrees, tests, universities. Priority: professions students choose after FSc/matric (engineering, CS/IT, medicine and allied health, business/finance, law, education, design, agriculture, civil service, etc.) | CS/engineering first, then expand in waves |
| **B: Draft** | AI-drafted description, skills, entry route. Marked `DRAFT`, visible as "basic info, not yet reviewed". Facts like pay and demand stay `null` | Many careers |
| **C: Taxonomy only** | PSCO code and title, so the catalog is structurally complete. Hidden from students unless they have a formal education pathway | All PSCO unit groups |

Not every PSCO unit group is a student career choice (elementary occupations, for example). Mark `student_facing: true/false`.

### 6.4 Pakistan-specific pathways to add by hand
Add careers whose route is an exam or service, not a degree, each with its official body and a verified source. Examples to research and verify (not a complete list): competitive civil service (CSS/PMS) and other public-sector exams, armed forces commissions and their selection process, professional bodies' routes (accounting, law, engineering and medical licensing councils), and skilled trades and vocational routes through technical training bodies. Also include freelancing and IT-export paths, which are real but not classified as a single occupation.

### 6.5 Catalog fields (extends the `Career` entity)
`psco_code`, `isco_code?`, `tier`, `student_facing`, `status` (`DRAFT` | `REVIEWED` | `PUBLISHED`), `pathways[]` (degree, diploma, exam, apprenticeship), `licensing_body?`, `related_degrees[]`, `source_urls[]`, `last_verified`, `ai_drafted: boolean`, `reviewed_by`.

### 6.6 Building it without breaking the free tier
1. **Import** PSCO unit groups into the catalog (script, no AI).
2. **Curate** a student-facing list and merge near-duplicates (human, with a spreadsheet).
3. **Draft with Gemini offline, in small daily batches** under the same limiter, so the platform's live quota is never starved. Provide the PSCO text (and O*NET/ESCO text where licence allows) as the source; instruct it to write nothing it was not given and leave unknowns blank.
4. **Human review** before `PUBLISHED`. AI-drafted pages show an "AI-assisted draft" label until reviewed.
5. **Facts** (salary ranges, demand, fees) are added only from cited sources, never from the model.

---

## 7. UI changes (to the existing design)

- **Results screen:** show **Top 3** prominently (rank, career, reasons tied to the student's own answers, gaps, next steps), with the engine scores visible beneath. Label the explanation "AI-assisted".
- **States to design:** AI evaluating (skeleton), AI review queued, AI unavailable (engine-only result with a plain note), daily limit reached (tell them when to return), low-effort answers.
- **Assessment screen:** add an optional free-text box ("Tell us anything else about what you enjoy or want") with a character limit and a privacy line.
- **Trust:** a short "How this result was made" panel: rules score you first, AI helps pick and explain, and the numbers on the page are never made up by AI.

---

## 8. Phases (insert into the main plan)

### Phase 2B: Catalog foundation (parallel with Phase 2)
**Tasks:** verify PSCO edition and reuse terms; import unit groups; define tiers and fields; curate the first student-facing list; hand-add CS/engineering Tier A pages; add the Pakistan-specific pathways list.
**Gate:** every catalog record has a `psco_code` or an explicit "pathway-only" flag; Tier A pages have sources; no `PUBLISHED` record has `ai_drafted: true` without `reviewed_by`.

### Phase 2C: Gemini evaluation
**Tasks:** read live quota values in AI Studio and log them; verify SDK, model ids, structured-output options and free-tier data terms; implement limiter, cache, queue, validator, fallback; build the evaluation route and results UI states.
**Gate (all must pass, with a mocked Gemini client):**
- 429 and timeout simulation falls back to the engine result with no error shown to the student.
- Schema violations and hallucinated `career_id`s are rejected.
- Prompt-injection strings in free text do not change the output shape or add careers.
- Global budget stops calls before the configured cap; per-user and per-IP caps hold under concurrent requests.
- Identical answers hit the cache and do not call Gemini.
- Logs and stored rows contain no identifying data in prompts.
- A golden set of at least 30 synthetic student profiles: every AI top 3 is a subset of the engine's shortlist, and a human spot-checks 10 for sensible reasoning.

### Later
Phase 4's chat assistant reuses the same limiter, grounding and validator. Tier B pages are reviewed into Tier A in waves.

---

## 9. Definition of done for this addendum
- [ ] Live Gemini quota values and free-tier data terms logged in `VERIFICATION_LOG.md`
- [ ] PSCO edition, reuse terms, and any ISCO mapping verified and logged
- [ ] Key never reaches the client (checked in the built bundle)
- [ ] Engine result is stored for every evaluation, with AI result and versions beside it
- [ ] The site states its catalog coverage honestly
- [ ] Phase reports list what is verified, what failed, and what is still unverified
