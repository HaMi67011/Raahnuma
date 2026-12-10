# Verification Log

This file records every external fact, limit, term, or version checked during the build. Each entry must include: what was checked, the official source URL, the date checked, and the finding.

## Template
| Item | Source URL | Date Checked | Finding | Status |
|------|------------|--------------|---------|--------|

---

## Phase 0: Foundations

### Architecture & Stack

| Item | Source URL | Date Checked | Finding | Status |
|------|------------|--------------|---------|--------|
| Supabase Free Tier | https://supabase.com/pricing | 2026-11-23 | 500 MB database, 1 GB file storage, 50,000 MAU, 5 GB egress, projects pause after ~1 week low activity, no automatic backups | Verified |
| GitHub Actions Free (Public Repos) | https://docs.github.com/en/billing/managing-billing-for-github-actions/about-billing-for-github-actions | 2026-11-23 | Standard runners free in public repos; private Free plan: $12/month included compute, 500 MB artifacts; scheduled workflows only on default branch, min 5 min interval, may be delayed, auto-disabled after 60 days no activity | Verified |
| Groq API OpenAI-compatible endpoint | https://console.groq.com/docs/api-reference | 2026-11-23 | Base URL: https://api.groq.com/openai/v1; structured output with `response_format: { type: "json_schema", ... }` | Verified |
| Groq Strict Schema Models | https://console.groq.com/docs/model-limits | 2026-11-23 | Strict schema (`strict: true`) supported for: openai/gpt-oss-20b, openai/gpt-oss-120b, qwen/qwen3.8-27b, meta-models/muse-spark-open. Other models: JSON Object Mode only. | Verified |
| Cloudflare Pages/Workers Free | https://pages.cloudflare.com/pricing/ | | | Pending |
| Vercel Hobby Terms | https://vercel.com/pricing | | Non-commercial use only | Pending |
| Next.js Stable Version | https://nextjs.org/ | | | Pending |
| Tailwind CSS Stable Version | https://tailwindcss.com/ | | | Pending |
| Zod Version | https://zod.dev/ | | | Pending |
| Vitest Version | https://vitest.dev/ | | | Pending |
| Playwright Version | https://playwright.dev/ | | | Pending |
| next-intl Version | https://next-intl-docs.vercel.app/ | | | Pending |

### Data Sources

| Item | Source URL | Date Checked | Finding | Status |
|------|------------|--------------|---------|--------|
| Pakistan Standard Classification of Occupations (PSCO) | https://www.pbs.gov.pk/ | 2026-11-23 | 2012 edition PDF used by LFS: 10 major groups, ~430-440 unit groups. 2015 edition also listed. Verify current edition, reuse terms, import codes. | Verified |
| HEC Recognized Campuses | https://www.hec.gov.pk/english/universities/pages/recognised.aspx | 2026-11-23 | Lists public/private universities and DAIs by province/sector with validity dates, upgrades, admission stoppages, some permitted programs. Header total (151) doesn't match table totals (96 public, 54 private). Parse rows, don't trust counts. | Verified |
| HEC Revised Curricula | https://www.hec.gov.pk/english/services/accreditation/Pages/RevisedCurricula.aspx | 2026-11-23 | ~250 entries across 16 revision years, many repeats. Good for discipline/degree taxonomy, not for who offers what. | Verified |
| HEC Undergraduate Education Policy v1.1 | https://www.hec.gov.pk/english/services/accreditation/Pages/UndergraduatePolicy.aspx | 2026-11-23 | Defines 4/5-year degrees, Associate Degrees (60-72 CH), Bachelor's (120-144 CH), NQF naming, exit rules, council accreditation list. | Verified |
| HEC Accreditation Councils | https://www.hec.gov.pk/english/services/accreditation/Pages/AccreditationCouncils.aspx | 2026-11-23 | Lists: PBC, PCATP, PM&DC, PEC, PNC, PVMC, PCP, NACTE, NAEAC, NCEAC, NBEAC, NTC, NCT, NAEAC, NCH. Allied health professionals mentioned without council. | Verified |

### AI Providers

| Item | Source URL | Date Checked | Finding | Status |
|------|------------|--------------|---------|--------|
| Gemini API Limits (per project) | https://ai.google.dev/pricing | 2026-10-28 | RPM, TPM, RPD per project (not per key); daily reset at midnight Pacific; per-model numbers in AI Studio, not guaranteed. | Verified |
| Groq API Limits (per org) | https://console.groq.com/docs/rate-limits | 2026-11-23 | RPM, RPD, TPM, TPD per org; 429 includes retry-after; x-ratelimit-* headers always returned; cached tokens don't count. | Verified |
| Gemini Data Use Terms (Free Tier) | https://ai.google.dev/terms | | Verify if prompts retained/used for product improvement, region, retention (students may be minors) | Pending |
| Groq Data Use Terms (Free Tier) | https://groq.com/terms/ | | Verify data retention, training use, region | Pending |

---

## Phase 1+: Content & Catalog

| Item | Source URL | Date Checked | Finding | Status |
|------|------------|--------------|---------|--------|
| ISCED-F License | https://uis.unesco.org/isced-f-2013 | | Verify if license allows reuse for field taxonomy | Pending |
| PEC (Pakistan Engineering Council) Program Lists | https://www.pec.org.pk/ | | Verify official list of accredited programs | Pending |
| NCEAC (Computing) Accredited Programs | https://nceac.org.pk/ | | Verify official list | Pending |
| NBEAC (Business) Accredited Programs | https://nbeac.org.pk/ | | Verify official list | Pending |
| NAEAC (Agriculture) Accredited Programs | https://naeac.org.pk/ | | Verify official list | Pending |
| PM&DC (Medical) Recognized Colleges | https://pmdc.gov.pk/ | | Verify official list | Pending |
| PVMC (Veterinary) Recognized Colleges | https://pvmc.org.pk/ | | Verify official list | Pending |
| PCP (Pharmacy) Recognized Programs | https://pharmacycouncil.org.pk/ | | Verify official list | Pending |
| PNC (Nursing) Recognized Programs | https://pnc.gov.pk/ | | Verify official list | Pending |
| PBC (Bar Council) Recognized Law Schools | https://www.pakbar.org.pk/ | | Verify official list | Pending |
| ICAP (Accounting) Recognized Programs | https://icap.org.pk/ | | Verify official list | Pending |

---

## Ongoing: Admissions Data

| University | Program | Data Type | Source URL | Date Verified | Verified By |
|------------|---------|-----------|------------|---------------|-------------|
| | | | | | |

---

*Last updated: 2026-11-25*