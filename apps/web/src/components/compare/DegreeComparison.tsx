'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { DegreeCatalogEntry } from '@/lib/degree-catalog';
import { DEGREE_FIELDS, type DegreeFieldId } from '@/lib/degree-fields';
import { Header } from '@/components/layout/Header';

const FIELD_COLORS: Record<DegreeFieldId, string> = {
  computing: '#0A6B4B',
  engineering: '#1F5FAD',
  medical_health: '#B4452B',
  natural_sciences: '#176B87',
  arts_humanities: '#8E44AD',
  social_sciences: '#6D597A',
  business: '#B7791F',
  agriculture: '#4D7C0F',
  law: '#334155',
  education: '#0F766E',
  media_communications: '#BE185D',
  architecture_design: '#9A3412',
  other: '#64748B',
};

const QUICK_PICKS = [
  { label: 'CS vs Software Eng', first: 'Computer Science', second: 'Software Engineering' },
  { label: 'Data Science vs AI', first: 'Data Science', second: 'Artificial Intelligence' },
  { label: 'BBA vs Accounting', first: 'Business Administration', second: 'Accounting and Finance' },
  { label: 'Electrical vs Mechanical', first: 'Electrical Engineering', second: 'Mechanical Engineering' },
  { label: 'Fine Arts vs Nursing', first: 'Fine Arts', second: 'Nursing' },
  { label: 'Business vs Law', first: 'Business Administration', second: 'Curriculum of LLB' },
];

function getDefaultSelection(degrees: DegreeCatalogEntry[]): string[] {
  const preferred = ['Computer Science', 'Software Engineering', ''];
  return preferred.map((name, index) => degrees.find(degree => degree.name === name)?.id ?? degrees[index]?.id ?? '');
}

function degreeLevels(degree: DegreeCatalogEntry): string {
  return degree.degree_levels.length > 0
    ? degree.degree_levels.join(', ')
    : 'Not explicitly stated by HEC';
}

interface ComparisonRow {
  id: string;
  label: string;
  category: 'academics' | 'governance';
  render: (degree: DegreeCatalogEntry) => React.ReactNode;
}

const COMPARISON_ROWS: ComparisonRow[] = [
  // Academic Structure & Benchmarks
  {
    id: 'field',
    label: 'Discipline Field',
    category: 'academics',
    render: degree => <span className="font-semibold text-ink">{degree.field_name}</span>,
  },
  {
    id: 'duration',
    label: 'Program duration',
    category: 'academics',
    render: degree => degree.duration_years !== null ? (
      <span className="font-bold text-green">{degree.duration_years} Years</span>
    ) : (
      <span className="text-muted">Per university prospectus</span>
    ),
  },
  {
    id: 'semesters',
    label: 'Total semesters',
    category: 'academics',
    render: degree => degree.semester_count !== null ? (
      <span className="font-bold text-ink">{degree.semester_count} Semesters</span>
    ) : (
      <span className="text-muted">Per university prospectus</span>
    ),
  },
  {
    id: 'credit_hours',
    label: 'Total credit hours',
    category: 'academics',
    render: degree => degree.total_credit_hours !== null ? (
      <span className="font-bold text-green">{degree.total_credit_hours} Cr. Hrs.</span>
    ) : (
      <span className="text-muted">Per university prospectus</span>
    ),
  },
  {
    id: 'credits_per_semester',
    label: 'Credits per semester',
    category: 'academics',
    render: degree => degree.credits_per_semester !== null ? (
      <span className="text-ink">~{degree.credits_per_semester} Cr. Hrs. / Sem</span>
    ) : (
      <span className="text-muted">—</span>
    ),
  },
  {
    id: 'course_count',
    label: 'Total courses',
    category: 'academics',
    render: degree => degree.course_count !== null ? (
      <span className="text-ink">~{degree.course_count} Courses</span>
    ) : (
      <span className="text-muted">—</span>
    ),
  },
  {
    id: 'academic_system',
    label: 'Academic system',
    category: 'academics',
    render: degree => (
      <span className="text-ink capitalize">
        {degree.academic_system ? `${degree.academic_system} system` : 'Semester system'}
      </span>
    ),
  },

  // HEC Governance & Official Verification
  {
    id: 'degree_levels',
    label: 'HEC degree levels',
    category: 'governance',
    render: degree => <span className="text-muted font-medium">{degreeLevels(degree)}</span>,
  },
  {
    id: 'revision_year',
    label: 'HEC revision status',
    category: 'governance',
    render: degree => (
      <span className="text-ink">
        {degree.revision_year ? `Revised in ${degree.revision_year}` : 'National Qualification Framework'}
        {degree.draft ? ' (Draft)' : ''}
      </span>
    ),
  },
  {
    id: 'offering_count',
    label: 'Verified university offerings',
    category: 'governance',
    render: degree => degree.offering_count > 0 ? (
      <span className="font-semibold text-green">{degree.offering_count} offerings in catalog</span>
    ) : (
      <span className="text-muted">Offered nationally; check admissions</span>
    ),
  },
  {
    id: 'source',
    label: 'Official source',
    category: 'governance',
    render: degree => degree.curriculum_url || degree.trust.source_url ? (
      <a
        href={degree.curriculum_url ?? degree.trust.source_url!}
        target="_blank"
        rel="noreferrer"
        className="text-green font-bold hover:underline"
      >
        Official HEC curriculum doc ↗
      </a>
    ) : (
      <span className="text-muted">HEC National Qualifications Framework</span>
    ),
  },
  {
    id: 'degree_breakdown',
    label: 'Curriculum roadmap',
    category: 'governance',
    render: degree => (
      <Link
        href={`/degrees/${encodeURIComponent(degree.id)}`}
        className="text-green font-bold hover:underline inline-block"
      >
        View curriculum details &amp; offerings →
      </Link>
    ),
  },
];

export function DegreeComparison({ degrees }: { degrees: DegreeCatalogEntry[] }) {
  const [selected, setSelected] = useState<string[]>(() => getDefaultSelection(degrees));
  const [aspectFilter, setAspectFilter] = useState<'all' | 'academics' | 'governance'>('all');
  const selectedDegrees = selected
    .map(id => degrees.find(degree => degree.id === id))
    .filter((degree): degree is DegreeCatalogEntry => Boolean(degree));
  const optionGroups = DEGREE_FIELDS
    .map(field => ({ ...field, degrees: degrees.filter(degree => degree.field_id === field.id) }))
    .filter(group => group.degrees.length > 0);

  const ASPECT_TABS = [
    { id: 'all', label: 'All Details', count: COMPARISON_ROWS.length },
    { id: 'academics', label: 'Academic Structure & Credits', count: COMPARISON_ROWS.filter(r => r.category === 'academics').length },
    { id: 'governance', label: 'HEC Governance & Verified Offerings', count: COMPARISON_ROWS.filter(r => r.category === 'governance').length },
  ] as const;

  const visibleRows = aspectFilter === 'all'
    ? COMPARISON_ROWS
    : COMPARISON_ROWS.filter(row => row.category === aspectFilter);

  function updateSlot(index: number, value: string) {
    setSelected(previous => previous.map((id, slot) => slot === index ? value : id));
  }

  function applyQuickPick(firstName: string, secondName: string) {
    const first = degrees.find(degree => degree.name === firstName)?.id ?? '';
    const second = degrees.find(degree => degree.name === secondName)?.id ?? '';
    if (first && second && first !== second) setSelected([first, second, '']);
  }

  function swapFirstTwo() {
    setSelected(previous => [previous[1], previous[0], previous[2]]);
  }

  return (
    <div className="min-h-screen bg-bg">
      <Header />
      <main className="container-main py-section">
        <div className="max-w-6xl mx-auto">
          <header className="text-center mb-8">
            <div className="flex flex-wrap justify-center items-center gap-2 mb-4">
              <span className="trust-badge trust-badge-verified">Official HEC curriculum data</span>
              <span className="trust-badge trust-badge-unverified">Sample guidance clearly marked</span>
            </div>
            <h1 className="text-h1 mb-4">Compare any degrees side by side</h1>
            <p className="text-muted max-w-3xl mx-auto">
              Choose any two or three disciplines from all {degrees.length} HEC curriculum entries. Compare official
              field, degree-level, revision, and source facts without inventing missing information.
            </p>
          </header>

          <section className="card p-6 mb-8 animate-fade-in" aria-labelledby="choose-degrees-heading">
            <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
              <div>
                <h2 id="choose-degrees-heading" className="text-h2">Choose degrees to compare</h2>
                <p className="text-sm text-muted mt-1">The third slot is optional. A degree cannot occupy two slots.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={swapFirstTwo} className="btn-secondary text-sm">Swap first two</button>
                <button type="button" onClick={() => setSelected(getDefaultSelection(degrees))} className="btn-secondary text-sm">Reset</button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[0, 1, 2].map(index => (
                <div key={index}>
                  <label htmlFor={`degree-${index + 1}`} className="label">
                    Degree {index + 1}{index === 2 ? ' (optional)' : ''}
                  </label>
                  <select
                    id={`degree-${index + 1}`}
                    value={selected[index] ?? ''}
                    onChange={event => updateSlot(index, event.target.value)}
                    className="input-field mt-1"
                  >
                    {index === 2 && <option value="">No third degree</option>}
                    {optionGroups.map(group => (
                      <optgroup key={group.id} label={group.name}>
                        {group.degrees.map(degree => (
                          <option
                            key={degree.id}
                            value={degree.id}
                            disabled={selected.includes(degree.id) && selected[index] !== degree.id}
                          >
                            {degree.name}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 mt-5">
              <span className="text-sm text-muted mr-1">Quick comparisons:</span>
              {QUICK_PICKS.map(pick => (
                <button
                  key={pick.label}
                  type="button"
                  onClick={() => applyQuickPick(pick.first, pick.second)}
                  className="chip chip-off text-sm"
                >
                  {pick.label}
                </button>
              ))}
            </div>

            <p className="text-sm text-muted mt-4" aria-live="polite">
              Selected: {selectedDegrees.map(degree => degree.name).join(', ') || 'Choose at least two degrees'}
            </p>
          </section>

          {selectedDegrees.length >= 2 ? (
            <section className="mb-section" aria-labelledby="comparison-heading">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-5">
                <div>
                  <h2 id="comparison-heading" className="text-h2">Official curriculum comparison</h2>
                  <p className="text-muted mt-1">HEC facts are official. Career and subject guidance is sample content until reviewed.</p>
                </div>
                {/* Aspect filter tabs */}
                <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Filter comparison aspects">
                  {ASPECT_TABS.map(tab => {
                    const active = aspectFilter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setAspectFilter(tab.id)}
                        className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-all ${
                          active
                            ? 'bg-green text-white shadow-sm ring-2 ring-green/20'
                            : 'bg-surface text-muted hover:text-ink hover:bg-surface-elevated border border-line'
                        }`}
                      >
                        {tab.label} <span className="opacity-75">({tab.count})</span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="overflow-x-auto animate-slide-up card p-0 border border-line">
                <table className="w-full min-w-[820px]">
                  <caption className="sr-only">Compare selected HEC degree disciplines</caption>
                  <thead>
                    <tr className="border-b-2 border-line">
                      <th className="text-left p-4 font-bold text-ink bg-surface sticky left-0 z-10 w-48">Aspect</th>
                      {selectedDegrees.map(degree => {
                        const color = FIELD_COLORS[degree.field_id];
                        return (
                          <th key={degree.id} className="text-left p-4 font-bold relative" style={{ borderTopColor: color }}>
                            <div className="flex items-start gap-2">
                              <div className="w-3 h-3 rounded-full mt-1 shrink-0" style={{ backgroundColor: color }} />
                              <div>
                                <span className="text-sm block">{degree.name}</span>
                                <span className="text-xs font-normal text-muted block mt-1">{degree.field_name}</span>
                              </div>
                            </div>
                            <div className="absolute top-0 left-0 right-0 h-1" style={{ backgroundColor: color }} />
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRows.map((row, rowIndex) => (
                      <tr key={row.id} className={`border-b border-line ${rowIndex % 2 === 1 ? 'bg-surface/40' : ''}`}>
                        <td className="p-4 font-medium text-ink bg-surface sticky left-0 z-10 w-48">{row.label}</td>
                        {selectedDegrees.map(degree => (
                          <td key={degree.id} className="p-4 text-sm">
                            {row.render(degree)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : (
            <div className="card p-8 text-center text-muted">Choose at least two different degrees to build a comparison.</div>
          )}

          <div className="flex flex-col sm:flex-row gap-4 justify-center mt-10 animate-fade-in">
            <Link href="/degrees" className="btn-primary px-8 py-4 text-center">Browse all HEC degree disciplines across every field</Link>
            <Link href="/roadmap" className="btn-secondary px-8 py-4 text-center">Build my roadmap</Link>
            <Link href="/assessment" className="btn-secondary px-8 py-4 text-center">Which field fits me?</Link>
          </div>

          <div className="disclaimer-strip mt-10 text-center">
            <p className="text-xs">
              HEC curricula provide a discipline taxonomy, not proof that every university offers every program.
              Sample subject and career guidance is unverified. Confirm current offerings, eligibility, duration,
              credits, accreditation, and admissions dates with official university sources.
            </p>
          </div>
        </div>
      </main>

      <footer className="py-section bg-surface border-t border-line">
        <div className="container-main text-center text-sm text-muted">
          <p>Raahnuma provides guidance, not verdicts. Confirm all details on official university websites.</p>
        </div>
      </footer>
    </div>
  );
}
