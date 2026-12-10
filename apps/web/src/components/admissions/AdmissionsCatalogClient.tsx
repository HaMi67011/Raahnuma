'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import type { AdmissionsProgram } from '@/lib/admissions';

interface AdmissionsCatalogClientProps {
  programs: AdmissionsProgram[];
  initialQuery?: string;
  initialUniversity?: string;
}

const PAGE_SIZE = 12;

function formatDeadlineDate(value: string): string {
  try {
    return new Intl.DateTimeFormat('en-PK', {
      dateStyle: 'medium',
      timeZone: 'Asia/Karachi',
    }).format(new Date(value));
  } catch {
    return value;
  }
}

export function AdmissionsCatalogClient({
  programs,
  initialQuery = '',
  initialUniversity = '',
}: AdmissionsCatalogClientProps) {
  const [search, setSearch] = useState(initialQuery);
  const [selectedUniversity, setSelectedUniversity] = useState(initialUniversity);
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'with_deadlines'>('all');
  const [page, setPage] = useState(1);
  const [expandedPrograms, setExpandedPrograms] = useState<Set<string>>(new Set());

  // Unique universities represented in programs
  const universityOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of programs) {
      if (!map.has(p.university.id)) {
        map.set(p.university.id, p.university.name);
      }
    }
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [programs]);

  // Live filter
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return programs.filter(p => {
      if (selectedUniversity && p.university.id !== selectedUniversity) return false;

      if (statusFilter === 'open' && p.offering.admissions_status !== 'open') return false;
      if (statusFilter === 'with_deadlines' && p.deadlines.length === 0) return false;

      if (q) {
        const uniMatch = p.university.name.toLowerCase().includes(q);
        const cityMatch = p.university.city.toLowerCase().includes(q);
        const progMatch = p.offering.raw_program_name.toLowerCase().includes(q);
        if (!uniMatch && !cityMatch && !progMatch) return false;
      }

      return true;
    });
  }, [programs, search, selectedUniversity, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paginated = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, currentPage]);

  const toggleExpand = (id: string) => {
    setExpandedPrograms(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const clearFilters = () => {
    setSearch('');
    setSelectedUniversity('');
    setStatusFilter('all');
    setPage(1);
  };

  const hasActiveFilters = Boolean(search || selectedUniversity || statusFilter !== 'all');

  return (
    <div>
      {/* Live Search and Filter Bar */}
      <div className="card p-5 mb-6 shadow-sm border border-line">
        <div className="flex flex-col sm:flex-row gap-3 mb-4">
          <div className="relative flex-1">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-muted">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </div>
            <input
              type="text"
              value={search}
              onChange={e => { setSearch(e.target.value); setPage(1); }}
              placeholder="Instant search by program, university, or city (e.g. NUST, FAST, Software, Lahore)..."
              className="input-field pl-10 pr-10 py-3 text-base w-full focus:ring-2 focus:ring-green focus:border-green"
              aria-label="Instant search admissions catalog"
            />
            {search && (
              <button
                type="button"
                onClick={() => { setSearch(''); setPage(1); }}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-muted hover:text-ink font-bold text-lg"
                aria-label="Clear search"
              >
                ✕
              </button>
            )}
          </div>

          <select
            value={selectedUniversity}
            onChange={e => { setSelectedUniversity(e.target.value); setPage(1); }}
            className="input-field sm:w-64"
            aria-label="Filter by university"
          >
            <option value="">All Universities ({universityOptions.length})</option>
            {universityOptions.map(u => (
              <option key={u.id} value={u.id}>{u.name}</option>
            ))}
          </select>
        </div>

        {/* Quick Status Chips */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-muted uppercase tracking-wider mr-1">Status:</span>
            <button
              type="button"
              onClick={() => { setStatusFilter('all'); setPage(1); }}
              className={`chip text-xs ${statusFilter === 'all' ? 'chip-on' : 'chip-off'}`}
            >
              All Offerings ({programs.length})
            </button>
            <button
              type="button"
              onClick={() => { setStatusFilter('open'); setPage(1); }}
              className={`chip text-xs ${statusFilter === 'open' ? 'chip-on' : 'chip-off'}`}
            >
              🟢 Open Admissions
            </button>
            <button
              type="button"
              onClick={() => { setStatusFilter('with_deadlines'); setPage(1); }}
              className={`chip text-xs ${statusFilter === 'with_deadlines' ? 'chip-on' : 'chip-off'}`}
            >
              📅 With Verified Deadlines
            </button>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="text-xs text-green font-bold hover:underline"
            >
              Clear filters
            </button>
          )}
        </div>
      </div>

      {/* Results Counter and Shortcuts */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h2 className="text-xl font-bold text-ink">
            Verified University Offerings
          </h2>
          <p className="text-sm text-muted mt-0.5">
            Showing <strong>{filtered.length}</strong> programs. All facts are validated against official university portals.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Link href="/degrees" className="btn-secondary text-sm">
            Browse All Degrees ↗
          </Link>
          <Link href="/roadmap" className="btn-secondary text-sm">
            Build My Roadmap ↗
          </Link>
        </div>
      </div>

      {/* Program Cards Grid with Progressive Disclosure */}
      {paginated.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-8">
          {paginated.map(p => {
            const isExpanded = expandedPrograms.has(p.offering.id);
            const durationYears = p.offering.duration_years;
            const semesters = p.offering.semester_count;
            const credits = p.offering.credit_hours;
            const hasDeadlines = p.deadlines.length > 0;
            const hasMerit = p.meritRecords.length > 0;
            const hasFees = p.offering.fees && p.offering.fees.length > 0;

            return (
              <article
                key={p.offering.id}
                className="card p-5 flex flex-col justify-between border border-line hover:border-green transition-all"
              >
                <div>
                  {/* Top Bar: University & Sector */}
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div>
                      <h3 className="font-bold text-sm text-green hover:underline">
                        {p.university.website_url ? (
                          <a href={p.university.website_url} target="_blank" rel="noopener noreferrer">
                            {p.university.name} ↗
                          </a>
                        ) : p.university.name}
                      </h3>
                      <p className="text-xs text-muted mt-0.5">
                        {p.university.city} · <span className="capitalize">{p.university.province}</span> · <span className="capitalize">{p.university.sector}</span>
                      </p>
                    </div>
                    {p.offering.admissions_status === 'open' ? (
                      <span className="px-2 py-0.5 rounded-pill bg-green-tint text-green text-xs font-bold shrink-0">
                        Open
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-pill bg-surface text-muted border border-line text-xs font-medium shrink-0">
                        {p.offering.shift ? p.offering.shift : 'Regular'}
                      </span>
                    )}
                  </div>

                  {/* Program Title */}
                  <h4 className="font-bold text-lg text-ink mb-1">
                    {p.offering.raw_program_name}
                  </h4>

                  {/* Duration & Credits Snapshot */}
                  <div className="text-xs font-semibold mb-3">
                    {durationYears ? (
                      <span className="text-green">
                        {durationYears} Years{semesters ? ` (${semesters} Semesters)` : ''}{credits ? ` · ${credits} Credit Hours` : ''}
                      </span>
                    ) : (
                      <span className="text-muted">
                        Duration &amp; credits per university prospectus
                      </span>
                    )}
                  </div>

                  {/* Quick Fee Badge if available */}
                  {hasFees && (
                    <div className="text-xs bg-surface p-2 rounded border border-line mb-3 flex items-center justify-between">
                      <span className="text-muted font-medium">Verified Fee:</span>
                      <span className="font-bold text-ink">
                        PKR {new Intl.NumberFormat('en-PK').format(p.offering.fees![0].amount)} ({p.offering.fees![0].frequency.replace('_', ' ')})
                      </span>
                    </div>
                  )}

                  {/* Progressive Disclosure Section (Expanded Content) */}
                  {isExpanded && (
                    <div className="pt-3 border-t border-line mt-3 space-y-3 animate-fade-in text-xs">
                      {/* Deadlines */}
                      <div>
                        <span className="font-bold text-ink block mb-1">Application Deadlines:</span>
                        {hasDeadlines ? (
                          <ul className="space-y-1">
                            {p.deadlines.map(d => (
                              <li key={d.id ?? d.date} className="flex items-center justify-between bg-surface p-1.5 rounded">
                                <span className="capitalize text-muted">{d.type.replace('_', ' ')}</span>
                                <span className="font-bold text-ink">{formatDeadlineDate(d.date)}</span>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <span className="text-muted">No deadline published on recent crawl; check official admissions portal.</span>
                        )}
                      </div>

                      {/* Merit Records */}
                      {hasMerit && (
                        <div>
                          <span className="font-bold text-ink block mb-1">Historical Closing Merit:</span>
                          <div className="space-y-1">
                            {p.meritRecords.map(m => (
                              <div key={m.id} className="flex items-center justify-between bg-surface p-1.5 rounded">
                                <span className="text-muted">{m.cycle_label} ({m.list_round})</span>
                                <span className="font-bold text-green">{m.closing_aggregate}%</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Official Links */}
                      <div className="flex flex-wrap gap-2 pt-2">
                        {p.offering.official_program_url && (
                          <a
                            href={p.offering.official_program_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-green font-bold underline"
                          >
                            Official Program Page ↗
                          </a>
                        )}
                        {p.university.admissions_url && (
                          <a
                            href={p.university.admissions_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-muted hover:text-green underline"
                          >
                            Admissions Portal ↗
                          </a>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Footer Controls: Progressive Disclosure Button & Roadmap Link */}
                <div className="pt-3 border-t border-line flex items-center justify-between mt-3">
                  <button
                    type="button"
                    onClick={() => toggleExpand(p.offering.id)}
                    className="text-xs text-ink font-semibold hover:text-green flex items-center gap-1"
                  >
                    {isExpanded ? 'Hide Details ▲' : 'View Deadlines & Details ▼'}
                  </button>

                  {p.offering.discipline_id && (
                    <Link
                      href={`/degrees/${encodeURIComponent(p.offering.discipline_id)}`}
                      className="text-xs text-green font-bold hover:underline"
                    >
                      Curriculum Roadmap →
                    </Link>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="card p-12 text-center text-muted mb-8">
          <p className="text-lg font-bold text-ink mb-2">No matching offerings found</p>
          <p className="text-sm max-w-md mx-auto mb-4">
            Try clearing your search query or selecting a different university to view available offerings.
          </p>
          <button type="button" onClick={clearFilters} className="btn-primary text-sm">
            Show all offerings
          </button>
        </div>
      )}

      {/* Snappy Pagination Controls */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 mb-8">
          <button
            type="button"
            disabled={currentPage === 1}
            onClick={() => setPage(p => Math.max(1, p - 1))}
            className="btn-secondary text-sm disabled:opacity-40 disabled:cursor-not-allowed"
          >
            ← Previous
          </button>
          <span className="text-sm font-semibold text-ink px-3">
            Page {currentPage} of {totalPages}
          </span>
          <button
            type="button"
            disabled={currentPage === totalPages}
            onClick={() => setPage(p => Math.min(totalPages, p + 1))}
            className="btn-secondary text-sm disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Next →
          </button>
        </div>
      )}
    </div>
  );
}
