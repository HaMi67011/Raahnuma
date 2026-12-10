# Raahnuma — Complete Project Documentation

> **Raahnuma** is an evidence-backed career, degree, and university admissions guidance platform built for students in Pakistan. Every degree breakdown, semester curriculum, university offering, tuition fee schedule, and admission deadline is sourced directly from official **HEC (Higher Education Commission)** documents and official **Pakistani university websites** — with zero fabricated or hardcoded university facts.

---

## Table of Contents

1. [Project Overview & Core Principles](#1-project-overview--core-principles)
2. [System Architecture](#2-system-architecture)
3. [Monorepo Structure](#3-monorepo-structure)
4. [Tech Stack](#4-tech-stack)
5. [Packages Breakdown](#5-packages-breakdown)
   - [`@raahnuma/schema`](#raahnumaschema)
   - [`@raahnuma/pipeline`](#raahnumapipeline)
   - [`@raahnuma/engine`](#raahnumaengine)
   - [`@raahnuma/ai`](#raahnumaai)
   - [`@raahnuma/content`](#raahnumacontent)
   - [`@raahnuma/web`](#raahnumaweb)
6. [Web Application Pages & Interactive UI](#6-web-application-pages--interactive-ui)
7. [API Routes Reference](#7-api-routes-reference)
8. [Data Pipeline, University Website Registry & Annual Web Scraper](#8-data-pipeline-university-website-registry--annual-web-scraper)
9. [Database Architecture (Local SQLite + Supabase)](#9-database-architecture-local-sqlite--supabase)
10. [Trust, Verification & Provenance Model](#10-trust-verification--provenance-model)
11. [Current Verified Dataset Coverage](#11-current-verified-dataset-coverage)
12. [Setup & Local Development](#12-setup--local-development)
13. [Environment Variables](#13-environment-variables)
14. [NPM Scripts Reference](#14-npm-scripts-reference)
15. [CI/CD & Automated Annual Refresh Workflows](#15-cicd--automated-annual-refresh-workflows)
16. [Testing & Quality Assurance](#16-testing--quality-assurance)
17. [Additional Docs & References](#17-additional-docs--references)

---

## 1. Project Overview & Core Principles

Raahnuma helps Pakistani intermediate (FSc/ICS/FA/A-Levels) and undergraduate students navigate higher education with clarity and transparency:

- **100% Source-Verified Facts (Zero Fabrication):** No university fee, semester count, credit hour total, course list, or deadline is ever guessed or hardcoded in the codebase. Every published record carries `source_url`, `last_verified`, `status`, and `snapshot_ref` provenance metadata.
- **Separation of HEC Standards vs. University Offerings:** Official HEC revised curriculum standards (duration, semesters, credit hours, semester-by-semester courses) are stored and displayed separately from individual university program syllabi, fees, and examination policies.
- **Persistent University Website Registry + Once-a-Year Automated Refresh:** All 285 HEC-recognized universities and their discovered official URLs (admissions, programs, fees, courses, academic policies) are persisted in `data/university-website-records.json` and SQLite (`university_website_records`), and refreshed automatically on a 365-day annual cadence.
- **Local-First & Free-Tier Friendly:** Runs completely locally using generated JSON + Node's built-in SQLite (`data/raahnuma.db`) with zero cloud dependencies required, while optionally syncing to **Supabase** (Postgres + Auth) and using free-tier **Gemini** / **Groq** APIs for AI evaluation.

---

## 2. System Architecture

```mermaid
flowchart TD
    HEC["Official HEC Portal\n(Universities Directory + Revised Curricula PDFs)"]
    UNIS["285 Pakistani University Websites\n(Admissions, Programs, Courses, Fees, Policies)"]

    subgraph Pipeline["@raahnuma/pipeline (Annual Scraping & Ingestion)"]
        REG["data/university-website-records.json\n(Persistent Registry · 365-day cadence)"]
        SCRAPER["Annual Web Scraper\n(university-scraper.ts + adapters + parsers)"]
        VALID["Strict Schema & Provenance Validator\n(validateSources · validateGeneratedCatalog)"]
    end

    subgraph Storage["Data & Persistence Layer"]
        JSON["data/generated/*.json\n(Canonical Published Catalog)"]
        SQLITE["data/raahnuma.db\n(Local SQLite via node:sqlite)"]
        SUPA["Supabase Postgres + Auth\n(Optional Cloud Sync)"]
    end

    subgraph App["apps/web (Next.js 15 App Router)"]
        UI["Interactive Pages\n(Degrees, Admissions, Compare, Assessment, Roadmap)"]
        API["REST API Routes\n(/api/degrees, /api/admissions, /api/assessment, /api/auth)"]
        ENG["@raahnuma/engine\n(Scoring, Eligibility, Aggregates, Timelines)"]
        AI["@raahnuma/ai\n(Gemini + Groq Failover & Rate Limiter)"]
    end

    HEC --> SCRAPER
    UNIS --> SCRAPER
    REG <--> SCRAPER
    SCRAPER --> VALID
    VALID --> JSON
    JSON --> SQLITE
    JSON -.-> SUPA
    JSON --> API
    SQLITE -.-> API
    API --> UI
    ENG --> API
    AI --> API
```

---

## 3. Monorepo Structure

Managed with **npm workspaces** and **Turborepo** (`turbo.json`):

```text
raahnuma-package/
├── apps/
│   └── web/                          # Next.js 15 App Router web application & API routes
│       ├── src/app/                  # App Router pages & REST endpoints
│       ├── src/components/           # Interactive client components (degrees, admissions, auth, compare, roadmap)
│       └── src/lib/                  # Server-side catalog loaders, auth helpers, Supabase clients
├── packages/
│   ├── schema/                       # Shared Zod schemas & TypeScript entity types
│   ├── pipeline/                     # Official-source ingestion, annual web scraper, parsers, SQLite/Supabase sync
│   ├── engine/                       # Deterministic scoring, eligibility, aggregate & timeline calculations
│   ├── ai/                           # Gemini & Groq provider clients, rate limiter, cache, orchestrator
│   ├── content/                      # Assessment question bank, answer keys, career profiles, verification checks
│   └── tsconfig/                     # Shared TypeScript compiler configurations
├── data/
│   ├── source-registry.json          # Core static official source definitions (yearly schedule)
│   ├── university-website-records.json # Persistent 285-university URL & annual scrape registry
│   ├── degree-aliases.json           # Canonical degree name normalization aliases
│   ├── curriculum-aliases.json       # HEC discipline name & alias mapping rules
│   ├── raahnuma.db                   # Local SQLite database (auto-synced from generated catalog)
│   ├── source-snapshots/             # Verified HTML snapshots for TLS-broken official endpoints
│   └── generated/                    # Published, schema-validated catalog JSON files
│       ├── universities.json         # 285 HEC-recognized universities
│       ├── curriculum-disciplines.json # 127 HEC curriculum disciplines
│       ├── curriculum-details.json   # Extracted HEC durations, credits & semester breakdowns
│       ├── program-offerings.json    # 2,410 verified university program offerings (courses + fees)
│       ├── deadlines.json            # 391 verified official admission deadlines
│       ├── merit-records.json        # Official closing merit records
│       ├── degrees.json              # Canonical degree catalog
│       ├── university-sources.json   # Discovered official university source registry
│       ├── unmapped-programs.json    # Unmapped program names held for human review
│       └── source-runs.json          # Audit log of recent ingestion runs
├── supabase/
│   └── migrations/
│       ├── 001_initial_schema.sql    # Core user profiles, assessments, roadmaps, error reports
│       ├── 002_auth_profile_trigger.sql # Auto-profile trigger for Google/OTP/Password sign-up
│       └── 003_catalog_schema.sql    # Remote catalog tables (universities, disciplines, offerings, deadlines)
├── .github/workflows/                # CI, validation, annual source sync, keepalive, AI jobs
├── docs/                             # Operational runbook, scoring spec, decisions, verification log
├── spec/                             # Master build specification
├── data-templates/                   # CSV templates for manual curation
├── package.json                      # Root workspace scripts & Turborepo orchestration
└── turbo.json                        # Turborepo task graph
```

---

## 4. Tech Stack

| Layer | Technology |
|---|---|
| **Framework** | Next.js 15 (`App Router`, React 18, TypeScript 5.5) |
| **Styling** | Tailwind CSS 3.4, custom design tokens (`bg-bg`, `text-ink`, `text-green`, `card`, `trust-badge`) |
| **Internationalization** | `next-intl` (English / Urdu support infrastructure) |
| **Validation & Types** | Zod v4 (`@raahnuma/schema`) |
| **Monorepo Build** | npm workspaces + Turborepo 2.11 |
| **Scraping & Parsing** | Native `fetch` (with `NODE_USE_ENV_PROXY=1`), `cheerio`, `pdf-parse`, `mammoth`, `word-extractor` |
| **Local Database** | Node.js built-in SQLite (`node:sqlite` `DatabaseSync`) → `data/raahnuma.db` |
| **Cloud Database & Auth** | Supabase (`@supabase/supabase-js`, `@supabase/ssr`) — Google OAuth, Email/Phone OTP, Password |
| **AI Evaluation** | Google Gemini (`gemini-1.5-flash`) + Groq (`llama-3.1-70b-versatile`) with automatic failover & rate limiting |
| **Testing & Linting** | Vitest 4, Playwright + axe-core (a11y/E2E), ESLint 9 (`--max-warnings=0`), Prettier |
| **CI/CD & Scheduling** | GitHub Actions (annual cron sync, PR validation, regression tests) |

---

## 5. Packages Breakdown

### `@raahnuma/schema`
Defines all Zod schemas and inferred TypeScript types across the monorepo (`packages/schema/src/`):
- **`trust/trust-fields.ts`**: `TrustFieldsSchema` (`source_url`, `source_title`, `last_verified`, `retrieved_on`, `verified_by`, `status`, `confidence`, `snapshot_ref`, `notes`).
- **`entities/catalog.ts`**: `University`, `Degree`, `Career`, `CareerProfile`, `Domain`, `EntryTest`.
- **`entities/admissions.ts`**: `ProgramOffering`, `ProgramCourse`, `ProgramFee`, `Deadline`, `MeritRecord`, `UnmappedProgram`.
- **`entities/ingestion.ts`**: `SourceRegistry`, `SourceRegistryEntry`, `SourceScheduleSchema` (`daily` | `weekly` | `yearly`), `SourceRun`, `CurriculumDiscipline`, `CurriculumDetail`, `CurriculumSemester`, `CurriculumCourse`, `UniversityWebsiteRecord`, `UniversityWebsiteRegistry`.
- **`entities/assessment.ts`, `engine-output.ts`, `ai-eval.ts`, `auth.ts`, `database.ts`**: Assessment inputs, scoring outputs, AI evaluation contracts, authentication payloads, and database records.

### `@raahnuma/pipeline`
Handles all official data ingestion, live university web scraping, PDF/DOCX curriculum extraction, validation, and database synchronization (`packages/pipeline/src/`):
- **`university-scraper.ts`**: Registry-driven annual university & HEC scraper (`runAnnualUniversityScrape`, `loadOrInitUniversityWebsiteRegistry`, `isUniversityRecordDue`, `discoverLinksFromHtml`).
- **`ingest.ts`**: Multi-stage official source ingestion pipeline (`runIngestion`, `validateSources`, `findDataDir`).
- **`source-check.ts`**: Robots-aware HTTP/PDF fetcher with conditional requests (`ETag`/`Last-Modified`), snapshot verification, and `sourceIsDue()` supporting `daily`, `weekly`, and `yearly` (365-day) cadences.
- **`curriculum-documents.ts`**: HEC curriculum PDF/DOCX/DOC parser (`parseCurriculumText`) extracting degree duration, total semesters, total credit hours, and semester-by-semester course rows (including HEC numbered formats & split `3+1` / `4 (3+1)` credit notations).
- **`university-program-details.ts`**: HTML table & text extractor for university course outlines (`extractCoursesFromHtml`), multi-column fee schedules (`extractProgramFees`), and exam patterns (`extractUniversityProgramDetails`, `applyUniversityProgramDetails`).
- **`adapters/`**:
  - `hec-universities.ts`: Extracts all HEC-recognized universities and profile website links.
  - `hec-curricula.ts`: Extracts all HEC revised curriculum disciplines and document URLs.
  - `university-admissions.ts`: Extracts programs, official links, deadlines, and closing merits from university HTML pages.
- **`catalog-validation.ts` & `validate.ts`**: Enforces referential integrity, official host boundaries, provenance timestamps, and zero-review-leak guarantees before publishing.
- **`db.ts`**: Local SQLite (`data/raahnuma.db`) schema creation, transactional sync/read for all catalog entities + `university_website_records`, and optional Supabase batch upsert (`syncCatalogToSupabase`).
- **`robots.ts`, `normalization.ts`, `parsers.ts`, `aliases.ts`, `curriculum-identity.ts`, `academic-pattern.ts`, `trust.ts`**: Supporting utilities for URL security (`assertOfficialUrl`), `robots.txt` compliance, PII redaction, date/merit parsing, and canonical name mapping.

### `@raahnuma/engine`
Pure deterministic TypeScript computation engine (`packages/engine/src/`):
- **`scoring.ts`**: Multi-dimensional career & degree fit scoring algorithm.
- **`eligibility.ts`**: FSc/ICS/A-Level stream and subject eligibility checks.
- **`aggregate.ts`**: University entry-test & matric/inter aggregate calculators.
- **`alternatives.ts`**: Alternative degree & backup pathway recommendations.
- **`timeline.ts`**: Personalized admission milestone & deadline timelines.
- **`verify.ts`**: "Verify Mode" evaluator for students validating a specific degree choice.

### `@raahnuma/ai`
Resilient, quota-aware AI orchestration layer (`packages/ai/src/`):
- **`providers.ts`**: Server-side Gemini and Groq clients.
- **`orchestrator.ts`**: Automatic failover (`AI_PROVIDER_ORDER=gemini,groq`) with offline fallback share.
- **`limiter.ts`**: Per-user daily, per-IP daily, and per-minute burst rate limits respecting free-tier RPM/RPD/TPM/TPD budgets.
- **`cache.ts` & `queue.ts` & `validator.ts`**: Response caching, async job queue processing, and Zod output validation.

### `@raahnuma/content`
Curated assessment and reference content (`packages/content/src/`):
- **`questions.ts` & `answer-key.ts`**: Psychometric/aptitude assessment bank and scoring keys.
- **`seed.ts`**: Career profiles, domains, entry tests, and canonical degree metadata.
- **`verify.ts`**: Verification mode content prompts.
- **`scripts/validate-content.ts`**: Validates all seed collections and `data/university-website-records.json`.

### `@raahnuma/web`
Next.js 15 App Router frontend and backend API (`apps/web/`):
- Server-rendered catalog pages reading validated JSON / SQLite data via `apps/web/src/lib/degree-catalog.ts` and `apps/web/src/lib/admissions.ts`.
- Interactive client components in `apps/web/src/components/`.

---

## 6. Web Application Pages & Interactive UI

| Route | Component / Purpose |
|---|---|
| `/` | Landing page & overview of Raahnuma's verified guidance workflow |
| `/degrees` | **Interactive Degree Catalog** (`DegreeCatalogClient.tsx`): Instant search, field-of-study filters, 2y/4y/5y duration filters, credit/semester previews, pagination |
| `/degrees/[id]` | **Interactive Degree Breakdown** (`DegreeDetailClient.tsx`): HEC verified metadata cards (level, duration, semesters, courses, credit hours), interactive 8-semester course breakout tabs with course search & category filters, **Interactive Tuition Fee Estimator** (slider + per-semester/one-time/4-year total calculation), and searchable/filterable university offerings list (supporting acronyms like `FAST`, `NUST`, `BNU`, `LGU`, `NTU`) with expandable course & fee schedules |
| `/admissions` | **Verified Admissions Explorer** (`AdmissionsCatalogClient.tsx`): Searchable university admissions, official deadlines, program offerings, and verified links |
| `/compare` | **Side-by-Side Degree Comparison** (`DegreeComparison.tsx`): Compare HEC curricula, credits, duration, and universities across multiple disciplines |
| `/assessment` | Student aptitude, interest, and academic background assessment wizard |
| `/results` | Personalized career/degree match breakdown powered by `@raahnuma/engine` (+ optional AI insights) |
| `/verify` | "Verify Mode" — stress-test a chosen degree against academic background and career goals |
| `/roadmap` | Interactive student admission & preparation roadmap (`RoadmapClient.tsx`) |
| `/dashboard` | Authenticated student dashboard for saved assessments & roadmaps |
| `/login` & `/register` | Authentication UI supporting Email/Password, Google OAuth (`SocialAuthButtons.tsx`), and Email/Phone OTP (`OtpSignIn.tsx`) |
| `/report-error` | User feedback form to report inaccurate or outdated university data |
| `/privacy` & `/terms` | Privacy policy and terms of service |

---

## 7. API Routes Reference

| Endpoint | Method(s) | Description |
|---|---|---|
| `/api/degrees` | `GET` | Query paginated HEC degree catalog (`?q=`, `&field=`, `&level=`, `&page=`) |
| `/api/degrees/[id]` | `GET` | Full JSON payload for a degree: HEC curriculum breakdown, semester courses, and all verified university offerings (courses + fees) |
| `/api/admissions` | `GET` | Verified universities, program offerings, deadlines, and coverage statistics |
| `/api/assessment/submit` | `POST` | Runs `@raahnuma/engine` scoring (+ optional AI evaluation) and returns ranked matches |
| `/api/verify` | `POST` | Evaluates a student's chosen degree in Verify Mode |
| `/api/report-error` | `POST` | Submits a data correction report |
| `/api/health` | `GET` | Health check endpoint (used by keepalive workflow) |
| `/api/cron/ai-jobs` | `GET` / `POST` | Protected by `CRON_SECRET`; processes queued background AI evaluation jobs |
| `/api/auth/login` | `POST` | Sign in with Supabase email/password |
| `/api/auth/register` | `POST` | Create a new user account |
| `/api/auth/logout` | `POST` | Sign out and clear session cookies |
| `/api/auth/me` | `GET` | Return current authenticated user profile |
| `/api/auth/otp/send` | `POST` | Send 6-digit email or SMS OTP via Supabase |
| `/api/auth/otp/verify` | `POST` | Verify 6-digit OTP and establish session |
| `/auth/callback` | `GET` | OAuth callback handler for Google Sign-In |

---

## 8. Data Pipeline, University Website Registry & Annual Web Scraper

### How the Registry-Driven Annual Scraper Works
1. **Persistent University Registry (`data/university-website-records.json`)**:
   - Tracks all **285 HEC-recognized universities** with their official `hec_profile_url`, `hec_website_url`, `resolved_website_url`, `allowed_hosts`, `discovered_urls` (`admissions`, `programs`, `fees`, `courses`, `academics`), `scrape_schedule: "yearly"`, `last_scraped_at`, `next_refresh_at` (+365 days), `scrape_status`, `http_status`, `error`, and `extracted_summary`.
   - Validated by `UniversityWebsiteRegistrySchema` on every `npm run validate`.
2. **Once-a-Year (365-Day) Cadence**:
   - `isUniversityRecordDue()` and `sourceIsDue()` check whether `now - last_scraped_at >= 365 days`.
   - Running `npm run scrape:universities` automatically skips any university already refreshed within the last 365 days, unless `--force` is passed.
   - Supports targeted flags:
     - `--force` — force re-scrape all universities regardless of timestamp
     - `--retry-unreachable` — retry only previously unreachable sites
     - `--university=fast_nu,nust` — scrape specific university IDs
     - `--max=20` — cap batch size
     - `--concurrency=16` — tune concurrent distinct-host workers (default 12, max 20)
     - `--no-hec` — skip HEC curriculum PDF re-parsing
     - `--sync-supabase` — attempt remote Supabase upsert after local SQLite sync
3. **Polite, Secure Crawling**:
   - Enforces official university HTTPS hosts via `assertOfficialUrl()` (stripping `www.` so official subdomains like `admissions.*` are permitted while lookalike/external hosts are rejected).
   - Checks and obeys `robots.txt` per host; never bypasses anti-bot/CAPTCHA challenges (records `unreachable` or `robots_denied` cleanly and preserves prior verified facts).
   - Uses `NODE_USE_ENV_PROXY=1` so Node's native `fetch()` honors system/proxy CA certificates with full TLS verification.
4. **HEC Curriculum PDF Re-Extraction**:
   - Downloads official `hec.gov.pk` Revised Curriculum PDFs and extracts duration, semester counts, minimum credit hours, and 8-semester course tables into `data/generated/curriculum-details.json`.

---

## 9. Database Architecture (Local SQLite + Supabase)

### Local SQLite (`data/raahnuma.db`)
Managed by `packages/pipeline/src/db.ts` via Node's native `node:sqlite` (`DatabaseSync`), requiring zero external database server:

| Table | Purpose |
|---|---|
| `universities` | All 285 HEC-recognized universities, locations, sectors, official URLs, trust JSON |
| `university_website_records` | Persistent registry of all 285 university websites, discovered subpages, scrape status, `last_scraped_at`, and `next_refresh_at` |
| `curriculum_disciplines` | All 127 HEC curriculum disciplines, aliases, revision history, PDF URLs |
| `curriculum_details` | Extracted HEC durations, semesters, credit hours, and semester-by-semester courses |
| `program_offerings` | All 2,410 verified university offerings with scraped `courses_json`, `fees_json`, `exam_components_json`, and provenance |
| `deadlines` | Official university admission deadlines (`Asia/Karachi` timezone) |
| `merit_records` | Official closing merit aggregates |

### Supabase Remote Migrations (`supabase/migrations/`)
1. **`001_initial_schema.sql`**: User profiles, saved assessments, roadmaps, AI job queue, error reports, and Row-Level Security (RLS) policies.
2. **`002_auth_profile_trigger.sql`**: Idempotent Postgres trigger auto-creating `profiles` rows on Google OAuth, OTP, or email/password registration.
3. **`003_catalog_schema.sql`**: Mirrors the catalog tables (`universities`, `curriculum_disciplines`, `curriculum_details`, `program_offerings`, `deadlines`, `merit_records`) in Supabase. Run this SQL in the Supabase SQL Editor, then run `npm run db:sync` to populate Supabase remotely.

---

## 10. Trust, Verification & Provenance Model

Every published entity includes a `trust` block (`TrustFieldsSchema`):
- `status`: `VERIFIED` | `STALE` | `UNVERIFIED` | `NEEDS_REVIEW` (`NEEDS_REVIEW` records are rejected by `validateGeneratedCatalog` and never published to users).
- `source_url` & `source_title`: Exact official HEC or university URL where the fact was extracted.
- `last_verified` & `retrieved_on`: ISO-8601 verification timestamps.
- `snapshot_ref`: SHA-256 hash of the fetched content.
- **Provenance Atomicity**:
  - Course lists, semester counts, or course counts require `course_details_source_url` + `course_details_last_verified`.
  - Academic systems or exam components require `exam_pattern_source_url` + `exam_pattern_last_verified`.
  - Every fee item requires its own official `source_url` + `last_verified`.
  - Unmapped university program names are never silently forced onto wrong disciplines — they are held in `data/generated/unmapped-programs.json` for alias review.

---

## 11. Current Verified Dataset Coverage

Snapshot after the full live crawl of all 285 HEC-recognized universities and 107 HEC curriculum PDFs:

| Metric | Verified Count |
|---|---|
| HEC-recognized universities tracked | **285** (`170` scraped with data, `50` partial, `64` unreachable/blocked, `1` robots-denied) |
| Official university subpage URLs recorded | **2,759** (admissions, programs, fees, courses, academic policies) |
| Universities with verified program offerings | **157** |
| Total verified program offerings | **2,410** |
| Universities with verified semester course outlines | **16** (**124** offerings) |
| Universities with verified fee schedules | **61** (**992** offerings) |
| Verified official admission deadlines | **391** |
| HEC curriculum disciplines cataloged | **127** |
| HEC curricula with verified duration | **86** |
| HEC curricula with verified total credit hours | **95** |
| HEC curricula with full semester-by-semester courses | **8** |

---

## 12. Setup & Local Development

### Prerequisites
- **Node.js 20+** (Node 22.15+ / 25 recommended for built-in `node:sqlite` and `NODE_USE_ENV_PROXY=1`)
- **npm 10+**

### Quick Start

```bash
# 1. Install all workspace dependencies
npm install

# 2. Build all packages (schema, content, engine, ai, pipeline, web)
npm run build

# 3. Sync generated catalog & university website records into local SQLite (data/raahnuma.db)
npm run db:sync

# 4. Start the development server (http://localhost:3000)
npm run dev
```

### Running the Annual University & HEC Scraper Locally

```bash
# Annual mode — automatically skips universities refreshed within the last 365 days
npm run scrape:universities

# Force a full refresh across all 285 universities & HEC curriculum PDFs
npm run scrape:universities:force

# Targeted refresh for specific universities (example: FAST & NUST)
NODE_USE_ENV_PROXY=1 npx tsx packages/pipeline/scripts/scrape-university-catalogs.ts --university=fast_nu,nust --force
```

---

## 13. Environment Variables

The core catalog, degree breakdowns, admissions explorer, comparison tool, and local SQLite mode work **without any cloud credentials**. Copy `.env.example` to `.env` (or `apps/web/.env.local`) to enable optional Supabase Auth/DB and AI evaluation:

| Variable | Required? | Purpose |
|---|---|---|
| `NEXT_PUBLIC_APP_NAME` / `NEXT_PUBLIC_APP_URL` | Optional | Display name and canonical app URL (`http://localhost:3000`) |
| `NEXT_PUBLIC_SUPABASE_URL` | Optional | Supabase project URL for Auth & cloud DB |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Optional | Public Supabase anon key (browser-safe) |
| `SUPABASE_SERVICE_ROLE_KEY` | Optional (server-only) | Server-side Supabase key for `npm run db:sync` |
| `GEMINI_API_KEY` / `GEMINI_MODEL` | Optional (server-only) | Google Gemini API credentials for AI evaluation |
| `GROQ_API_KEY` / `GROQ_MODEL` | Optional (server-only) | Groq API credentials (failover provider) |
| `AI_PROVIDER_ORDER` / `AI_MODE` | Optional | Provider priority (`gemini,groq`) and failover mode |
| `CRON_SECRET` | Optional (server-only) | Bearer secret protecting `/api/cron/ai-jobs` |
| `CONTENT_MODE` | Optional | Set to `seed` for local/offline assessment content |
| `RAAHNUMA_DB_PATH` | Optional | Custom override path for local SQLite database (defaults to `data/raahnuma.db`) |

> **Security Note:** Never commit `.env` or `.env.local`, and never expose API keys or `SUPABASE_SERVICE_ROLE_KEY` with a `NEXT_PUBLIC_` prefix.

---

## 14. NPM Scripts Reference

| Script | Description |
|---|---|
| `npm run dev` | Start Turborepo dev servers (Next.js web app on `http://localhost:3000` + package watchers) |
| `npm run build` | Build all packages and the production Next.js app |
| `npm start` | Serve the production Next.js build on port 3000 |
| `npm run lint` | Run ESLint across all packages (`--max-warnings=0` in `@raahnuma/web`) |
| `npm run typecheck` | Run TypeScript `tsc --noEmit` across all 7 workspaces |
| `npm test` | Build packages and execute all Vitest unit & integration suites |
| `npm run test:e2e` | Run Playwright E2E and axe-core accessibility tests |
| `npm run validate` | Full build + content validation + pipeline data validation + source provenance validation |
| `npm run validate:sources` | Validate generated JSON catalog, host rules, and cross-record references |
| `npm run ingest:sources` | Run the registry-based HEC & university source ingestion pipeline |
| `npm run scrape:universities` | Run the annual university & HEC scraper (skips records < 365 days old) |
| `npm run scrape:universities:force` | Force a full live crawl across all 285 universities & HEC curriculum PDFs |
| `npm run db:sync` | Sync generated catalog & 285 university website records to local SQLite (+ Supabase if configured) |
| `npm run format` | Format codebase with Prettier |

---

## 15. CI/CD & Automated Annual Refresh Workflows

All automation runs natively via **GitHub Actions** (`.github/workflows/`) with no third-party orchestration tools:

| Workflow | Schedule / Trigger | What It Does |
|---|---|---|
| `source-check.yml` | **Once a year** (`cron: '0 21 1 7 *'` — July 1st at 02:00 PKT, before Fall admissions) + manual `workflow_dispatch` (with `force` toggle) + PR/push on `data/**` | Runs `npm run ingest:sources` and `npm run scrape:universities`, validates all data & tests, and auto-commits updated `data/university-website-records.json`, `data/generated/`, and `data/source-registry.json` |
| `ci.yml` | PRs & pushes to `main` | Installs, builds, lints, typechecks, and runs test suites |
| `data-validate.yml` | PRs modifying `data/**` | Runs strict schema & data quality checks |
| `keepalive.yml` | Monthly cron | Pings `/api/health` and keeps repository active |
| `ai-jobs.yml` | Scheduled / manual | Triggers `/api/cron/ai-jobs` when cloud credentials are configured |

---

## 16. Testing & Quality Assurance

- **Unit & Integration Tests (Vitest)**:
  - `@raahnuma/pipeline`: 11 test files, **102 tests** covering HEC university/curricula adapters, PDF/DOCX curriculum parsing, HTML fee & course extraction, annual 365-day cadence (`university-scraper.test.ts`, `source-check.test.ts`), catalog validation, robots.txt enforcement, and ingestion preservation guarantees.
  - `@raahnuma/engine`, `@raahnuma/ai`, `@raahnuma/content`, `@raahnuma/schema`, `@raahnuma/web`: Scoring logic, caching, question validation, Zod schemas, catalog loaders, auth/OTP helpers.
- **Browser E2E & Accessibility (Playwright + axe-core)**:
  - Run via `npm run test:e2e`.
- **Verification Gate**:
  - Every change can be verified end-to-end with:
    ```bash
    npm run validate && npm run lint && npm run typecheck && npm test
    ```

---

## 17. Additional Docs & References

- [README.md](./README.md) — Quick start & authentication setup guide
- [docs/RUNBOOK.md](./docs/RUNBOOK.md) — Operational procedures & incident runbook
- [docs/SCORING.md](./docs/SCORING.md) — Assessment & career scoring methodology
- [docs/AI_EVALUATION.md](./docs/AI_EVALUATION.md) — AI evaluation architecture & guardrails
- [docs/SOURCES.md](./docs/SOURCES.md) — Official source policy & curation guidelines
- [docs/DECISIONS.md](./docs/DECISIONS.md) — Architecture Decision Records (ADRs)
- [docs/VERIFICATION_LOG.md](./docs/VERIFICATION_LOG.md) — External fact verification audit log
- [spec/RAAHNUMA_MASTER_BUILD_SPEC.md](./spec/RAAHNUMA_MASTER_BUILD_SPEC.md) — Master build specification
