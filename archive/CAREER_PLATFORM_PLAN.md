# Career Guidance Platform: Build Plan for Claude Code

> Hand this file to Claude Code (or any coding agent) at the start of the project.
> Read the whole file before writing any code.

---

## 0. Your role and working agreement

You are a **senior full-stack engineer** building an MVP with a very small budget. Work like one:

1. **Verify before you build.** Do not rely on memory for library versions, free-tier limits, licenses, or APIs. Check current official documentation first, and note what you verified and the date in `docs/VERIFICATION_LOG.md`.
2. **Never invent real-world facts.** Admission dates, fees, merit cutoffs, test formats, eligibility rules, and salaries must come from a cited source. If you don't have a source, store the value as `null` with `status: "UNVERIFIED"`. Never fill it with a plausible guess.
3. **Plan, then build.** At the start of each phase, write a short plan (files to touch, risks, tests) and check it against this document. Then implement.
4. **Small, reviewable steps.** Commit often with clear messages. Each commit should leave the project in a working state (`build`, `lint`, and `test` pass).
5. **Test what matters.** The scoring engine and the data-update pipeline require unit tests. Do not mark a phase done without passing its acceptance criteria.
6. **Stop and ask** if something is ambiguous, if a requirement conflicts with the zero-cost rule, or if a decision is hard to undo. State the options and your recommendation.
7. **Be honest in reports.** At the end of each phase, report what was done, what was verified, what failed, and what is still unverified.

### Hard constraints
- **Zero recurring cost for the MVP.** Use free tiers only. Before adopting any service, verify its current free-tier limits and terms (including whether commercial use is allowed) and log the result.
- **Web first, app-ready.** Nothing in the core logic may depend on the browser or on Next.js.
- **Student-facing honesty.** Assessment results are guidance, not diagnosis. All UI copy must reflect that.

---

## 1. Product summary

A career guidance platform for students, starting in **Pakistan**, that takes a student from "I don't know what careers exist" to "I know what fits me and exactly how to get there."

**Primary user for v1:** an FSc student (pre-engineering or ICS) who is interested in computer science or engineering but doesn't know:
- what careers exist and what they involve,
- how degrees differ (CS, SE, Data Science/AI, Cybersecurity, Computer Engineering, Robotics/IoT),
- which entry tests apply and when,
- which universities suit them,
- what jobs each degree leads to.

### Three layers
1. **Discover:** plain-language career and degree pages.
2. **Match / Verify:** an assessment with two modes.
   - *Explore:* "Which careers fit me?"
   - *Verify:* "Is this specific career right for me?"
3. **Plan:** degrees, entry tests, university shortlist with official links, required documents, fees, durations, deadlines, and a personal timeline.

A **self-updating data pipeline** keeps admission information current, with human review for risky fields.

### Non-goals for the MVP
Payments, native mobile app, real-time chat between students and counselors, multi-country support, AI chat (until Phase 4).

---

## 2. Architecture

### Principles
- **Monorepo** with TypeScript throughout.
- **Pure engine package:** scoring logic has no UI or framework dependencies, so a React Native/Expo app can import it later.
- **Content as data:** careers, degrees, universities, and tests live as versioned JSON/Markdown in the repo for the MVP. A database holds only user data and the update-review queue.
- **API-first thinking:** any data the web app reads should be reachable through typed functions in a shared package, so mobile can reuse them.
- **PWA:** the site must be installable on phones.

### Suggested stack (verify each choice before adopting)
| Need | Choice | Verify |
|---|---|---|
| Web | Next.js (App Router) + TypeScript + Tailwind | Current stable version, static export vs SSR trade-offs |
| Hosting | Cloudflare Pages (preferred) or Vercel | Free-tier limits; Vercel Hobby is non-commercial, so confirm terms |
| DB + auth | Supabase free tier | Row limits, pausing behavior, auth providers |
| Jobs | GitHub Actions cron | Free minutes, scheduling limits |
| Analytics | Cloudflare Web Analytics | Privacy and limits |
| i18n | `next-intl` (or equivalent) | English + Urdu, RTL support |
| Testing | Vitest + Playwright | Versions |

### Repo layout
```
/
├─ apps/
│  ├─ web/                 # Next.js site (PWA)
│  └─ mobile/              # Later: Expo app (not in MVP)
├─ packages/
│  ├─ engine/              # Pure TS: scoring, matching, eligibility, timeline
│  ├─ content/             # JSON/MD: fields, careers, degrees, universities, tests
│  ├─ schema/              # Zod schemas + shared types
│  └─ pipeline/            # Source checking, diffing, extraction, review queue
├─ docs/
│  ├─ VERIFICATION_LOG.md
│  ├─ DECISIONS.md         # Architecture decision records
│  └─ SOURCES.md           # Source registry documentation
├─ .github/workflows/
└─ CAREER_PLATFORM_PLAN.md
```

---

## 3. Data model

Define every entity as a **Zod schema** in `packages/schema`, derive TS types from it, and validate all content files against it in CI.

### Common trust fields (on every fact-bearing record)
```ts
{
  source_url: string | null,
  source_title: string | null,
  last_verified: string | null,   // ISO date
  verified_by: string | null,
  status: "VERIFIED" | "UNVERIFIED" | "STALE" | "NEEDS_REVIEW",
  confidence: "high" | "medium" | "low" | null,
  notes?: string
}
```

### Entities
- **Field**: tree (`area` → `field` → `sub_field`), `emerging: boolean`, `isced_code?`.
- **Career**: `title`, `summary`, `daily_work[]`, `skills[]`, `myths[]`, `entry_level_roles[]`, `demand_notes`, `salary_range` (with source and year), `related_fields[]`, `related_degrees[]`, `occupation_refs` (O*NET/ESCO ids, if used).
- **Degree**: `name`, `level`, `field`, `focus`, `typical_duration_years`, `related_careers[]`, `differs_from[]` (comparison notes).
- **University**: `name`, `city`, `sector`, `website`, `regulator_recognition` (HEC and others, verified), `campuses[]`.
- **Program**: `university_id`, `degree_id`, `duration`, `credit_hours`, `accreditation[]`, `curriculum_url`, `official_program_url`.
- **AdmissionCycle** (one per program per year): `eligibility` (FSc groups allowed, minimum marks, subject requirements), `entry_test_id`, `merit_formula`, `seats`, `quotas`, `application_open`, `application_close`, `test_dates[]`, `required_documents[]`, `how_to_apply`, `fees` (tuition per semester, admission fee, other, currency), `scholarships[]`, `past_closing_merits[]` (history only, never a prediction).
- **EntryTest**: `name`, `conducted_by`, `format`, `sections`, `weightage`, `registration_url`, `official_url`, `past_paper_links[]`.
- **AssessmentItem**: `id`, `dimension`, `text_en`, `text_ur`, `type`, `options[]`, `scoring`, `career_weights`.
- **TryOutTask**: `career_id`, `instructions`, `estimated_minutes`, `rubric`.
- **Source** (registry): `university_id`, `url`, `kind` (admissions, fees, test notice, program page), `check_frequency`, `last_fetched`, `last_hash`, `robots_ok`.
- **PendingChange** (review queue): `record_ref`, `field`, `old_value`, `new_value`, `source_snapshot_ref`, `extracted_by`, `risk` (`low` | `high`), `status` (`pending` | `approved` | `rejected`), `reviewed_by`, `reviewed_at`.
- **UserResult** (DB): `user_id?`, `mode`, `scores`, `answers_hash`, `engine_version`, `created_at`.

---

## 4. Assessment engine (`packages/engine`)

### Rules
- **Deterministic and explainable.** Same answers produce the same output. Every result includes the reasons behind it.
- **No LLM in scoring.** An LLM may later write the explanation text from the structured result, but the numbers come from rule-based code.
- **Versioned.** Include `engine_version` in every result, so old results stay interpretable.

### Dimensions
| Dimension | Method |
|---|---|
| Interest | Likert and preference questions (Holland/RIASEC-style) |
| Aptitude | Short timed tasks (logic, pattern, basic math, verbal) |
| Work style | Scenario questions |
| Values | Trade-off questions (salary, stability, creativity, location) |
| Try-out | A small real task per career (e.g., a 20-minute intro exercise for software engineering) |
| Practical fit | Budget, city, language, willingness to relocate or study abroad |

### Output shape
```ts
{
  mode: "explore" | "verify",
  career_fits: [{
    career_id, overall: 0..100, label: "strong" | "moderate" | "weak",
    by_dimension: {...}, strengths: [...], gaps: [...],
    next_steps: [...], alternatives: [...], reasons: [...]
  }],
  disclaimers: [...],
  engine_version
}
```

### Requirements
- Unit tests covering edge cases: all-neutral answers, contradictory answers, missing sections, and ties.
- Document the scoring formula in `docs/SCORING.md`.
- Include a "retake" path and never present results as a verdict.

---

## 5. Self-updating data pipeline (`packages/pipeline`)

### Flow
1. **Source registry** lists official pages per university with a check frequency.
2. **Scheduled check** (GitHub Actions cron): fetch each page politely, and compare a content hash with the stored one.
3. **Change detected** → store a snapshot and extract structured fields (rules first, LLM free tier as a fallback).
4. **Write to `PendingChange`**, never directly to live content.
5. **Review:** a human approves or rejects. High-risk fields (dates, fees, eligibility, merit) always require review. Low-risk fields (a moved link, a renamed page) may auto-publish once the pipeline has proven accurate.
6. **Publish:** update the record, set `last_verified`, and append to the change history.

### Rules
- **Respect `robots.txt` and each site's terms.** Record `robots_ok` per source and skip sources that disallow fetching. Fetch at low frequency with an identifying user agent.
- **Handle PDFs and images** as a known weak spot. If extraction fails, mark the record `NEEDS_REVIEW` rather than guessing.
- **Never overwrite a verified value** with an unverified one.
- **Failure-safe.** A failed or partial run must not corrupt content. Log the failure and move on.
- **Student error reports** (a "report an error" button) feed the same review queue.
- Verify GitHub Actions free-tier limits before setting frequencies, and log them.

---

## 6. Phases

Each phase ends with a **verification gate**. Do not start the next phase until the gate passes, and report the results.

### Phase 0: Foundations and verification (week 1)
**Tasks**
- Scaffold the monorepo, TypeScript config, linting, formatting, and CI (`build`, `lint`, `typecheck`, `test`).
- Create `docs/VERIFICATION_LOG.md` and verify: framework versions, free-tier limits and terms for hosting, DB, and CI, the licenses of ISCED-F, O*NET, and ESCO and whether the use is permitted, and any attribution requirements.
- Write the Zod schemas for all entities in Section 3.
- Write `docs/DECISIONS.md` with the key choices and why.

**Gate**
- CI is green on an empty app.
- Every service and dataset to be used has a logged verification (source link, date, limits, commercial-use status).
- Schemas compile and a sample record of each entity validates.

### Phase 1: Content website (weeks 2–5)
**Tasks**
- Pages: home, field explorer, career pages (start with 10–15 CS and engineering careers), degree pages, degree comparison (CS vs SE vs Data Science/AI vs Cybersecurity vs Computer Engineering vs Robotics/IoT), entry test guides, university and program pages (start with 20–30 CS/engineering universities in Pakistan).
- Build the content loader with schema validation at build time. Invalid content must fail the build.
- Display `last_verified`, source link, and `UNVERIFIED` badges on every fact-bearing page.
- SEO basics: metadata, sitemap, structured data where appropriate.
- English only at first, but wrap all strings for later translation.
- Accessible, mobile-first, fast on slow connections (target low-end Android phones).

**Gate**
- All content passes schema validation.
- No page shows an unsourced fact without an `UNVERIFIED` marker.
- Lighthouse performance and accessibility are checked and recorded.
- A reviewer can trace every visible admission fact to a source URL.

### Phase 2: Assessment engine and try-out (weeks 5–8)
**Tasks**
- Implement `packages/engine` per Section 4, with tests.
- Author the item bank for the CS/engineering field set, including aptitude items and the software-engineering try-out task.
- Build the assessment UI (Explore and Verify modes), progress save in the browser, results page, and shareable result link.
- Write `docs/SCORING.md`.

**Gate**
- Engine test suite passes, including edge cases.
- Same input produces the same output (determinism test).
- Results always display reasons, gaps, next steps, and the disclaimer.
- A small pilot (at least 10 students) is run, with feedback recorded in `docs/PILOT_NOTES.md`.

### Phase 3: Accounts, plan, and data operations (weeks 8–11)
**Tasks**
- Supabase auth with row-level security, saved results, and profile (FSc group, marks, budget, city).
- Eligibility filter and a personal roadmap: matched careers → degrees → tests → shortlist → timeline built backward from verified deadlines.
- Source registry, scheduled check, diffing, the `PendingChange` queue, and an admin review page restricted to admins.
- Student "report an error" flow.

**Gate**
- RLS tests prove users can read only their own data.
- A simulated source change flows end to end: detected → extracted → pending → approved → published with a new `last_verified`.
- A deliberately failing fetch leaves content intact.
- No secrets in the repo.

### Phase 4: Urdu, PWA, and AI assistant (weeks 11–14)
**Tasks**
- Full Urdu and English with RTL layout. Have a native speaker review the translations.
- PWA installability and offline-friendly basics.
- AI assistant using retrieval over the verified content only. It must cite the source page, say "I don't have verified information on that" when it lacks data, and refuse to state dates, fees, or eligibility that it can't ground.
- Verify the free-tier model limits first, and add rate limiting and graceful degradation.

**Gate**
- An evaluation set of at least 30 questions, including trick questions about deadlines and fees that aren't in the data. The assistant must not fabricate answers.
- RTL layouts are checked on real devices.

### Phase 5: Growth (after validation)
- Expo/React Native app reusing `packages/engine`, `schema`, and `content`.
- More fields (business, medical, and others) and additional countries, each with its own source registry and regulator references.
- Revenue options: clearly labeled sponsored listings, counselor sessions, test-prep partnerships. Sponsorship must never influence match scores.

---

## 7. Field coverage strategy

- Seed the field tree from **ISCED-F** (confirm the license and attribution in Phase 0) and enrich careers using **O*NET** and **ESCO** where permitted.
- Mark every non-CS/engineering field as a **stub** until it has verified data.
- Add an `emerging` flag and a quarterly review task to add new fields.
- Pakistan recognition and accreditation references (HEC, PEC, PMDC, and others) must come from the regulators' own published lists.

---

## 8. Quality, security, and privacy

- Students may be minors. Collect the minimum data, and show a clear privacy notice in simple language. Verify applicable data-protection obligations and log them.
- No tracking of individual students beyond what the product needs.
- Validate all inputs, use parameterized queries, and apply least-privilege RLS.
- Keep secrets in environment variables only. Never commit them.
- Add a visible disclaimer: guidance is informational, and students should confirm details on the official university site.

---

## 9. Definition of done (every phase)

- [ ] Plan for the phase written and checked against this document
- [ ] Implementation complete and gate criteria met
- [ ] `build`, `lint`, `typecheck`, and `test` pass in CI
- [ ] `VERIFICATION_LOG.md` and `DECISIONS.md` updated
- [ ] No unsourced real-world fact presented as verified
- [ ] Phase report written: done, verified, failed, still unverified, risks, proposed next steps

---

## 10. First instruction to the agent

Begin with **Phase 0 only**. Before writing code:
1. Summarize your understanding of this plan in 10 lines or fewer and list any ambiguities.
2. List everything you need to verify and how you will verify it.
3. Wait for confirmation, then proceed.
