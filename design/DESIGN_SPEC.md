> **Status note (2026-11-25).** This file documents the **six mockup screens** only (Home, Assessment, Results, Compare, Roadmap, Verify). Where it differs from `../spec/RAAHNUMA_MASTER_BUILD_SPEC.md`, **the master spec wins**. Not yet mocked up, but required by the master spec (section 12): the **Top 3 results layout with AI-assisted explanations** and the AI/limit states, the **Program page** (requirements, fees, scholarships, past merit, deadlines), **Deadlines**, **Aggregate calculator**, **Scholarship finder**, **Data freshness**, **Domains**, **Degree explorer and Degree page**, and the **Alternatives** panels. The mockup's Results screen shows four careers with demo numbers; the real screen must lead with the top 3.

# Raahnuma: Frontend Design Spec

Working name: **Raahnuma** (change freely). A career guidance website for students, starting in Pakistan: discover careers, check whether a career suits you, then get the exact path (degrees, entry tests, universities, deadlines).

Use this file as the handoff for building the real frontend (see [Build notes](#build-notes)). It pairs with `CAREER_PLATFORM_PLAN.md` (architecture, data model, phases).

## Contents
- [Package contents](#package-contents)
- [Navigation map](#navigation-map)
- [Design tokens](#design-tokens)
- [Shared components](#shared-components)
- [Screens](#screens): [Home](#1-home) · [Assessment](#2-assessment) · [Results](#3-results) · [Compare degrees](#4-compare-degrees) · [Roadmap](#5-roadmap) · [Verify a career](#6-verify-a-career)
- [Content and trust rules](#content-and-trust-rules)
- [Accessibility](#accessibility)
- [Build notes](#build-notes)

---

## Package contents

| Path | What it is |
|---|---|
| `DESIGN_SPEC.md` | This document |
| `design-source/canvas.json` | Layout index of the design canvas (artboard positions, order) |
| `design-source/Main.dc.html` | Home screen source |
| `design-source/Assessment.dc.html` | Assessment screen source |
| `design-source/Results.dc.html` | Results screen source |
| `design-source/Compare.dc.html` | Degree comparison screen source |
| `design-source/Roadmap.dc.html` | Roadmap screen source |
| `design-source/Verify.dc.html` | Verify-a-career screen source |

**Important:** the `.dc.html` files are design-canvas sources. They render inside the Claude design canvas (they load a `support.js` runtime from there), so opening them directly in a browser will not work. They are useful as a visual and behavior reference: copy the markup, inline styles, copy text, and the small state logic in each file's `<script>` block. To ship a real site, rebuild the screens in Next.js using this spec.

---

## Navigation map

Routes for the real site, and the links between screens (all of these links exist in the design).

| Screen | Route | Source file | Links out to |
|---|---|---|---|
| [Home](#1-home) | `/` | [Main.dc.html](design-source/Main.dc.html) | Assessment, Compare, Roadmap, Verify, `#how` (on-page) |
| [Assessment](#2-assessment) | `/assessment` | [Assessment.dc.html](design-source/Assessment.dc.html) | Home (Save and exit), Results (See my results) |
| [Results](#3-results) | `/results` | [Results.dc.html](design-source/Results.dc.html) | Assessment (Retake), Compare, Roadmap |
| [Compare degrees](#4-compare-degrees) | `/compare` | [Compare.dc.html](design-source/Compare.dc.html) | Results, Roadmap, Assessment |
| [Roadmap](#5-roadmap) | `/roadmap` | [Roadmap.dc.html](design-source/Roadmap.dc.html) | Results, Compare, Assessment |
| [Verify a career](#6-verify-a-career) | `/verify` | [Verify.dc.html](design-source/Verify.dc.html) | Assessment, Compare, Roadmap |

User flow:

```
Home ──► Assessment ──► Results ──► Roadmap
  │                        │           ▲
  ├──► Verify ─────────────┼───────────┤
  └──► Compare ◄───────────┘           │
         └─────────────────────────────┘
```

- **Explore mode:** Home → Assessment → Results → Roadmap.
- **Verify mode:** Home → Verify → (full Assessment or Roadmap).
- Every screen's header logo returns to Home.

---

## Design tokens

### Colors
| Token | Hex | Use |
|---|---|---|
| `bg` | `#F7F8F4` | Page background |
| `surface` | `#FFFFFF` | Cards, header |
| `ink` | `#10231C` | Primary text |
| `muted` | `#4A5F57` | Secondary text |
| `line` | `#DDE3DC` | Borders, dividers |
| `track` | `#E3E8E1` | Progress/bar tracks |
| `green` | `#0A6B4B` | Primary action, selected state |
| `green-dark` | `#07503A` | Dark band background, green text on tint |
| `green-tint` | `#E3F2EA` | Selected and "strength" backgrounds |
| `yellow` | `#F2B632` | Accent (logo needle, Verify highlight border) |
| `yellow-tint` | `#FDF3D6` | Notices, UNVERIFIED badge background |
| `yellow-ink` | `#5C3F00` | Text on yellow tint |
| `blue` | `#1F5FAD` | Focus ring, info |
| `blue-tint` | `#E4EEF9` | Next-steps and info boxes |
| `coral` | `#B4452B` | Weak fit, gaps |
| `coral-tint` | `#FBEDE8` | Gap backgrounds |
| `coral-ink` | `#8A2E16` | Text on coral tint |
| `amber` | `#D69A12` | Moderate fit bar |

Fit colors: strong ≥ 75% (`green`), moderate 55–74% (`amber`), weak < 55% (`coral`). Never rely on color alone: every score also shows a text label.

### Typography
- Family: **Plus Jakarta Sans** (400, 500, 600, 700, 800). Fallback `system-ui, sans-serif`.
- Urdu: **Noto Naskh Arabic** (500, 700), `dir="rtl"`, larger line height (about 1.4 for headings, 1.9 for body).
- Scale: H1 `clamp(28px, 4vw, 40px)` (home hero up to 56px) weight 800, tight tracking; H2 20–38px weight 800; body 15–17px; small labels 12–14px weight 700, uppercase with 0.06em tracking for eyebrows.
- Code (try-out question): `ui-monospace`, 15px, line height 1.7, on `ink` background.

### Shape, space, motion
- Radii: pill `999px` (chips, badges), `12–14px` (buttons, option rows), `16–22px` (cards).
- Card shadow: `0 10px 28px rgba(16,35,28,0.06)`; featured cards `0 12px 32px rgba(16,35,28,0.08)`.
- Layout: content max width **1160px** (assessment 820px), 24px side gutters, 20–24px gaps, sections spaced 56–72px.
- Touch targets at least **44px** tall.
- Hover: slight brightness decrease. No decorative animation.

---

## Shared components

| Component | Description |
|---|---|
| **Header** | White bar, bottom border. Logo (green rounded square with compass) + wordmark on the left. Nav links and one green pill CTA on the right. Wraps on phones. |
| **Chip (toggle)** | Pill button, 2px border. Off: white with `line` border. On: `green` fill, white text. Uses `aria-pressed`. |
| **Segmented language toggle** | EN / اردو pill group on Home. |
| **Primary button** | `green` fill, white text, 12–14px radius, bold. |
| **Secondary button** | White, 2px `line` border. |
| **Verify button** | `yellow-tint` fill with `yellow` border. |
| **Card** | White, `line` border, 18–22px radius, soft shadow. |
| **Option row** | Full-width answer button with a radio dot; selected state `green-tint` with `green` border. |
| **Progress bar** | 10–12px track, `green` fill; always paired with a text count. |
| **Fit badge** | Pill with Strong / Moderate / Weak text and matching tint. |
| **Dimension bar row** | Label, bar, percentage. |
| **Info boxes** | Green tint = strengths. Coral tint = gaps. Blue tint = next steps or info. |
| **Trust record** | Fact rows plus an `UNVERIFIED` or `VERIFIED` badge, source line and "last verified" date. |
| **Checklist row** | Toggle button with checkbox square; done state struck through. |
| **Disclaimer strip** | Bordered card with small muted text at the bottom of results-style screens. |

---

## Screens

### 1. Home
**Route** `/` · **Source** [Main.dc.html](design-source/Main.dc.html)

**Purpose:** explain the product and get students into the assessment.

**Sections (top to bottom)**
1. Header with language toggle (EN / اردو) and "Take the free test".
2. Hero: eyebrow badge, headline, subtext, two CTAs (Start the free assessment, See how degrees compare), reassurance line. Right: **"Try it"** card.
3. How it works (`#how`): Discover, Match, Plan cards.
4. "Where are you right now?": Explore card and Verify card.
5. Degree confusion: six degree cards and a Compare button.
6. Trust band (dark green): bullet list plus a sample fact record marked SAMPLE · UNVERIFIED.
7. Footer with disclaimer.

**Interactions**
- Language toggle switches the hero headline, subtext and CTAs between English and Urdu (RTL).
- "Try it" chips (Computer Science, Engineering, Robotics & IoT, Data & AI) update the panel showing careers, degrees, and entry tests.

**Links:** "Start the free assessment" and "Find careers for me" → Assessment; "Check my choice" → Verify; "Compare degrees side by side" → Compare; nav "Plan your path" → Roadmap.

**Note:** the Urdu text is a draft. Have a native speaker review it.

---

### 2. Assessment
**Route** `/assessment` · **Source** [Assessment.dc.html](design-source/Assessment.dc.html)

**Purpose:** collect answers across five areas.

**Structure**
- Mode selector: **Explore** (find careers) or **Verify** (test a career; shows career chips: Software engineer, Data scientist, Cybersecurity analyst, Embedded / IoT engineer).
- Stepper: 1. Interests · 2. Aptitude · 3. Work style · 4. Values · 5. Try-out.
- Progress bar and "Question N of 10".
- Question card with option rows; Back and Next (Next disabled until an answer is chosen; last button reads "Finish").
- Completion card: "See my results" and "Review my answers".

**Question set (10):** 3 interest, 2 aptitude (pattern puzzle, percentage), 2 work style, 2 values/practical, 1 try-out (read a small program and say what it prints, shown in a code block).

**State:** current index, answers, finished flag, mode, selected career. Progress saves on the device.

**Links:** "Save and exit" → Home; "See my results" → Results.

---

### 3. Results
**Route** `/results` · **Source** [Results.dc.html](design-source/Results.dc.html)

**Purpose:** show careers that fit, with reasons.

**Layout:** left, a list of four career cards (title, fit badge, score bar, percent). Right, a detail panel for the selected career.

**Detail panel:** title and fit badge; one-line summary; scores by area (Interest, Aptitude, Work style, Values, Try-out); **Your strengths**; **Gaps to work on**; **Your next steps**; buttons "Plan my path to this career" and "Compare the degrees".

**Rules:** every result shows reasons, strengths, gaps, next steps and the disclaimer. A weak fit is explained plainly with alternatives, never framed as a verdict. In the design the scores are demo numbers (SAMPLE RESULT badge).

**Links:** "Plan my path…" → Roadmap; "Compare the degrees" → Compare; "Retake assessment" → Assessment.

---

### 4. Compare degrees
**Route** `/compare` · **Source** [Compare.dc.html](design-source/Compare.dc.html)

**Purpose:** show how similar degrees differ.

**Degrees:** Computer Science, Software Engineering, Data Science / AI, Cybersecurity, Computer Engineering, Robotics / IoT.

**Interaction:** choose 2 or 3 degrees (a fourth selection replaces the oldest; at least 2 stay selected). The table updates.

**Rows:** What you study · Good fit if you like · Maths level (dots plus text) · Hardware or software · Typical first jobs · Usually offered as.

**Table behavior:** horizontally scrollable below about 760px. Each degree column has a colored top border.

**Links:** "See universities and entry tests" → Roadmap; "Which one fits me?" → Assessment.

**Note:** ratings are a simple guide. Mark them SAMPLE · UNVERIFIED until reviewed.

---

### 5. Roadmap
**Route** `/roadmap` · **Source** [Roadmap.dc.html](design-source/Roadmap.dc.html)

**Purpose:** turn a chosen career into concrete steps.

**Sections**
1. **About you:** FSc group chips (Pre-engineering, ICS, Pre-medical) and an eligibility note that changes with the group.
2. **Degrees that lead there:** ranked list with Compare link.
3. **Entry tests:** tabs (NUST NET, FAST test, ECAT, GIKI test). Each shows conducted by, used for, format and weightage, registration opens, test date, official site and past papers, with an UNVERIFIED badge and "last verified" line.
4. **University shortlist:** cards (NUST, FAST-NU, UET Lahore, GIKI) with test, programs, fees, deadline, and an Add to shortlist toggle; shortlist counter.
5. **Checklist:** eight steps with progress count.
6. **Timeline:** vertical stages built backward from deadlines.
7. **Documents usually asked for:** blue info box.

**Rule:** all dates, fees, programs and links are placeholders (`[date]`, `[add after verification]`, `[official link]`) until a source is confirmed. Real values must come from the data pipeline with a source URL and verified date.

**Links:** nav → Results, Compare, Assessment; "Compare these degrees" → Compare.

---

### 6. Verify a career
**Route** `/verify` · **Source** [Verify.dc.html](design-source/Verify.dc.html)

**Purpose:** check how well the student suits one specific career, quickly.

**Flow**
1. Choose a career (Software engineer, Data scientist, Cybersecurity analyst, Embedded / IoT engineer). A one-line description follows.
2. Rate six statements for that career on a 4-point scale: **Not me · A little · Mostly · Very me**.
3. A sticky **fit card** updates live.

**Fit card:** overall percentage with Strong / Moderate / Weak badge (marked "Provisional" until all six are answered); progress ("n of 6 answered"); bars by area (Interest, Skills, Work style, Mindset); **What fits**; **What doesn't yet**; a one-sentence verdict; buttons "Take the full assessment" and "See the path to this career"; chips to "Test another career".

**Scoring (rule-based, explainable)**
- Each answer maps to 0, 33, 67, 100.
- Area score = average of answered statements in that area. Overall = average of all answered statements.
- Labels: ≥ 75 Strong, 55–74 Moderate, < 55 Weak.
- Strengths = statements rated Mostly or Very me. Gaps = statements rated Not me or A little. Each statement carries its own "what fits" and "what doesn't yet" wording.
- Answers are kept per career, so switching careers does not lose them.

**Careers and statements (6 each):** defined in the `<script>` block of [Verify.dc.html](design-source/Verify.dc.html).

**Honesty:** this quick check is self-reported, so it cannot measure ability. The page says so, and points to the full assessment (puzzles and a real try-out) for a stronger signal.

---

## Content and trust rules

1. **No invented facts.** Dates, fees, merit cutoffs, eligibility, salaries and test formats must carry a source. Without one, show a bracket placeholder and an `UNVERIFIED` badge.
2. **Every fact-bearing block** shows source, last verified date and status (`VERIFIED`, `UNVERIFIED`, `STALE`, `NEEDS_REVIEW`).
3. **Guidance, not verdicts.** Results explain why, show gaps and next steps, and allow retaking. Avoid "you are / are not suited" language.
4. **Sponsorship never affects scores.** Label any sponsored listing clearly.
5. **Report an error** control on fact pages, feeding the review queue.
6. **Language:** English plus Urdu with RTL. Keep sentences short and plain.

---

## Accessibility

- Real `<button>` and `<a>` elements, never clickable divs. Toggles use `aria-pressed`.
- Visible focus ring: 3px `blue`, 2px offset.
- Text contrast meets 4.5:1; large text 3:1. Status is always shown with text as well as color.
- Icon-only buttons have `aria-label`; decorative SVGs are `aria-hidden`.
- Layouts work at phone width: sections stack, header wraps, the comparison table scrolls horizontally.
- Progress bars expose `role="progressbar"` with current value.

---

## Build notes

Recommended: rebuild in **Next.js (App Router) + TypeScript + Tailwind**, following the monorepo in `CAREER_PLATFORM_PLAN.md`.

- Put the tokens above in `tailwind.config` (colors, radii, fonts) so screens share one source.
- Build the shared components first (Header, Chip, Card, OptionRow, FitBadge, BarRow, TrustRecord), then the six screens.
- Move all copy into translation files (English and Urdu) from the start.
- Keep scoring in `packages/engine` (pure TypeScript, no UI). The Verify page's scoring above is a small, testable function; the full assessment uses the same engine with more dimensions.
- Load careers, degrees, universities and tests from `packages/content` (validated against the schemas), not hard-coded in components. The sample data in the design files is for layout only.
- Add the PWA manifest so the site is installable, which prepares for the later mobile app.
- Test: unit tests for scoring, Playwright flows for Home → Assessment → Results → Roadmap and Home → Verify, and an accessibility check on each screen.
