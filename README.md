# Raahnuma

Career guidance platform for students in Pakistan. Free-plan only, no n8n.

## Project Structure

```
/ (monorepo root)
├── apps/
│   └── web/                    # Next.js site (PWA), API routes
├── packages/
│   ├── engine/                 # Pure TS: scoring, shortlist, eligibility, timeline
│   ├── ai/                     # Provider clients, limiter, validator, evaluation orchestration
│   ├── content/                # JSON/MD: careers, profiles, degrees, universities, tests, questions
│   ├── schema/                 # Zod schemas + shared types
│   └── pipeline/               # Official-source registry, ingestion, validation, publishing
├── data/                       # Admissions facts as JSON (public data repo)
├── data-templates/             # CSV templates for data entry
├── docs/
│   ├── VERIFICATION_LOG.md     # Verification records for all external facts
│   ├── DECISIONS.md            # Architecture and product decisions
│   ├── SCORING.md              # Scoring engine documentation
│   ├── AI_EVALUATION.md        # AI evaluation layer documentation
│   ├── SOURCES.md              # Sources registry
│   ├── PILOT_NOTES.md          # Pilot testing records
│   └── RUNBOOK.md              # Operational procedures
├── .github/workflows/          # CI/CD and data pipeline workflows
└── spec/
    └── RAAHNUMA_MASTER_BUILD_SPEC.md  # Complete build specification
```

## Getting Started

### Prerequisites

- Node.js 20+
- npm 10+

### Installation

```bash
# Install dependencies
npm install

# Build all packages
npm run build

# Run development server
npm run dev
```

### Environment Variables

The core app runs locally without cloud credentials. To enable optional cloud and AI features, copy `.env.example` to `apps/web/.env.local` and fill in your values:

```bash
cp .env.example apps/web/.env.local
```

Optional secrets (never commit these):
- `GEMINI_API_KEY` - Google AI Studio API key
- `GROQ_API_KEY` - Groq Console API key
- `SUPABASE_SERVICE_ROLE_KEY` - Supabase service role key
- `CRON_SECRET` - Strong random secret for cron authentication

Authentication uses only `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in the browser. Google OAuth client secrets and Twilio credentials stay in their provider dashboards; never expose them as `NEXT_PUBLIC_` variables.

## Authentication Setup

The core app works without cloud credentials. Google and OTP controls display a configuration message until Supabase is connected.

1. **Apply the database migrations.** In the Supabase SQL Editor, run `supabase/migrations/001_initial_schema.sql` and then `supabase/migrations/002_auth_profile_trigger.sql`, or use a linked Supabase CLI project with `supabase db push`. Migration 002 creates profiles idempotently for Google, password, email OTP, and phone OTP users, and backfills missing profiles for existing users.
2. **Configure application URLs.** In Supabase Dashboard → Authentication → URL Configuration, set the canonical Site URL and allow these redirect URLs:
   - `http://localhost:3000/auth/callback`
   - `https://<your-production-host>/auth/callback`
3. **Enable Google.** In Google Cloud Console → APIs & Services → OAuth consent screen, configure the app name, support email, developer contact, and `openid email profile` scopes. Create a Web application OAuth client under Credentials and add `https://<project-ref>.supabase.co/auth/v1/callback` as an authorized redirect URI. Copy the Google client ID and client secret into Supabase Dashboard → Authentication → Providers → Google and enable the provider. Add local and production JavaScript origins where required by Google.
4. **Enable email OTP.** Keep the Supabase Email provider enabled. In Authentication → Email Templates → Magic Link, include `{{ .Token }}` in the message, for example `Your Raahnuma verification code is {{ .Token }}`. Do not rely on `{{ .ConfirmationURL }}` for the code-entry flow. Supabase sends the six-digit code used by `/api/auth/otp/verify`.
5. **Enable phone OTP.** In Authentication → Providers → Phone, enable phone sign-in and configure Twilio or another Supabase-supported SMS provider. Store the provider Account SID, auth token, and messaging-service/sender details only in Supabase. Confirm Pakistani SMS delivery availability, sender registration, pricing, and regulatory requirements before production use. Use Supabase test phone numbers with fixed codes for development where possible.
6. **Set environment variables.** Copy `.env.example` to `apps/web/.env.local` and set `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_SUPABASE_URL`, and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Keep `.env.local` uncommitted.

Real Google consent and SMS delivery require the project owner's Supabase, Google Cloud, and SMS-provider accounts. Local tests use mocks and validation paths without inventing provider credentials.

## Available Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start all development servers |
| `npm run build` | Build all packages |
| `npm start` | Start the built web app on port 3000 |
| `npm run lint` | Run linting |
| `npm run typecheck` | Run TypeScript type checking |
| `npm run test` | Run all tests |
| `npm run test:watch` | Run tests in watch mode |
| `npm run validate` | Validate content and bundled admissions data |
| `npm run ingest:sources` | Fetch due official sources and publish validated changes |
| `npm run validate:sources` | Validate generated admissions JSON and cross-record references |
| `npm run test:e2e --workspace=@raahnuma/web` | Run Playwright browser regression tests |
| `npm run format` | Format code with Prettier |

## Development Workflow

1. **Phase 0**: Foundations - scaffold monorepo, verify all external dependencies
2. **Phase 1**: Content site and catalog seed
3. **Phase 2**: Question bank, engine, assessment, Verify mode
4. **Phase 3**: AI evaluation (Gemini + Groq)
5. **Phase 4**: Accounts, roadmap, data operations
6. **Phase 5**: Urdu, PWA, optional assistant
7. **Phase 6**: Launch readiness

## Data Pipeline

All automation runs via GitHub Actions (no n8n/Zapier/Make):

- `source-check.yml` - Validate bundled admissions data on relevant changes, ingest official sources daily at 02:23 Asia/Karachi, and support manual runs from `main`
- `data-validate.yml` - Schema validation and data quality tests on PRs
- `keepalive.yml` - Monthly health check and repository heartbeat
- `ai-jobs.yml` - Optional AI queue endpoint check when cloud credentials are configured

`data/source-registry.json` defines official HEC, NUST, FAST-NUCES, and UET Lahore sources, allowed hosts, schedules, and extraction patterns. The pipeline checks robots policies, uses conditional requests, redacts obvious personal identifiers, and isolates source failures. It publishes only schema-valid, unambiguously mapped facts; missing or ambiguous values preserve the previous publication and unmapped program names go to `data/generated/unmapped-programs.json` for review.

Generated files in `data/generated/` power the database-free `/degrees` and `/api/degrees` catalogs across every HEC discipline, plus `/admissions` and `/api/admissions` for validated program facts. The workflow validates output and runs pipeline tests before committing changed generated data and registry state to `main`; unchanged runs do not create empty commits. HEC recognition, curriculum taxonomy, admission cutoffs, and program accreditation remain separate facts. Merit history is not a prediction.

## Key Principles

- **Zero recurring cost** - Free tiers only
- **No workflow automation platforms** - Plain scripts run by GitHub Actions
- **Web first, app-ready** - Core logic in pure TS packages
- **Guidance, not verdicts** - Results are suggestions from a short test
- **Verify before you build** - Every external fact logged with source and date
- **Never invent real-world facts** - Without source, store as UNVERIFIED

## Documentation

- [Master Build Specification](spec/RAAHNUMA_MASTER_BUILD_SPEC.md)
- [Design Specification](design/DESIGN_SPEC.md)
- [Verification Log](docs/VERIFICATION_LOG.md)
- [Decisions Log](docs/DECISIONS.md)
- [Scoring Engine](docs/SCORING.md)
- [AI Evaluation](docs/AI_EVALUATION.md)
- [Sources Registry](docs/SOURCES.md)
- [Runbook](docs/RUNBOOK.md)

## License

Proprietary - All rights reserved.