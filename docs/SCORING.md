# Scoring Engine Documentation

This document describes the deterministic scoring engine (`packages/engine`) formulas, versioning, and behavior.

## Version
`ENGINE_VERSION = "1.0.0"` — increment on any formula or weight change.

---

## 1. Normalization

### Likert Scales
- **Likert 1–5** (Interests): `(v − 1) / 4 × 100`
- **Likert 1–4** (Work style): `(v − 1) / 3 × 100`
- **Reverse items**: `6 − v` (for 1–5) or `5 − v` (for 1–4) before normalization

### Aptitude
- Per subscale (num, log, ver, spa): percent correct = `correct / total × 100`
- Overall aptitude reported but careers use subscale weights

### Interest Types
- Each type (R,I,A,S,E,C) = mean of its 3 items (after normalization)

### Traits
- Each trait = its single item score (after normalization)

### Values
- Count of times each axis chosen across 6 forced choices (0–6), then `× 100 / 6`

### Try-out
- Per family (software, data, hardware): percent correct over that family's items

---

## 2. Career Fit Formula

For each career `c` with profile `P_c`:

```
interest_c  = Σ_t P_c.interest_w[t] × Interest[t]           (t = R,I,A,S,E,C; Σw = 1)
aptitude_c  = Σ_a P_c.aptitude_w[a] × Aptitude[a]           (a = num,log,ver,spa; Σw = 1)
workstyle_c = Σ_k P_c.trait_w[k]    × Trait[k]              (Σw = 1)
values_c    = 100 × (chosen_axes ∩ P_c.value_tags).length / 6
tryout_c    = mean( Family[f] for f in P_c.tryout_families )  (omit if none answered)

Fit_c = Σ_comp W[comp] × comp_c / Σ_comp W[comp]
        (sum only over available components)

Default W: interest 0.30, aptitude 0.30, workstyle 0.15, values 0.10, tryout 0.15
```

Components with no data are dropped and remaining weights renormalized.

**Fit Labels:**
- Strong ≥ 75
- Moderate 55–74
- Weak < 55

---

## 3. Career Profiles (Starting Hypotheses)

| Career | Interest (R/I/A/S/E/C) | Aptitude (num/log/ver/spa) | Traits | Value Tags | Try-out |
|--------|------------------------|----------------------------|--------|------------|---------|
| software_engineer | .10/.40/.15/.10/.10/.15 | .25/.45/.20/.10 | focus .30, persistence .30, ambiguity .15, structure .10, collaboration .15 | pay, challenge, creativity, flexibility, abroad | software |
| data_scientist | 0/.50/.05/.15/.10/.20 | .45/.30/.20/.05 | ambiguity .30, persistence .25, focus .20, communication .15, structure .10 | pay, challenge, creativity, flexibility, abroad | data, software |
| cybersecurity_analyst | .15/.35/.05/.10/.10/.25 | .20/.45/.20/.15 | pressure .30, focus .25, structure .20, persistence .25 | pay, security, challenge, structure | software |
| embedded_iot_robotics | .40/.35/.05/.05/.05/.10 | .30/.30/.10/.30 | handson .30, persistence .30, focus .20, structure .20 | challenge, creativity, structure | hardware, software |
| electrical_engineer | .35/.35/.05/.05/.05/.15 | .35/.25/.10/.30 | structure .25, persistence .25, handson .25, focus .25 | security, structure, impact, home | hardware |
| mechanical_engineer | .45/.30/.05/.05/.05/.10 | .30/.20/.10/.40 | handson .35, persistence .25, collaboration .20, pressure .20 | security, structure, impact, home | hardware |
| civil_engineer | .35/.25/.05/.05/.15/.15 | .30/.20/.15/.35 | structure .30, collaboration .25, handson .25, pressure .20 | security, structure, impact, home | (none) |

**Note:** These are hypotheses. Calibrate in pilot. Store as `CareerProfile` with `profile_version`.

---

## 4. Shortlist, Ties, Eligibility

- Rank by `Fit_c` descending
- Tie-break: higher aptitude → alphabetical `career_id` (deterministic)
- Shortlist = top 8 with `Fit > 0`
- Eligibility (from PRA-01 FSc group vs `career.required_subjects`):
  - `direct` — meets requirements
  - `bridge_needed` — extra subjects or bridge course may work
  - `check_official_rules` — unclear, needs manual check
- **Never hide a career** due to eligibility; only annotate

---

## 5. Strengths, Gaps, Next Steps (Deterministic)

For each shortlisted career, dimensions with profile weight ≥ 0.15:
- **Strength**: student score ≥ 70 → use `strength_text` template
- **Gap**: student score < 50 → use `gap_text` template
- `next_steps` from career's catalog entry (free course, project, compare degrees)

---

## 6. Verify Mode Scoring

6 statements per career, scored 0/33/67/100:
- Area score = mean of answered statements in that area
- Overall = mean of all answered
- Strengths = "Mostly" or "Very me"
- Gaps = "Not me" or "A little"
- "Provisional" until all 6 answered
- Disclaimer: self-reported, cannot measure ability

---

## 7. Quality Flags (Pre-AI)

| Flag | Condition | Action |
|------|-----------|--------|
| Insufficient data | < 70% scored items answered | Ask to review, **no AI quota** |
| Straight-lining | All Likert identical, or < 3 distinct across 18 interest items | Ask to review, **no AI quota** |
| Aptitude at chance | Subscale ≤ 33% with ≥ 3 items attempted | Note "guessing likely" |
| Low effort free text | Repeated chars, only symbols, copy-paste prompt | Reject before AI |

---

## 8. Output Shape

```typescript
{
  engine_version: string,
  ranked: [{
    career_id,
    fit: number,
    label: "strong"|"moderate"|"weak",
    by_component: { interest, aptitude, workstyle, values, tryout? },
    by_dimension: {...},
    strengths: string[],
    gaps: string[],
    next_steps: string[],
    eligibility: "direct"|"bridge_needed"|"check_official_rules"
  }],
  top3: string[],
  shortlist: string[],
  flags: { insufficient_data, straight_lining, aptitude_at_chance: string[] },
  disclaimers: string[]
}
```

---

## 9. Testing Requirements

- Normalization functions
- Weights sum to 1 for every profile
- Deterministic output for identical input
- Monotonicity: raising relevant score never lowers fit
- Missing-section renormalization
- Tie-breaking determinism
- Quality flags detection
- Aptitude grading against answer key
- Verify mode scoring
- Golden set: ≥30 synthetic profiles (ideal per career, flat, contradictory, low-effort)
- Ideal profiles must rank their own career first

---

*Last updated: 2026-11-25*