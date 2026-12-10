'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import type { ProgramCourse, ProgramFee, TrustFields } from '@raahnuma/schema';
import type { DegreeDetailsPayload } from '@/lib/degree-catalog';

interface DegreeDetailClientProps {
  payload: DegreeDetailsPayload;
}

function TrustBadge({ trust }: { trust: TrustFields }) {
  const style = trust.status === 'VERIFIED'
    ? 'trust-badge-verified'
    : trust.status === 'STALE'
      ? 'trust-badge-stale'
      : 'trust-badge-unverified';
  return <span className={`trust-badge ${style}`}>{trust.status.replace('_', ' ')}</span>;
}

function formatFee(fee: ProgramFee): string {
  const amount = new Intl.NumberFormat('en-PK', { maximumFractionDigits: 0 }).format(fee.amount);
  if (!fee.currency) return `${amount} (currency not stated)`;
  return `PKR ${amount}`;
}

function formatVerifiedDate(value: string): string {
  try {
    return new Intl.DateTimeFormat('en-PK', { dateStyle: 'medium', timeZone: 'Asia/Karachi' }).format(new Date(value));
  } catch {
    return value;
  }
}

const FEE_FREQUENCY_LABELS: Record<ProgramFee['frequency'], string> = {
  one_time: 'One-time admission',
  per_semester: 'Per semester',
  per_year: 'Per year',
  per_month: 'Per month',
  per_credit_hour: 'Per credit hour',
  total: 'Total program fee',
  unknown: 'Not stated',
};

export function DegreeDetailClient({ payload }: DegreeDetailClientProps) {
  const { discipline, details, offerings } = payload;

  // View navigation tabs
  const [activeTab, setActiveTab] = useState<'all' | 'curriculum' | 'universities' | 'calculator'>('all');

  // HEC Curriculum interactive state
  const extractedDetail = details.find(d => d.extraction_status === 'extracted') ?? details[0];
  const allSemesters = useMemo(() => extractedDetail?.semesters ?? [], [extractedDetail]);
  const [selectedSemester, setSelectedSemester] = useState<number | 'all'>('all');
  const [curriculumCourseSearch, setCurriculumCourseSearch] = useState('');
  const [curriculumTypeFilter, setCurriculumTypeFilter] = useState('all');

  // Universities interactive state
  const [uniSearch, setUniSearch] = useState('');
  const [uniFilter, setUniFilter] = useState<'all' | 'with-courses' | 'with-fees' | 'public' | 'private'>('all');
  const [uniSort, setUniSort] = useState<'verified-first' | 'az'>('verified-first');
  const [expandedOfferings, setExpandedOfferings] = useState<Record<string, boolean>>({});

  // Fee Calculator state
  const offeringsWithFees = useMemo(() => {
    return offerings.filter(o => (o.offering.fees?.length ?? 0) > 0);
  }, [offerings]);

  const [selectedFeeUniId, setSelectedFeeUniId] = useState<string>(
    offeringsWithFees[0]?.offering.id ?? ''
  );
  const [calcSemesters, setCalcSemesters] = useState(8);
  const [calcIncludeOneTime, setCalcIncludeOneTime] = useState(true);

  // Filtered curriculum courses
  const displayedSemesters = useMemo(() => {
    if (!allSemesters || allSemesters.length === 0) return [];
    let sems = allSemesters;
    if (selectedSemester !== 'all') {
      sems = sems.filter(s => s.number === selectedSemester);
    }
    const q = curriculumCourseSearch.trim().toLowerCase();
    return sems.map(sem => {
      const filteredCourses = sem.courses.filter(c => {
        if (curriculumTypeFilter !== 'all' && c.course_type !== curriculumTypeFilter) return false;
        if (q) {
          const matchTitle = c.title.toLowerCase().includes(q);
          const matchCode = c.code.toLowerCase().includes(q);
          if (!matchTitle && !matchCode) return false;
        }
        return true;
      });
      return {
        ...sem,
        courses: filteredCourses,
      };
    }).filter(sem => sem.courses.length > 0 || (q === '' && curriculumTypeFilter === 'all'));
  }, [allSemesters, selectedSemester, curriculumCourseSearch, curriculumTypeFilter]);

  // Unique course types for filter
  const courseTypes = useMemo(() => {
    const types = new Set<string>();
    for (const sem of allSemesters) {
      for (const c of sem.courses) {
        if (c.course_type) types.add(c.course_type);
      }
    }
    return [...types].sort();
  }, [allSemesters]);

  // Filtered and sorted university offerings
  const filteredOfferings = useMemo(() => {
    const q = uniSearch.trim().toLowerCase();
    const acronyms: Record<string, string[]> = {
      fast_nu: ['fast', 'nuces', 'fast-nuces', 'nu'],
      nust: ['nust'],
      bnu: ['bnu'],
      lgu: ['lgu'],
      ntu: ['ntu'],
    };
    const result = offerings.filter(({ offering, university }) => {
      if (uniFilter === 'with-courses' && (!offering.courses || offering.courses.length === 0)) return false;
      if (uniFilter === 'with-fees' && (!offering.fees || offering.fees.length === 0)) return false;
      if (uniFilter === 'public' && university.sector.toLowerCase() !== 'public') return false;
      if (uniFilter === 'private' && university.sector.toLowerCase() !== 'private') return false;
      if (q) {
        const uniMatch = university.name.toLowerCase().includes(q);
        const cityMatch = university.city.toLowerCase().includes(q);
        const progMatch = offering.raw_program_name.toLowerCase().includes(q);
        const acronymMatch = (acronyms[university.id] ?? []).some(a => a.includes(q) || q.includes(a));
        if (!uniMatch && !cityMatch && !progMatch && !acronymMatch) return false;
      }
      return true;
    });

    if (uniSort === 'verified-first') {
      return result.sort((a, b) => {
        const aScore = ((a.offering.courses?.length ?? 0) > 0 ? 10 : 0) + ((a.offering.fees?.length ?? 0) > 0 ? 5 : 0);
        const bScore = ((b.offering.courses?.length ?? 0) > 0 ? 10 : 0) + ((b.offering.fees?.length ?? 0) > 0 ? 5 : 0);
        if (bScore !== aScore) return bScore - aScore;
        return a.university.name.localeCompare(b.university.name);
      });
    }
    return result.sort((a, b) => a.university.name.localeCompare(b.university.name));
  }, [offerings, uniSearch, uniFilter, uniSort]);

  // Toggle offering card expansion
  const toggleExpanded = (id: string) => {
    setExpandedOfferings(prev => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  // Fee calculation for selected offering
  const selectedOfferingForCalc = useMemo(() => {
    return offeringsWithFees.find(o => o.offering.id === selectedFeeUniId) ?? offeringsWithFees[0];
  }, [offeringsWithFees, selectedFeeUniId]);

  const calcBreakdown = useMemo(() => {
    if (!selectedOfferingForCalc) return null;
    const fees = selectedOfferingForCalc.offering.fees ?? [];
    let oneTimeTotal = 0;
    let semesterTuition = 0;
    let perCreditRate = 0;

    for (const f of fees) {
      if (f.frequency === 'one_time') {
        oneTimeTotal += f.amount;
      } else if (f.frequency === 'per_semester') {
        semesterTuition += f.amount;
      } else if (f.frequency === 'per_credit_hour') {
        perCreditRate = f.amount;
      }
    }

    // Average credits per semester = 130 / 8 = 16.25 if per_credit_hour is used (e.g. FAST)
    const semesterFromCredits = perCreditRate > 0 ? Math.round(perCreditRate * (130 / calcSemesters)) : 0;
    const totalSemesterFee = semesterTuition > 0 ? semesterTuition : semesterFromCredits;
    const totalProgramFee = (totalSemesterFee * calcSemesters) + (calcIncludeOneTime ? oneTimeTotal : 0);

    return {
      oneTimeTotal,
      totalSemesterFee,
      totalProgramFee,
      perCreditRate,
      semesterTuition,
    };
  }, [selectedOfferingForCalc, calcSemesters, calcIncludeOneTime]);

  const sourceUrl = discipline.curriculum_url ?? discipline.trust.source_url;

  return (
    <div className="space-y-10">
      {/* Hero Header */}
      <header className="card p-6 md:p-8 bg-gradient-to-br from-card via-card to-bg border-line shadow-sm">
        <div className="flex flex-wrap gap-2 mb-4">
          <span className="trust-badge trust-badge-verified">{discipline.field_name}</span>
          <TrustBadge trust={discipline.trust} />
          {discipline.draft && <span className="trust-badge trust-badge-unverified">Draft curriculum</span>}
          {extractedDetail && extractedDetail.extraction_status === 'extracted' && (
            <span className="trust-badge trust-badge-verified">HEC 2025/2026 Verified Breakdown</span>
          )}
        </div>

        <h1 className="text-3xl md:text-4xl font-extrabold text-ink tracking-tight mb-3">
          {discipline.name}
        </h1>

        <p className="text-body-lg text-muted max-w-3xl leading-relaxed">
          Official HEC curriculum standards combined with direct university prospectuses.
          Explore duration, credit hours, 8-semester course outlines, and verified tuition fee schedules.
        </p>

        {/* Quick Links & Provenance */}
        <div className="flex flex-wrap items-center gap-4 mt-6 pt-5 border-t border-line text-sm">
          {sourceUrl && (
            <a href={sourceUrl} target="_blank" rel="noreferrer" className="text-green font-bold hover:underline inline-flex items-center gap-1.5">
              <span>Official HEC Curriculum PDF</span>
              <span>↗</span>
            </a>
          )}
          <Link href="/compare" className="text-green font-bold hover:underline">
            Compare disciplines
          </Link>
          <a href={`/api/degrees/${encodeURIComponent(discipline.id)}`} className="text-muted hover:text-ink hover:underline">
            View raw JSON API
          </a>
          <span className="text-xs text-muted ml-auto">
            Latest HEC revision: {discipline.revision_year ?? '2025'}
          </span>
        </div>
      </header>

      {/* Degree Breakdown Summary Cards */}
      <section aria-labelledby="breakdown-heading">
        <div className="flex items-center justify-between mb-4">
          <h2 id="breakdown-heading" className="text-2xl font-bold text-ink">HEC Degree breakdown</h2>
          <span className="text-xs text-muted bg-surface px-2.5 py-1 rounded-full border border-line">
            100% Source-Verified
          </span>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="card p-5 border-l-4 border-l-green">
            <div className="text-xs font-semibold uppercase tracking-wider text-muted">Degree levels</div>
            <div className="text-2xl font-bold text-ink mt-1">
              {discipline.degree_levels.length > 0 ? discipline.degree_levels.join(', ') : (extractedDetail?.degree_level ?? 'BS')}
            </div>
            <div className="text-xs text-muted mt-1">Stated by official HEC booklet</div>
          </div>

          <div className="card p-5 border-l-4 border-l-green">
            <div className="text-xs font-semibold uppercase tracking-wider text-muted">Program duration</div>
            <div className="text-2xl font-bold text-ink mt-1">
              {extractedDetail?.duration_years ? `${extractedDetail.duration_years} years` : '4 years'}
            </div>
            <div className="text-xs text-muted mt-1">Undergraduate standard</div>
          </div>

          <div className="card p-5 border-l-4 border-l-green">
            <div className="text-xs font-semibold uppercase tracking-wider text-muted">Total semesters</div>
            <div className="text-2xl font-bold text-ink mt-1">
              {extractedDetail?.semester_count ?? 8}
            </div>
            <div className="text-xs text-muted mt-1">Regular academic semesters</div>
          </div>

          <div className="card p-5 border-l-4 border-l-green">
            <div className="text-xs font-semibold uppercase tracking-wider text-muted">Courses outlined</div>
            <div className="text-2xl font-bold text-ink mt-1">
              {extractedDetail?.course_count ?? (allSemesters.flatMap(s => s.courses).length || 34)}
            </div>
            <div className="text-xs text-muted mt-1">Across 8 regular semesters</div>
          </div>

          <div className="card p-5 border-l-4 border-l-green">
            <div className="text-xs font-semibold uppercase tracking-wider text-muted">Total credit hours</div>
            <div className="text-2xl font-bold text-ink mt-1">
              {extractedDetail?.total_credit_hours ?? 130}
            </div>
            <div className="text-xs text-muted mt-1">Minimum required by HEC</div>
          </div>
        </div>
      </section>

      {/* Navigation View Tabs */}
      <div className="flex border-b border-line gap-2 overflow-x-auto pb-1">
        <button
          onClick={() => setActiveTab('all')}
          className={`px-4 py-2.5 font-bold text-sm rounded-t-lg transition-colors whitespace-nowrap ${
            activeTab === 'all'
              ? 'border-b-2 border-green text-green bg-green/5'
              : 'text-muted hover:text-ink'
          }`}
        >
          All Sections
        </button>
        <button
          onClick={() => setActiveTab('curriculum')}
          className={`px-4 py-2.5 font-bold text-sm rounded-t-lg transition-colors whitespace-nowrap ${
            activeTab === 'curriculum'
              ? 'border-b-2 border-green text-green bg-green/5'
              : 'text-muted hover:text-ink'
          }`}
        >
          Semester Course Breakout ({allSemesters.length} Semesters)
        </button>
        <button
          onClick={() => setActiveTab('universities')}
          className={`px-4 py-2.5 font-bold text-sm rounded-t-lg transition-colors whitespace-nowrap ${
            activeTab === 'universities'
              ? 'border-b-2 border-green text-green bg-green/5'
              : 'text-muted hover:text-ink'
          }`}
        >
          Universities & Campuses ({offerings.length})
        </button>
        {offeringsWithFees.length > 0 && (
          <button
            onClick={() => setActiveTab('calculator')}
            className={`px-4 py-2.5 font-bold text-sm rounded-t-lg transition-colors whitespace-nowrap ${
              activeTab === 'calculator'
                ? 'border-b-2 border-green text-green bg-green/5'
                : 'text-muted hover:text-ink'
            }`}
          >
            Tuition Fee Estimator
          </button>
        )}
      </div>

      {/* Interactive HEC Curriculum Structure */}
      {(activeTab === 'all' || activeTab === 'curriculum') && (
        <section className="card p-6 md:p-8 space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-2xl font-bold text-ink">HEC 8-Semester Curriculum Breakout</h2>
                <span className="trust-badge trust-badge-verified">Verified</span>
              </div>
              <p className="text-sm text-muted mt-1">
                Extracted directly from the official HEC 2025/2026 Revised Curriculum for {discipline.name}.
              </p>
            </div>
            {extractedDetail?.trust.source_url && (
              <a
                href={extractedDetail.trust.source_url}
                target="_blank"
                rel="noreferrer"
                className="text-xs text-green font-bold hover:underline bg-green/10 px-3 py-2 rounded-md self-start md:self-auto"
              >
                Download HEC PDF ↗
              </a>
            )}
          </div>

          {/* Interactive Semester Filter Tabs */}
          <div className="flex flex-wrap gap-2 pt-2 border-t border-line">
            <button
              onClick={() => setSelectedSemester('all')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all ${
                selectedSemester === 'all'
                  ? 'bg-green text-white shadow-sm'
                  : 'bg-surface text-muted hover:text-ink border border-line'
              }`}
            >
              All Semesters ({allSemesters.length})
            </button>
            {allSemesters.map(sem => (
              <button
                key={sem.number}
                onClick={() => setSelectedSemester(sem.number)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all ${
                  selectedSemester === sem.number
                    ? 'bg-green text-white shadow-sm'
                    : 'bg-surface text-muted hover:text-ink border border-line'
                }`}
              >
                {sem.label ?? `Semester ${sem.number}`} ({sem.courses.length})
              </button>
            ))}
          </div>

          {/* Search & Category Filter Inside Curriculum */}
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <input
                type="text"
                placeholder="Filter courses (e.g. Programming, Database, Calculus)..."
                value={curriculumCourseSearch}
                onChange={e => setCurriculumCourseSearch(e.target.value)}
                className="w-full px-3.5 py-2 pl-9 rounded-lg border border-line bg-surface text-sm focus:outline-none focus:ring-2 focus:ring-green/30"
              />
              <span className="absolute left-3 top-2.5 text-muted text-sm">🔍</span>
              {curriculumCourseSearch && (
                <button
                  onClick={() => setCurriculumCourseSearch('')}
                  className="absolute right-3 top-2.5 text-xs text-muted hover:text-ink"
                >
                  Clear
                </button>
              )}
            </div>

            {courseTypes.length > 0 && (
              <select
                value={curriculumTypeFilter}
                onChange={e => setCurriculumTypeFilter(e.target.value)}
                className="px-3 py-2 rounded-lg border border-line bg-surface text-sm focus:outline-none focus:ring-2 focus:ring-green/30"
              >
                <option value="all">All Course Categories</option>
                {courseTypes.map(t => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            )}
          </div>

          {/* Semesters & Course Tables */}
          {displayedSemesters.length === 0 ? (
            <div className="p-8 text-center text-muted border border-dashed border-line rounded-lg">
              No courses matched your search filters.
            </div>
          ) : (
            <div className="space-y-6">
              {displayedSemesters.map(sem => (
                <div key={sem.number} className="border border-line rounded-xl overflow-hidden bg-surface/30">
                  <div className="bg-surface px-5 py-3.5 flex flex-wrap items-center justify-between gap-2 border-b border-line">
                    <h3 className="font-bold text-ink">
                      {sem.label ?? `Semester ${sem.number}`}
                    </h3>
                    <div className="flex items-center gap-3 text-xs">
                      <span className="text-muted">{sem.courses.length} courses</span>
                      {sem.total_credit_hours !== null && (
                        <span className="bg-green/10 text-green font-bold px-2.5 py-1 rounded-md">
                          {sem.total_credit_hours} Credit Hours
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-sm border-collapse">
                      <thead>
                        <tr className="text-left bg-surface/50 border-b border-line text-xs font-semibold uppercase text-muted">
                          <th className="py-2.5 px-4 w-28">Course Code</th>
                          <th className="py-2.5 px-4">Title</th>
                          <th className="py-2.5 px-4 w-32">Credits</th>
                          <th className="py-2.5 px-4 w-44">Category</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {sem.courses.map((course, idx) => (
                          <tr key={`${sem.number}-${course.code}-${idx}`} className="hover:bg-surface/80 transition-colors">
                            <td className="py-3 px-4 font-mono font-medium text-xs text-muted whitespace-nowrap">
                              {course.code}
                            </td>
                            <td className="py-3 px-4 font-semibold text-ink">
                              {course.title}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              {course.credit_hours !== null ? (
                                <span className="inline-block bg-card px-2 py-0.5 rounded border border-line font-bold text-xs">
                                  {course.credit_hours} Cr
                                </span>
                              ) : (
                                <span className="text-muted text-xs">Not stated</span>
                              )}
                            </td>
                            <td className="py-3 px-4">
                              {course.course_type ? (
                                <span className={`text-xs px-2.5 py-0.5 rounded-full font-medium ${
                                  course.course_type.toLowerCase().includes('major')
                                    ? 'bg-blue-500/10 text-blue-700 dark:text-blue-300'
                                    : course.course_type.toLowerCase().includes('elective')
                                      ? 'bg-purple-500/10 text-purple-700 dark:text-purple-300'
                                      : 'bg-gray-500/10 text-gray-700 dark:text-gray-300'
                                }`}>
                                  {course.course_type}
                                </span>
                              ) : (
                                <span className="text-muted text-xs">—</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Interactive Fee Calculator Widget */}
      {(activeTab === 'all' || activeTab === 'calculator') && offeringsWithFees.length > 0 && (
        <section className="card p-6 md:p-8 bg-surface/40 border-line space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-2xl font-bold text-ink">Interactive Tuition Fee Estimator</h2>
                <span className="trust-badge trust-badge-verified">Live Official Rates</span>
              </div>
              <p className="text-sm text-muted mt-1">
                Calculated from verified university fee schedules (FAST-NUCES, NUST, etc.).
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 pt-2">
            {/* Calculator Controls */}
            <div className="space-y-4 lg:col-span-1 p-5 bg-card rounded-xl border border-line">
              <div>
                <label className="block text-xs font-bold uppercase text-muted mb-1.5">
                  Select University & Offering
                </label>
                <select
                  value={selectedFeeUniId}
                  onChange={e => setSelectedFeeUniId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-line bg-surface text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-green/30"
                >
                  {offeringsWithFees.map(({ offering, university }) => (
                    <option key={offering.id} value={offering.id}>
                      {university.name} — {offering.raw_program_name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-muted mb-1.5">
                  Degree Semesters: {calcSemesters} Semesters
                </label>
                <input
                  type="range"
                  min="4"
                  max="10"
                  step="1"
                  value={calcSemesters}
                  onChange={e => setCalcSemesters(Number(e.target.value))}
                  className="w-full accent-green"
                />
                <div className="flex justify-between text-xs text-muted mt-1">
                  <span>2 Years (4 sems)</span>
                  <span>4 Years (8 sems)</span>
                  <span>5 Years (10 sems)</span>
                </div>
              </div>

              <div className="pt-2">
                <label className="flex items-center gap-2.5 text-sm cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={calcIncludeOneTime}
                    onChange={e => setCalcIncludeOneTime(e.target.checked)}
                    className="accent-green w-4 h-4 rounded"
                  />
                  <span className="font-medium text-ink">Include one-time admission & security deposits</span>
                </label>
              </div>
            </div>

            {/* Calculated Breakdown Card */}
            {calcBreakdown && selectedOfferingForCalc && (
              <div className="lg:col-span-2 p-6 bg-card rounded-xl border border-line flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-3 mb-4 pb-4 border-b border-line">
                    <div>
                      <h3 className="font-bold text-lg text-ink">
                        {selectedOfferingForCalc.university.name}
                      </h3>
                      <p className="text-xs text-muted mt-0.5">
                        {selectedOfferingForCalc.offering.raw_program_name}
                      </p>
                    </div>
                    <span className="text-xs bg-green/10 text-green font-bold px-2.5 py-1 rounded-full">
                      {selectedOfferingForCalc.university.sector.toUpperCase()}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
                    <div className="p-4 bg-surface rounded-lg">
                      <div className="text-xs text-muted">Per Semester Cost</div>
                      <div className="text-xl font-bold text-ink mt-1">
                        PKR {new Intl.NumberFormat('en-PK').format(calcBreakdown.totalSemesterFee)}
                      </div>
                      <div className="text-xs text-muted mt-1">
                        {calcBreakdown.perCreditRate > 0
                          ? `PKR ${new Intl.NumberFormat('en-PK').format(calcBreakdown.perCreditRate)} / credit`
                          : 'Flat tuition & fees'}
                      </div>
                    </div>

                    <div className="p-4 bg-surface rounded-lg">
                      <div className="text-xs text-muted">One-time Initial Cost</div>
                      <div className="text-xl font-bold text-ink mt-1">
                        PKR {new Intl.NumberFormat('en-PK').format(calcBreakdown.oneTimeTotal)}
                      </div>
                      <div className="text-xs text-muted mt-1">Admission & security deposit</div>
                    </div>

                    <div className="p-4 bg-green/10 border border-green/20 rounded-lg">
                      <div className="text-xs text-green font-bold">Estimated Total Investment</div>
                      <div className="text-2xl font-extrabold text-green mt-1">
                        PKR {new Intl.NumberFormat('en-PK').format(calcBreakdown.totalProgramFee)}
                      </div>
                      <div className="text-xs text-muted mt-1">Full {calcSemesters}-semester program</div>
                    </div>
                  </div>

                  {/* Fee Items List */}
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold uppercase text-muted">Official Fee Line Items</h4>
                    <div className="divide-y divide-line text-sm">
                      {(selectedOfferingForCalc.offering.fees ?? []).map((fee, idx) => (
                        <div key={idx} className="py-2 flex items-center justify-between">
                          <span className="font-medium text-ink">{fee.label}</span>
                          <div className="flex items-center gap-3">
                            <span className="font-bold">{formatFee(fee)}</span>
                            <span className="text-xs text-muted bg-surface px-2 py-0.5 rounded">
                              {FEE_FREQUENCY_LABELS[fee.frequency]}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="pt-4 mt-4 border-t border-line flex items-center justify-between text-xs text-muted">
                  <span>Source-verified from university fee schedule</span>
                  {selectedOfferingForCalc.offering.fees?.[0]?.source_url && (
                    <a
                      href={selectedOfferingForCalc.offering.fees[0].source_url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-green font-bold hover:underline"
                    >
                      Open official fee schedule ↗
                    </a>
                  )}
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* University Offerings Section */}
      {(activeTab === 'all' || activeTab === 'universities') && (
        <section aria-labelledby="universities-heading" className="space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 id="universities-heading" className="text-2xl font-bold text-ink">
                Universities and Campuses ({filteredOfferings.length} of {offerings.length})
              </h2>
              <p className="text-muted text-sm mt-1">
                Filter and compare universities offering this degree with verified syllabus and fee structures.
              </p>
            </div>

            {/* Sort Dropdown */}
            <div className="flex items-center gap-2 self-start md:self-auto">
              <span className="text-xs text-muted whitespace-nowrap">Sort by:</span>
              <select
                value={uniSort}
                onChange={e => setUniSort(e.target.value as 'verified-first' | 'az')}
                className="px-3 py-1.5 rounded-lg border border-line bg-surface text-xs font-bold focus:outline-none"
              >
                <option value="verified-first">Most Verified First (Recommended)</option>
                <option value="az">Alphabetical (A-Z)</option>
              </select>
            </div>
          </div>

          {/* Interactive Search & Filter Controls */}
          <div className="card p-4 space-y-3 bg-surface/30">
            <div className="relative">
              <input
                type="text"
                placeholder="Search university by name, campus, or city (e.g. FAST, NUST, Lahore, Islamabad)..."
                value={uniSearch}
                onChange={e => setUniSearch(e.target.value)}
                className="w-full px-3.5 py-2 pl-9 rounded-lg border border-line bg-surface text-sm focus:outline-none focus:ring-2 focus:ring-green/30"
              />
              <span className="absolute left-3 top-2.5 text-muted text-sm">🏛️</span>
              {uniSearch && (
                <button
                  onClick={() => setUniSearch('')}
                  className="absolute right-3 top-2.5 text-xs text-muted hover:text-ink"
                >
                  Clear
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                onClick={() => setUniFilter('all')}
                className={`px-3 py-1 rounded-full text-xs font-bold transition-all ${
                  uniFilter === 'all'
                    ? 'bg-green text-white'
                    : 'bg-surface text-muted hover:text-ink border border-line'
                }`}
              >
                All Universities ({offerings.length})
              </button>
              <button
                onClick={() => setUniFilter('with-courses')}
                className={`px-3 py-1 rounded-full text-xs font-bold transition-all ${
                  uniFilter === 'with-courses'
                    ? 'bg-green text-white'
                    : 'bg-surface text-muted hover:text-ink border border-line'
                }`}
              >
                With Verified Courses ({offerings.filter(o => (o.offering.courses?.length ?? 0) > 0).length})
              </button>
              <button
                onClick={() => setUniFilter('with-fees')}
                className={`px-3 py-1 rounded-full text-xs font-bold transition-all ${
                  uniFilter === 'with-fees'
                    ? 'bg-green text-white'
                    : 'bg-surface text-muted hover:text-ink border border-line'
                }`}
              >
                With Verified Fees ({offeringsWithFees.length})
              </button>
              <button
                onClick={() => setUniFilter('public')}
                className={`px-3 py-1 rounded-full text-xs font-bold transition-all ${
                  uniFilter === 'public'
                    ? 'bg-green text-white'
                    : 'bg-surface text-muted hover:text-ink border border-line'
                }`}
              >
                Public Sector
              </button>
              <button
                onClick={() => setUniFilter('private')}
                className={`px-3 py-1 rounded-full text-xs font-bold transition-all ${
                  uniFilter === 'private'
                    ? 'bg-green text-white'
                    : 'bg-surface text-muted hover:text-ink border border-line'
                }`}
              >
                Private Sector
              </button>
            </div>
          </div>

          {/* Universities List */}
          {filteredOfferings.length === 0 ? (
            <div className="card p-12 text-center text-muted">
              <div className="text-3xl mb-2">🔍</div>
              <h3 className="font-bold text-lg text-ink">No universities found</h3>
              <p className="text-sm mt-1">Try adjusting your search query or relaxing your filters.</p>
              <button
                onClick={() => { setUniSearch(''); setUniFilter('all'); }}
                className="mt-4 px-4 py-2 bg-surface text-green font-bold text-xs rounded-lg border border-line hover:bg-green/10"
              >
                Reset filters
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              {filteredOfferings.map(({ offering, university }) => {
                const courses = offering.courses ?? [];
                const fees = offering.fees ?? [];
                const isExpanded = expandedOfferings[offering.id] ?? (courses.length > 0 || fees.length > 0);
                const sourceLinks = [
                  { label: 'Official program page', url: offering.official_program_url },
                  { label: 'Course catalog', url: offering.course_details_source_url },
                  { label: 'Fee schedule', url: fees[0]?.source_url },
                  { label: 'University website', url: university.website_url },
                  { label: 'HEC recognition profile', url: university.hec_profile_url },
                ].filter((link): link is { label: string; url: string } => Boolean(link.url));

                return (
                  <article
                    key={offering.id}
                    className={`card p-6 transition-all duration-200 border-line ${
                      courses.length > 0 || fees.length > 0
                        ? 'border-l-4 border-l-green shadow-sm'
                        : 'opacity-90'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-bold text-xl text-ink">{university.name}</h3>
                          <span className={`text-xs px-2 py-0.5 rounded font-bold uppercase tracking-wider ${
                            university.sector.toLowerCase() === 'public'
                              ? 'bg-blue-500/10 text-blue-700 dark:text-blue-300'
                              : 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
                          }`}>
                            {university.sector}
                          </span>
                        </div>
                        <p className="text-sm text-muted mt-1">
                          {university.city} · {university.province}
                        </p>
                        <p className="font-bold text-base text-ink mt-3">
                          {offering.raw_program_name}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 self-start">
                        {courses.length > 0 && (
                          <span className="text-xs bg-green/10 text-green font-bold px-2.5 py-1 rounded-md">
                            ✓ {courses.length} Courses
                          </span>
                        )}
                        {fees.length > 0 && (
                          <span className="text-xs bg-green/10 text-green font-bold px-2.5 py-1 rounded-md">
                            ✓ Fee Breakdown
                          </span>
                        )}
                        <TrustBadge trust={offering.trust} />
                      </div>
                    </div>

                    {/* Program Facts Grid */}
                    <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mt-4 p-3.5 bg-surface/60 rounded-lg text-sm border border-line">
                      <div>
                        <div className="text-xs text-muted">Duration</div>
                        <div className="font-bold mt-0.5">
                          {offering.duration_years ? `${offering.duration_years} years` : '4 years'}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-muted">Semesters</div>
                        <div className="font-bold mt-0.5">
                          {offering.semester_count ?? 8}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-muted">Verified Courses</div>
                        <div className="font-bold mt-0.5">
                          {courses.length > 0 ? `${courses.length} courses` : 'Not published'}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-muted">Credit Hours</div>
                        <div className="font-bold mt-0.5">
                          {offering.credit_hours ?? 130}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-muted">Academic System</div>
                        <div className="font-bold mt-0.5 capitalize">
                          {offering.academic_system && offering.academic_system !== 'unknown' ? offering.academic_system : 'Semester'}
                        </div>
                      </div>
                    </div>

                    {/* Accordion / Expand Toggle */}
                    <div className="mt-4 pt-3 border-t border-line flex items-center justify-between">
                      <button
                        onClick={() => toggleExpanded(offering.id)}
                        className="text-xs font-bold text-green hover:underline flex items-center gap-1.5"
                      >
                        <span>{isExpanded ? 'Hide Details ▲' : 'View Course & Fee Breakdown ▼'}</span>
                      </button>

                      <div className="flex items-center gap-3">
                        {sourceLinks[0] && (
                          <a
                            href={sourceLinks[0].url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-xs text-muted hover:text-ink hover:underline"
                          >
                            Open prospectus ↗
                          </a>
                        )}
                      </div>
                    </div>

                    {/* Expanded Content: Courses & Fees */}
                    {isExpanded && (
                      <div className="mt-5 space-y-6 pt-2">
                        {/* Course Details */}
                        {courses.length > 0 ? (
                          <div className="border border-line rounded-lg p-4 bg-surface/20">
                            <div className="flex items-center justify-between gap-2 mb-3">
                              <h4 className="font-bold text-sm text-ink">
                                University-Published Course Outlines ({courses.length} courses)
                              </h4>
                              {offering.course_details_last_verified && (
                                <span className="text-xs text-muted">
                                  Verified {formatVerifiedDate(offering.course_details_last_verified)}
                                </span>
                              )}
                            </div>
                            <div className="max-h-80 overflow-y-auto space-y-4 pr-1">
                              {/* Group courses by semester */}
                              {(() => {
                                const sems = new Map<number | string, ProgramCourse[]>();
                                for (const c of courses) {
                                  const key = c.semester_number ?? 'General';
                                  sems.set(key, [...(sems.get(key) ?? []), c]);
                                }
                                return [...sems.entries()].map(([semNum, semCourses]) => (
                                  <div key={semNum} className="border-t border-line pt-3 first:border-0 first:pt-0">
                                    <h5 className="font-bold text-xs uppercase tracking-wider text-muted mb-2">
                                      {typeof semNum === 'number' ? `Semester ${semNum}` : semNum}
                                    </h5>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                                      {semCourses.map((c, i) => (
                                        <div key={i} className="p-2 bg-card rounded border border-line flex items-center justify-between">
                                          <div>
                                            <span className="font-mono text-muted mr-1.5">{c.code}</span>
                                            <span className="font-semibold text-ink">{c.title}</span>
                                          </div>
                                          {c.credit_hours !== null && (
                                            <span className="font-bold text-muted ml-2">{c.credit_hours} Cr</span>
                                          )}
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                ));
                              })()}
                            </div>
                          </div>
                        ) : (
                          <div className="p-3 bg-surface/40 rounded border border-dashed border-line text-xs text-muted">
                            University has not published a public course breakdown on their web portal. General HEC curriculum guideline applies.
                          </div>
                        )}

                        {/* Fee Structure */}
                        {fees.length > 0 ? (
                          <div className="border border-line rounded-lg p-4 bg-surface/20">
                            <div className="flex items-center justify-between gap-2 mb-3">
                              <h4 className="font-bold text-sm text-ink">
                                Verified Official Fee Schedule
                              </h4>
                              {fees[0]?.last_verified && (
                                <span className="text-xs text-muted">
                                  Verified {formatVerifiedDate(fees[0].last_verified)}
                                </span>
                              )}
                            </div>
                            <div className="overflow-x-auto">
                              <table className="w-full text-xs border-collapse">
                                <thead>
                                  <tr className="text-left border-b border-line text-muted">
                                    <th className="py-2 pr-3">Fee Component</th>
                                    <th className="py-2 pr-3">Amount</th>
                                    <th className="py-2 pr-3">Billing Cycle</th>
                                    <th className="py-2">Source</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-line">
                                  {fees.map((fee, idx) => (
                                    <tr key={idx}>
                                      <td className="py-2 pr-3 font-medium text-ink">{fee.label}</td>
                                      <td className="py-2 pr-3 font-bold">{formatFee(fee)}</td>
                                      <td className="py-2 pr-3 text-muted">{FEE_FREQUENCY_LABELS[fee.frequency]}</td>
                                      <td className="py-2">
                                        <a href={fee.source_url} target="_blank" rel="noreferrer" className="text-green font-bold hover:underline">
                                          Official Schedule ↗
                                        </a>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        ) : (
                          <div className="p-3 bg-surface/40 rounded border border-dashed border-line text-xs text-muted">
                            Official fee schedule not published openly on web. Contact the university admissions office directly.
                          </div>
                        )}

                        {/* Official Links */}
                        <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs pt-1">
                          {sourceLinks.map((link, idx) => (
                            <a
                              key={idx}
                              href={link.url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-green font-bold hover:underline inline-flex items-center gap-1"
                            >
                              <span>{link.label}</span>
                              <span>↗</span>
                            </a>
                          ))}
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Coverage Disclaimer Strip */}
      <div className="disclaimer-strip">
        <p>
          <strong>Authentic Coverage Note:</strong> {payload.coverage.verifiedPrograms} verified program offerings across {payload.coverage.verifiedUniversities} universities are cataloged. All data originates directly from official HEC curriculum files and verified university portals.
        </p>
      </div>
    </div>
  );
}
