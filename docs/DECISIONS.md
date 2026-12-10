# Decisions Log

Records every architectural and product decision with rationale and verification.

## Template
| Decision | Options Considered | Choice | Rationale | Verification | Date |
|----------|-------------------|--------|-----------|--------------|------|

---

## Architecture

| Decision | Options Considered | Choice | Rationale | Verification | Date |
|----------|-------------------|--------|-----------|--------------|------|
| Monorepo tool | Turborepo, Nx, pnpm workspaces | Turborepo | Simple, fast, good Next.js integration, familiar | Turborepo docs | 2026-11-25 |
| Language | JavaScript, TypeScript | TypeScript | Type safety for schemas, engine, AI layer | - | 2026-11-25 |
| Package manager | npm, pnpm, yarn | npm (workspaces) | Native, no extra tool, sufficient for MVP | - | 2026-11-25 |
| Hosting | Cloudflare Pages/Workers, Vercel, Netlify | **TBD** | Must support: server routes, cron, secrets, free tier, commercial use | Need to verify each | 2026-11-25 |
| Database + Auth | Supabase, PlanetScale, Neon, Firebase | Supabase | Free tier: 500MB DB, 50k MAU, RLS, auth providers | Verified 2026-11-23 | 2026-11-25 |
| Scheduled jobs | GitHub Actions, Cron-job.org, Supabase pg_cron | GitHub Actions | Free in public repos, no n8n/Zapier, already verified | Verified 2026-11-23 | 2026-11-25 |
| Analytics | Cloudflare Web Analytics, Plausible, Umami | Cloudflare Web Analytics | Free, privacy-friendly, no cookies | - | 2026-11-25 |
| i18n | next-intl, next-i18next, lingui | next-intl | App Router support, TypeScript, RTL support | - | 2026-11-25 |
| Validation | Zod, Yup, Valibot | Zod | Mature, TypeScript-first, used in spec | - | 2026-11-25 |
| Testing | Vitest + Playwright, Jest + Cypress | Vitest + Playwright | Fast, modern, Playwright for e2e | - | 2026-11-25 |
| LLM Providers | Gemini, Groq, OpenAI, Anthropic | Gemini + Groq | Free tiers available, structured output, failover | Verified 2026-11-23 | 2026-11-25 |

---

## Product

| Decision | Options Considered | Choice | Rationale | Verification | Date |
|----------|-------------------|--------|-----------|--------------|------|
| App name | Raahnuma, others | Raahnuma (config constant) | Working name, changeable via single constant | - | 2026-11-25 |
| Primary audience | FSc Pre-engineering/ICS | FSc CS/Engineering focus | Spec v1 scope | - | 2026-11-25 |
| Assessment modes | Explore, Verify | Both | Spec requirement | - | 2026-11-25 |
| AI role | Full verdict, Guidance only | Guidance only | Hard constraint: "Guidance, not verdicts" | - | 2026-11-25 |
| Career catalog scope | All PSCO, Tiered | Tiered (A/B/C) | Honest scope, no "all careers" claim | Spec 9.3 | 2026-11-25 |
| Degree catalog layers | Single list, Three layers | Three layers (Institutions, DegreeType, ProgramOffering) | Honest where official list missing | Spec 9.7 | 2026-11-25 |
| Admissions data source | Single repo, Public data repo | Public data repo (separate) | Public facts, no secrets, avoids private repo minute limits | Spec 10.5 | 2026-11-25 |
| Data collection | n8n/Zapier, GitHub Actions | GitHub Actions only | Hard constraint: no workflow automation platforms | Spec 10 | 2026-11-25 |
| AI in pipeline | Live, Offline budget | Offline budget share (AI_OFFLINE_SHARE) | Protect live user quota | Spec 8.3 | 2026-11-25 |

---

## Engineering

| Decision | Options Considered | Choice | Rationale | Verification | Date |
|----------|-------------------|--------|-----------|--------------|------|
| Engine package | In Next.js, Separate package | Separate pure TS package | React Native/Expo reuse later, no framework deps | Spec 2 | 2026-11-25 |
| AI package | In Next.js, Separate package | Separate runtime-agnostic package | Runs on Node or edge/worker, plain fetch | Spec 2 | 2026-11-25 |
| Content as data | CMS, JSON/MD files | JSON/MD validated by Zod at build | Versioned, CI validation, no external CMS | Spec 2 | 2026-11-25 |
| Rate limiter storage | Database, Redis/KV, In-memory | Database (ai_usage table) with atomic SQL | Free, no extra service, Supabase has 500MB | Spec 8.2 | 2026-11-25 |
| Provider abstraction | Provider SDKs, Plain fetch | Plain fetch | Runtime-agnostic, no Node-only APIs | Spec 7.3 | 2026-11-25 |
| Model IDs | Hardcoded, Env vars | Env vars (GEMINI_MODEL, GROQ_MODEL) | Live model list changes, read in Phase 0 | Spec 7.2 | 2026-11-25 |
| Quotas | Hardcoded, Config | Config (AI_SAFETY_FACTOR, per-provider limits) | Free tier limits change, must be adjustable | Spec 8 | 2026-11-25 |
| Circuit breaker | None, Per-provider | Per-provider with retry-after | Prevents hammering failed provider | Spec 7.4 | 2026-11-25 |
| AI queue | None, DB table | ai_jobs table + cron processor | Free, shows engine result immediately | Spec 7.4 | 2026-11-25 |
| Consensus mode | Default, Flag | Flag (AI_MODE=consensus) | Costs double quota, only when budget allows | Spec 7.5 | 2026-11-25 |
| Validator | Provider schema only, Zod + provider | Zod (single source of truth) | Provider dialects differ, Zod enforces strictly | Spec 7.6 | 2026-11-25 |

---

## Data & Content

| Decision | Options Considered | Choice | Rationale | Verification | Date |
|----------|-------------------|--------|-----------|--------------|------|
| PSCO edition | 2012, 2015 | Import both, use current | Verify which is current official | Spec 9.2 | 2026-11-25 |
| ISCO mapping | Claim mapping, Don't claim | Don't claim until confirmed | PBS page doesn't state mapping | Spec 9.2 | 2026-11-25 |
| Career tiers | A only, A/B/C | A/B/C with student_facing flag | Structural completeness + quality | Spec 9.3 | 2026-11-25 |
| Degree catalog waves | All at once, Phased | 7 waves (0-6) | Realistic, matches capacity | Spec 9.9 | 2026-11-25 |
| Alternatives engine | AI-chosen, Computed + Curated | Computed (deterministic) + Curated | AI doesn't choose live, explanations always available | Spec 9.8 | 2026-11-25 |
| Admissions data truth | Trust sources, Verify all | Two-person rule for Tier A | Students act on this data, errors harmful | Spec 10.4 | 2026-11-25 |
| Expected vs Official dates | Show both same, Differentiate | Different style, "Expected (based on last year)" | Never mislead about certainty | Spec 10.3 | 2026-11-25 |
| Merit history | Predictions, History only | History only, no probabilities | "This is history, not a prediction" | Spec 10.3 | 2026-11-25 |
| Fee estimates | Hand-typed, Computed from items | Computed from items + assumptions | "Estimate" label, academic year shown | Spec 10.2 | 2026-11-25 |
| Personal data in merit | Store, Strip | Strip before storage | Schema forbids name/roll/CNIC fields | Spec 10.2 | 2026-11-25 |

---

## UI/UX

| Decision | Options Considered | Choice | Rationale | Verification | Date |
|----------|-------------------|--------|-----------|--------------|------|
| Design tokens | CSS variables, Tailwind config | Tailwind config | Single source, design spec provides tokens | Design Spec | 2026-11-25 |
| Fonts | Plus Jakarta Sans, Inter, System | Plus Jakarta Sans | Spec design tokens | Design Spec | 2026-11-25 |
| Urdu font | Noto Naskh Arabic, others | Noto Naskh Arabic | Spec design tokens, RTL support | Design Spec | 2026-11-25 |
| Color-only status | Allowed, Forbidden | Forbidden (text labels required) | Accessibility, spec requirement | Spec 12 | 2026-11-25 |
| PWA | Yes, No | Yes | Installable on phones, prepares for mobile app | Spec 2 | 2026-11-25 |
| Urdu launch | Immediate, After review | After native speaker review | Block until coverage threshold met | Spec 14 | 2026-11-25 |

---

## Security & Privacy

| Decision | Options Considered | Choice | Rationale | Verification | Date |
|----------|-------------------|--------|-----------|--------------|------|
| Minors' data | Collect, Minimize | Minimum, no name/phone/school/CNIC | Students may be minors | Spec 13 | 2026-11-25 |
| API keys | Client, Server | Server-side only | Never in client bundles | Spec 13 | 2026-11-25 |
| RLS | All tables, Some tables | All tables | Data isolation required | Spec 4 | 2026-11-25 |
| Device ID | Raw IP, Hashed cookie | Hashed cookie with rotating salt | Don't store raw IPs long-term | Spec 8.2 | 2026-11-25 |
| Provider data terms | Ignore, Log and adapt | Log terms, minimize inputs, add consent if needed | Students may be minors, terms vary | Spec 7.9 | 2026-11-25 |

---

*Last updated: 2026-11-25*