'use client';

import { useEffect, useState, useMemo } from 'react';
import Link from 'next/link';
import type { University, CurriculumDiscipline, Degree } from '@raahnuma/schema';
import { seedCareers, seedEntryTests, seedDegrees } from '@raahnuma/content';
import { Header } from '@/components/layout/Header';

const fscGroups = [
  { id: 'pre_engineering', name: 'Pre-Engineering', subjects: 'Physics, Chemistry, Mathematics' },
  { id: 'ics', name: 'ICS', subjects: 'Computer Science, Physics, Mathematics' },
  { id: 'pre_medical', name: 'Pre-Medical', subjects: 'Physics, Chemistry, Biology' },
  { id: 'commerce', name: 'Commerce / ICom', subjects: 'Accounting, Economics, Business Math' },
  { id: 'arts', name: 'Arts / Humanities', subjects: 'Elective subjects' },
];

const checklist = [
  { id: 'choose_career', text: 'Choose target career(s)' },
  { id: 'choose_degree', text: 'Select degree(s) to pursue' },
  { id: 'check_eligibility', text: 'Verify FSc group eligibility' },
  { id: 'register_tests', text: 'Register for entry tests' },
  { id: 'prepare_tests', text: 'Prepare for entry tests' },
  { id: 'apply_universities', text: 'Submit university applications' },
  { id: 'submit_fees', text: 'Pay admission fees on time' },
  { id: 'arrange_docs', text: 'Arrange required documents' },
];

const timeline = [
  { phase: 'Now', title: 'Prepare & Register', items: ['Study for entry tests', 'Check official registration windows', 'Gather documents'] },
  { phase: 'Test season', title: 'Test & Apply', items: ['Take entry tests (NET/ECAT/MDCAT)', 'Submit university applications', 'Track official deadlines'] },
  { phase: 'After results', title: 'Results & Decide', items: ['Check official merit lists', 'Compare university offers', 'Pay fees only through official channels'] },
  { phase: 'Before classes', title: 'Get Ready', items: ['Complete orientation', 'Register for courses', 'Review the degree curriculum plan'] },
];

const documents = [
  'Matric certificate & marksheet (attested copies)',
  'FSc/Inter certificate & marksheet (attested copies)',
  'CNIC / B-form (attested copies)',
  'Domicile certificate',
  'Passport-size photographs (blue background)',
  'Entry test result card (NET / ECAT / MDCAT / LAT)',
  'Equivalence certificate (for O/A Levels from IBCC)',
  'Character certificate from college',
];

interface RoadmapClientProps {
  universities: University[];
  disciplines?: CurriculumDiscipline[];
  degrees?: Degree[];
}

type StepId = 'all' | 'step1' | 'step2' | 'step3' | 'step4' | 'step5';

export function RoadmapClient({ universities, disciplines: _disciplines = [], degrees = seedDegrees }: RoadmapClientProps) {
  const [selectedGroup, setSelectedGroup] = useState('pre_engineering');
  const [shortlist, setShortlist] = useState<string[]>([]);
  const [careerId, setCareerId] = useState('');
  const [completed, setCompleted] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [uniSearch, setUniSearch] = useState('');
  const [provinceFilter, setProvinceFilter] = useState('all');
  const [activeStep, setActiveStep] = useState<StepId>('all');

  const storageKey = `roadmap_${selectedGroup}_${careerId || 'general'}`;

  useEffect(() => {
    const requestedCareer = new URLSearchParams(window.location.search).get('career') || '';
    const validCareer = seedCareers.some(career => career.id === requestedCareer) ? requestedCareer : '';
    setCareerId(validCareer);
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready || loadedKey === storageKey) return;
    try {
      const saved = localStorage.getItem(storageKey);
      const data = saved ? JSON.parse(saved) as { shortlist?: unknown; completed?: unknown } : null;
      setShortlist(Array.isArray(data?.shortlist) ? data.shortlist.filter((id: unknown) => typeof id === 'string') : []);
      setCompleted(Array.isArray(data?.completed) ? data.completed.filter((id: unknown) => checklist.some(item => item.id === id)) : []);
    } catch { /* Ignore invalid local state. */ }
    setLoadedKey(storageKey);
  }, [storageKey, ready, loadedKey]);

  useEffect(() => {
    if (!ready || loadedKey !== storageKey) return;
    localStorage.setItem(storageKey, JSON.stringify({ shortlist, completed }));
  }, [storageKey, shortlist, completed, ready, loadedKey]);

  const career = seedCareers.find(item => item.id === careerId);
  const relatedDegrees = career
    ? degrees.filter(degree => career.related_degrees.includes(degree.id))
    : degrees;
  const completedCount = completed.length;

  const provinces = useMemo(() => {
    const set = new Set(universities.map(u => u.province).filter(Boolean));
    return ['all', ...Array.from(set).sort()];
  }, [universities]);

  const filteredUniversities = useMemo(() => {
    const query = uniSearch.toLowerCase().trim();
    return universities.filter(uni => {
      if (provinceFilter !== 'all' && uni.province !== provinceFilter) return false;
      if (!query) return true;
      return (
        uni.name.toLowerCase().includes(query) ||
        uni.city.toLowerCase().includes(query) ||
        uni.province.toLowerCase().includes(query)
      );
    });
  }, [universities, uniSearch, provinceFilter]);

  const displayedUniversities = useMemo(() => {
    if (uniSearch.trim() || provinceFilter !== 'all') {
      return filteredUniversities.slice(0, 30);
    }
    const shortlistedSet = new Set(shortlist);
    const inShortlist = universities.filter(u => shortlistedSet.has(u.id));
    const others = universities.filter(u => !shortlistedSet.has(u.id));
    return [...inShortlist, ...others].slice(0, 16);
  }, [universities, filteredUniversities, shortlist, uniSearch, provinceFilter]);

  const eligibilityNote = selectedGroup === 'pre_engineering' || selectedGroup === 'ics'
    ? 'Mathematics is normally required. Confirm current subject criteria on official university portals.'
    : selectedGroup === 'pre_medical'
    ? '⚠ Check official rules: Mathematics may be required for CS & Engineering. Some universities allow bridge math courses.'
    : '⚠ Check official rules: Computing & Engineering typically require Mathematics. Business and Law accept all Intermediate groups.';

  const isStepVisible = (step: StepId) => activeStep === 'all' || activeStep === step;

  return (
    <div className="min-h-screen bg-bg">
      <Header />
      <main className="container-main py-section">
        <div className="max-w-5xl mx-auto">
          <header className="text-center mb-6">
            <div className="flex flex-wrap justify-center items-center gap-2 mb-3">
              <span className="trust-badge trust-badge-verified">285 HEC Recognized Universities</span>
              <span className="trust-badge trust-badge-verified">Official Admissions Portals</span>
            </div>
            <h1 className="text-h1 mb-2">Your Personal Admissions Roadmap</h1>
            <p className="text-muted text-balance max-w-2xl mx-auto">
              Plan your pathway for <strong>{career?.title || 'university admissions in Pakistan'}</strong>.
              Follow step-by-step guidance without cognitive overload.
            </p>
          </header>

          {/* Interactive Step Switcher Tabs */}
          <nav aria-label="Roadmap steps" className="flex flex-wrap items-center justify-center gap-1.5 mb-8 bg-surface p-1.5 rounded-card border border-line shadow-sm">
            {[
              { id: 'all', label: 'All Overview' },
              { id: 'step1', label: '1. FSc Stream' },
              { id: 'step2', label: `2. Degrees (${relatedDegrees.length})` },
              { id: 'step3', label: `3. Universities (${shortlist.length})` },
              { id: 'step4', label: `4. Checklist (${completedCount}/${checklist.length})` },
              { id: 'step5', label: '5. Timeline & Docs' },
            ].map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveStep(tab.id as StepId)}
                className={`px-3 py-1.5 rounded-control text-xs font-bold transition-all ${
                  activeStep === tab.id
                    ? 'bg-green text-white shadow-sm'
                    : 'text-muted hover:text-ink hover:bg-bg'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </nav>

          {/* Step 1: About You / FSc Stream */}
          {isStepVisible('step1') && (
            <section className="card p-6 mb-8 border border-line animate-fade-in">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl font-bold flex items-center gap-2 text-ink">
                  <span className="w-7 h-7 rounded-full bg-green-tint text-green flex items-center justify-center text-sm font-bold">1</span>
                  Select Your FSc / Intermediate Background
                </h2>
                {activeStep !== 'all' && (
                  <button type="button" onClick={() => setActiveStep('step2')} className="text-xs text-green font-bold hover:underline">
                    Next: Target Degrees →
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-2.5 mb-4" role="group" aria-label="FSc group">
                {fscGroups.map((g) => (
                  <button
                    key={g.id}
                    onClick={() => setSelectedGroup(g.id)}
                    className={`chip ${selectedGroup === g.id ? 'chip-on' : 'chip-off'} text-sm`}
                    aria-pressed={selectedGroup === g.id}
                    title={g.subjects}
                  >
                    {g.name}
                  </button>
                ))}
              </div>
              <div className={`p-4 rounded-lg text-sm ${selectedGroup === 'pre_engineering' || selectedGroup === 'ics' ? 'bg-green-tint/40 text-ink border border-green/30' : 'bg-yellow-tint/40 text-ink border border-yellow/30'}`}>
                <div className="font-semibold">{eligibilityNote}</div>
              </div>
            </section>
          )}

          {/* Step 2: Degrees That Lead There */}
          {isStepVisible('step2') && (
            <section className="card p-6 mb-8 border border-line animate-slide-up">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <h2 className="text-xl font-bold flex items-center gap-2 text-ink">
                  <span className="w-7 h-7 rounded-full bg-green-tint text-green flex items-center justify-center text-sm font-bold">2</span>
                  Target Degrees &amp; Disciplines ({relatedDegrees.length})
                </h2>
                <div className="flex items-center gap-2">
                  <Link href="/compare" className="btn-secondary text-xs">
                    Compare Side-by-Side ⚖
                  </Link>
                  <Link href="/degrees" className="btn-secondary text-xs">
                    Browse 127 Disciplines ↗
                  </Link>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-4">
                {relatedDegrees.map((degree) => (
                  <div key={degree.id} className="p-4 bg-surface border border-line rounded-control flex flex-col justify-between hover:border-green transition-colors">
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <h3 className="font-bold text-ink">{degree.name}</h3>
                        <span className="text-xs font-bold text-green">
                          {degree.duration_years ? `${degree.duration_years} Years` : 'Duration per prospectus'}
                        </span>
                      </div>
                      <div className="text-xs text-muted mb-2">
                        Council: {degree.accreditation_council?.toUpperCase() ?? 'HEC Recognized'}
                      </div>
                      <div className="text-xs text-muted line-clamp-2">
                        {degree.typical_entry?.subject_notes ?? 'Verified HEC curriculum framework.'}
                      </div>
                    </div>
                    <div className="mt-3 pt-2 border-t border-line flex items-center justify-between">
                      <Link href={`/degrees/${encodeURIComponent(degree.id)}`} className="text-xs text-green font-bold hover:underline">
                        Curriculum roadmap &amp; courses →
                      </Link>
                      <span className="text-xs text-muted">
                        {degree.credit_hours_range ? `${degree.credit_hours_range.min}–${degree.credit_hours_range.max} Cr. Hrs.` : 'Per prospectus'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Major Entry Tests Preview */}
              <div className="pt-4 border-t border-line">
                <h3 className="text-sm font-bold text-ink mb-3">Relevant Entry Tests in Pakistan:</h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {seedEntryTests.map(test => (
                    <div key={test.id} className="p-3 bg-surface rounded border border-line text-xs">
                      <div className="font-bold text-ink">{test.name}</div>
                      <div className="text-muted mt-0.5">By {test.conducted_by}</div>
                      {test.registration_url && (
                        <a href={test.registration_url} target="_blank" rel="noopener noreferrer" className="text-green font-bold underline mt-1.5 inline-block">
                          Portal ↗
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {activeStep === 'step2' && (
                <div className="mt-5 pt-3 border-t border-line text-right">
                  <button type="button" onClick={() => setActiveStep('step3')} className="btn-primary text-xs">
                    Next: Shortlist Universities →
                  </button>
                </div>
              )}
            </section>
          )}

          {/* Step 3: University Shortlist across all 285 Universities */}
          {isStepVisible('step3') && (
            <section className="card p-6 mb-8 border border-line animate-slide-up">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div>
                  <h2 className="text-xl font-bold flex items-center gap-2 text-ink">
                    <span className="w-7 h-7 rounded-full bg-green-tint text-green flex items-center justify-center text-sm font-bold">3</span>
                    Shortlist Universities ({shortlist.length} selected of {universities.length} HEC recognized)
                  </h2>
                  <p className="text-xs text-muted mt-1">
                    Select target universities. Bookmark and track admission links for each.
                  </p>
                </div>
                <Link href="/admissions" className="btn-secondary text-xs">
                  Active Admissions &amp; Deadlines →
                </Link>
              </div>

              {/* Live Search & Filter Bar */}
              <div className="flex flex-col sm:flex-row gap-2.5 mb-4">
                <div className="relative flex-1">
                  <input
                    type="text"
                    placeholder="Filter by university or city (e.g. NUST, FAST, UET, Karachi, Lahore)..."
                    value={uniSearch}
                    onChange={e => setUniSearch(e.target.value)}
                    className="input-field text-sm w-full pl-3 pr-8"
                    aria-label="Filter universities"
                  />
                  {uniSearch && (
                    <button
                      type="button"
                      onClick={() => setUniSearch('')}
                      className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-muted hover:text-ink text-xs font-bold"
                    >
                      ✕
                    </button>
                  )}
                </div>
                <select
                  value={provinceFilter}
                  onChange={e => setProvinceFilter(e.target.value)}
                  className="input-field sm:w-44 text-sm capitalize"
                  aria-label="Filter by province"
                >
                  {provinces.map(p => (
                    <option key={p} value={p}>{p === 'all' ? 'All Provinces' : p}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[460px] overflow-y-auto pr-1">
                {displayedUniversities.map((uni) => (
                  <div
                    key={uni.id}
                    className={`p-3.5 bg-surface border-2 rounded-card transition-colors ${
                      shortlist.includes(uni.id) ? 'border-green bg-green-tint/10' : 'border-line'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 mb-1.5">
                      <h4 className="font-bold text-sm text-ink">{uni.name}</h4>
                      <label className="cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          aria-label={`Shortlist ${uni.name}`}
                          checked={shortlist.includes(uni.id)}
                          onChange={(e) => {
                            if (e.target.checked) setShortlist([...shortlist, uni.id]);
                            else setShortlist(shortlist.filter(u => u !== uni.id));
                          }}
                          className="sr-only peer"
                        />
                        <div className="w-5 h-5 rounded border-2 peer-checked:border-green peer-checked:bg-green flex items-center justify-center">
                          <svg className="w-3.5 h-3.5 text-white peer-checked:block hidden" fill="currentColor" viewBox="0 0 20 20">
                            <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                          </svg>
                        </div>
                      </label>
                    </div>
                    <div className="text-xs text-muted space-y-0.5">
                      <div>{uni.city} · <span className="capitalize">{uni.province}</span> · <span className="capitalize">{uni.sector}</span></div>
                      {uni.admissions_url ? (
                        <a href={uni.admissions_url} target="_blank" rel="noopener noreferrer" className="text-green font-semibold underline inline-block">
                          Admissions portal ↗
                        </a>
                      ) : uni.website_url ? (
                        <a href={uni.website_url} target="_blank" rel="noopener noreferrer" className="text-muted hover:text-green underline inline-block">
                          University website ↗
                        </a>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>

              {activeStep === 'step3' && (
                <div className="mt-5 pt-3 border-t border-line text-right">
                  <button type="button" onClick={() => setActiveStep('step4')} className="btn-primary text-xs">
                    Next: Admissions Checklist →
                  </button>
                </div>
              )}
            </section>
          )}

          {/* Step 4: Admissions Checklist */}
          {isStepVisible('step4') && (
            <section className="card p-6 mb-8 border border-line animate-slide-up">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl font-bold flex items-center gap-2 text-ink">
                  <span className="w-7 h-7 rounded-full bg-green-tint text-green flex items-center justify-center text-sm font-bold">4</span>
                  Admissions Action Checklist
                </h2>
                <span className="text-xs font-bold text-green px-2.5 py-1 rounded-pill bg-green-tint">
                  {completedCount} of {checklist.length} Completed
                </span>
              </div>
              <div className="space-y-2">
                {checklist.map((item) => (
                  <label key={item.id} className="checklist-item cursor-pointer flex items-center gap-3 p-2.5 rounded bg-surface hover:bg-surface/80 border border-line">
                    <input
                      type="checkbox"
                      checked={completed.includes(item.id)}
                      onChange={() => setCompleted(prev => prev.includes(item.id) ? prev.filter(id => id !== item.id) : [...prev, item.id])}
                      className="w-4 h-4 text-green rounded border-line focus:ring-green"
                    />
                    <span className={`text-sm ${completed.includes(item.id) ? 'line-through text-muted' : 'text-ink font-medium'}`}>
                      {item.text}
                    </span>
                  </label>
                ))}
              </div>

              {activeStep === 'step4' && (
                <div className="mt-5 pt-3 border-t border-line text-right">
                  <button type="button" onClick={() => setActiveStep('step5')} className="btn-primary text-xs">
                    Next: Timeline &amp; Documents →
                  </button>
                </div>
              )}
            </section>
          )}

          {/* Step 5: Timeline & Required Documents */}
          {isStepVisible('step5') && (
            <section className="card p-6 mb-8 border border-line animate-slide-up space-y-6">
              <div>
                <h2 className="text-xl font-bold flex items-center gap-2 text-ink mb-4">
                  <span className="w-7 h-7 rounded-full bg-green-tint text-green flex items-center justify-center text-sm font-bold">5</span>
                  Admissions Timeline &amp; Key Seasons in Pakistan
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {timeline.map((t) => (
                    <div key={t.phase} className="p-4 bg-surface border border-line rounded-card">
                      <span className="inline-block px-2 py-0.5 rounded-pill bg-green-tint text-green text-xs font-bold mb-2">{t.phase}</span>
                      <h4 className="font-bold text-sm mb-1">{t.title}</h4>
                      <ul className="text-xs text-muted space-y-1 list-disc list-inside">
                        {t.items.map((item, i) => <li key={i}>{item}</li>)}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-4 border-t border-line">
                <h3 className="text-base font-bold text-ink mb-3">Required Documents Checklist:</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {documents.map((doc, i) => (
                    <div key={i} className="flex items-center gap-2 p-2.5 bg-surface rounded border border-line">
                      <span className="text-green font-bold">✓</span>
                      <span className="text-ink">{doc}</span>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}

          <div className="disclaimer-strip text-center mt-8">
            <p className="text-xs">
              Raahnuma provides verified HEC curriculum taxonomies and official admissions records.
              Admission rules, minimum percentages, and deadlines must be confirmed on official university websites before submitting fees.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
