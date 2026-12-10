# Runbook

Operational procedures for common scenarios.

---

## 1. Rotating API Keys

### Gemini
1. Go to Google AI Studio → API Keys
2. Create new key, label with date
3. Update `GEMINI_API_KEY` in hosting provider secrets
4. Deploy
5. Revoke old key after confirming new one works

### Groq
1. Go to Groq Console → API Keys
2. Create new key
3. Update `GROQ_API_KEY` in hosting provider secrets
4. Deploy
5. Revoke old key

### Supabase
1. Go to Supabase Dashboard → Settings → API
2. Regenerate `anon` and `service_role` keys
3. Update in hosting provider secrets
4. Deploy

---

## 2. Provider Outage

### Gemini Down
- Circuit breaker opens automatically on 429/5xx
- Orchestrator fails over to Groq
- If Groq also down: return engine result with `aiStatus: "unavailable"`
- Monitor: check provider status pages, logs show circuit state
- When restored: circuit auto-resets on success

### Groq Down
- Same as above, fails back to Gemini if available

### Both Down
- Engine result served immediately
- `ai_jobs` queue builds up
- When either recovers: cron job processes queue
- Alert if queue > 100 or circuit open > 1 hour

---

## 3. Quota Exhaustion

### Daily Limit Reached (Gemini or Groq)
- Limiter blocks new AI calls
- Engine result served with `aiStatus: "unavailable"`
- User sees: "AI review unavailable today. Your results are ready based on the assessment engine. AI explanations will resume tomorrow at [midnight Pacific / org reset time]."
- Queue jobs for next day

### Per-User/IP Limit Reached
- User sees: "You've reached the daily limit for AI reviews. Please try again tomorrow."
- Engine result still available

### Budget Fraction (AI_SAFETY_FACTOR)
- Default 0.7 (70% of real limits)
- Adjust in env vars if real limits change
- Monitor: admin view shows usage vs budget

---

## 4. Correcting a Wrong Fact (Fast Path)

### Admissions Data Error Reported
1. Receive the error report via `/api/report-error` or a GitHub issue.
2. Verify the claim against the linked official source and inspect `data/generated/source-runs.json`.
3. Fix the registry entry, adapter pattern, parser, or exact degree alias rather than hand-editing generated facts.
4. Run a forced local refresh and validation:
   ```bash
   npm run ingest:sources --workspace=@raahnuma/pipeline -- --force
   npm run validate:sources
   npm run test --workspace=@raahnuma/pipeline
   ```
5. Review `data/generated/unmapped-programs.json`; add an alias only when the degree mapping is unambiguous.
6. Commit changed generated files and `data/source-registry.json` with source evidence. A push to `main` rebuilds `/admissions` and `/api/admissions`.
7. If a fact cannot be verified, keep it unpublished. Never invent a duration, cutoff, deadline, credit-hour value, or recognition status.

### Career/Degree Fact Error
1. Same process, lower risk label
2. Update `packages/content/` JSON
3. PR review → merge → deploy

---

## 5. Database Pause (Supabase Free Tier)

### Prevention
- `keepalive.yml` workflow pings `/api/health` monthly when `HEALTH_ENDPOINT` is configured
- A separate database heartbeat is not configured in the local build
- Ensure at least a few requests/day

### Recovery
1. Go to Supabase Dashboard → Project paused? Click "Restore"
2. Restore typically < 1 hour
3. If data loss: use periodic export (see below)

### Periodic Export (No Auto Backups)
- Schedule: weekly GitHub Action
- Export: `pg_dump` to compressed SQL
- Store: GitHub Artifacts (500 MB limit) or external (verify free option)
- Document restore: `pg_restore` into new Supabase project

---

## 6. Scheduled Workflow Auto-Disable (GitHub Actions)

### Cause
- Public repo: no activity for 60 days → scheduled workflows disabled

### Prevention
- `keepalive.yml`: monthly commit or issue comment
- Verify: merged PRs count as activity? (check docs)
- Manual `workflow_dispatch` always available

### Recovery
1. Go to Actions tab → "Enable workflows" button
2. Or push a commit

---

## 7. Deployment Issues

### Build Fails
- Check CI logs: lint, typecheck, test, content validation, data quality tests
- Fix locally, push

### Deploy Fails (Hosting)
- Check hosting provider logs
- Verify env vars set correctly (production vs preview)
- Check secrets not in client bundle

### Preview Deploy Not Working
- Verify host free tier allows preview deployments
- Check PR triggers

---

## 8. Content Validation Failures

### Zod Schema Validation Error
- Check `data-validate.yml` logs
- Invalid JSON in `data/` or `packages/content/`
- Fix data to match schema, or update schema if intentional (with migration)

### Data Quality Test Failure
- Dates invalid, fee amounts negative, merit out of scale, etc.
- Fix source data, re-run validation

### Coverage Report
- Generated on every data change
- Published to `/data` route
- Review for stale/unverified data

---

## 9. Security Incidents

### API Key Leaked
1. Rotate immediately (Section 1)
2. Check logs for unauthorized usage
3. Revoke compromised key
4. Audit: how did it leak? Fix process.

### PII in Logs/Database
1. Identify scope
2. Purge from logs (if possible)
3. Delete from database
4. Fix code that caused it (validate no free text in logs, hash IPs)

### Dependency Vulnerability
- `npm audit` in CI
- Update vulnerable packages
- If unpatchable: assess risk, document mitigation

---

## 11. Admissions Source Ingestion

### Schedule and Manual Run
- `source-check.yml` runs daily at 02:23 Asia/Karachi (21:23 UTC).
- Use GitHub Actions → Admissions Source Sync → Run workflow for a manual refresh. Ingestion publishes only when dispatched from `main`.
- Concurrency protection prevents overlapping runs. A data commit on `main` triggers validation and the normal production rebuild, not another ingestion loop.
- The workflow builds content/schema/pipeline, runs ingestion, validates generated data, runs pipeline tests, and commits only changed generated data and registry state. No empty commit is created.

### Safety Model
- Sources must be registry-approved, official-host URLs and obey robots policy.
- Conditional ETag/Last-Modified requests avoid unnecessary downloads; `--force` bypasses them for recovery.
- HTML/PDF text is normalized and obvious personal identifiers are redacted before hashing or persistence.
- A failed, unchanged, malformed, or empty source run preserves the previous published value.
- Dates require strict parsing in Asia/Karachi context. Cutoffs require numeric value, scale, program, cycle, seat type, list round, and official evidence.
- Ambiguous extractions are excluded from public factual claims. Unmapped names remain review-only.

### Source Outage Triage
1. Open `/admissions` → Official source health and inspect HTTP status and warnings.
2. Check the university's public admissions page and robots policy. A 403 is recorded as a source failure; do not bypass access controls.
3. Keep the previous publication. Re-run manually after the source recovers.
4. If the HTML/PDF structure changed, update the adapter and fixtures, run regression tests, then force ingestion.
5. HEC university recognition is not a cutoff or program-accreditation claim. Keep those badges and data fields separate.

## 12. Authentication Provider Setup and Recovery

### Database and URLs
1. Run `supabase/migrations/001_initial_schema.sql`, then `002_auth_profile_trigger.sql`, in the Supabase SQL Editor or with a linked CLI project using `supabase db push`.
2. The trigger is idempotent through `ON CONFLICT (user_id) DO NOTHING`, populates `full_name` from Google/password metadata and `phone` from phone signups, and backfills missing existing profiles.
3. The trigger function is `SECURITY DEFINER` with an empty `search_path` and schema-qualified table access, so it works with RLS enabled without granting broad client access.
4. In Supabase → Authentication → URL Configuration, set the canonical Site URL and allow:
   - `http://localhost:3000/auth/callback`
   - `https://<production-host>/auth/callback`
5. Set `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_SUPABASE_URL`, and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in `apps/web/.env.local` or hosting secrets. Never publish service-role, Google client-secret, or Twilio credentials.

### Google OAuth
1. In Google Cloud Console → APIs & Services → OAuth consent screen, configure the app name, support email, developer contact, and `openid email profile` scopes.
2. Create a Web application OAuth client under Credentials.
3. Add `https://<project-ref>.supabase.co/auth/v1/callback` as the authorized redirect URI. Add local/production JavaScript origins if Google requires them.
4. In Supabase → Authentication → Providers → Google, enable Google and paste the client ID and client secret. Keep the secret in Supabase only.
5. The app redirects to a local `/auth/callback?next=...`; the route exchanges the code and rejects external or encoded external `next` paths.

### Email OTP
1. Keep Supabase's Email provider enabled.
2. In Authentication → Email Templates → Magic Link, include `{{ .Token }}`, for example `Your Raahnuma verification code is {{ .Token }}`.
3. Do not use only `{{ .ConfirmationURL }}` for the code-entry UI. Password-signup confirmation uses the separate Confirm signup template.
4. `/api/auth/otp/send` uses `signInWithOtp` with `shouldCreateUser: true`; `/api/auth/otp/verify` uses six-digit `type: 'email'` verification.
5. Responses are intentionally generic to avoid revealing whether an address is registered. Check Supabase Auth logs for delivery/provider failures.

### Pakistani Phone OTP
1. In Supabase → Authentication → Providers → Phone, enable phone sign-in.
2. Configure Twilio or another supported SMS provider. Enter Account SID, auth token, and messaging-service/sender details in Supabase, never in browser environment variables.
3. Confirm Pakistani SMS availability, sender registration, pricing, and regulatory requirements with the provider before launch.
4. Use Supabase test phone numbers and fixed codes for development where possible.
5. Inputs normalize `03XXXXXXXXX` to `+923XXXXXXXXX`; `+92XXXXXXXXXX` and `92XXXXXXXXXX` are accepted. Landlines and malformed prefixes are rejected before provider access.

### Troubleshooting
- **Google redirect mismatch:** confirm the exact Supabase `/auth/v1/callback` URI in Google Cloud and both app callback URLs in Supabase URL Configuration.
- **Email contains a link but no usable code:** update the Magic Link template to include `{{ .Token }}`.
- **SMS never arrives:** verify the provider is enabled, Pakistani delivery is supported, the sender is registered, and Supabase Auth logs show an accepted request. Use a Supabase test number to isolate provider delivery.
- **User exists but profile is missing:** confirm migration 002 ran, inspect the `on_auth_user_created` trigger, and verify `user_profiles` has the existing RLS policies. Re-running the migration is safe.
- **Session repeatedly refreshes:** confirm `apps/web/src/middleware.ts` is deployed, the server client uses `getAll`/`setAll`, and auth responses are not cached by a CDN.
- **Generic OTP error:** this is intentional anti-enumeration behavior. Use server/Supabase logs rather than exposing account existence to the browser.

## 13. Contact & Escalation

| Role | Contact | When |
|------|---------|------|
| Maintainer | | Build failures, deploy issues |
| Domain Expert | | Admissions data verification |
| Counselor | | Question/profile review, AI evaluation review |
| Hosting Support | | Platform outages, quota issues |

---

*Last updated: 2026-11-25*