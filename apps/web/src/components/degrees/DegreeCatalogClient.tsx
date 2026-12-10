'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import type { DegreeCatalogEntry, DegreeCatalogField } from '@/lib/degree-catalog';

interface DegreeCatalogClientProps {
  entries: DegreeCatalogEntry[];
  fields: DegreeCatalogField[];
  levels: string[];
  initialField?: string;
  initialQuery?: string;
}

const PAGE_SIZE = 18;

export function DegreeCatalogClient({
  entries,
  fields,
  levels: _levels,
  initialField = '',
  initialQuery = '',
}: DegreeCatalogClientProps) {
  const [search, setSearch] = useState(initialQuery);
  const [selectedField, setSelectedField] = useState(initialField);
  const [selectedLevel, setSelectedLevel] = useState('all');
  const [page, setPage] = useState(1);

  // Active fields with counts > 0
  const activeFields = useMemo(() => fields.filter(f => f.count > 0), [fields]);

  // Live filtered entries
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter(item => {
      // Field filter
      if (selectedField && item.field_id !== selectedField) return false;

      // Degree level filter
      if (selectedLevel !== 'all') {
        if (selectedLevel === '4y') {
          const is4y = item.duration_years === 4 || item.degree_levels.some(l => /^(?:bs|b\.s|bsc|b\.sc|be|b\.e)$/i.test(l));
          if (!is4y) return false;
        } else if (selectedLevel === '5y') {
          const is5y = item.duration_years === 5 || item.degree_levels.some(l => /pharm|dpt|mbbs|bds|llb|arch|5y/i.test(l));
          if (!is5y) return false;
        } else if (selectedLevel === '2y') {
          const is2y = item.duration_years === 2 || item.degree_levels.some(l => /ad|associate|2y/i.test(l));
          if (!is2y) return false;
        }
      }

      // Search query (matches title, aliases, field name, degree levels)
      if (q) {
        const titleMatch = item.name.toLowerCase().includes(q);
        const fieldMatch = item.field_name.toLowerCase().includes(q);
        const aliasesMatch = (item.aliases ?? []).some(a => a.toLowerCase().includes(q));
        const levelsMatch = item.degree_levels.some(l => l.toLowerCase().includes(q));
        if (!titleMatch && !fieldMatch && !aliasesMatch && !levelsMatch) return false;
      }

      return true;
    });
  }, [entries, search, selectedField, selectedLevel]);

  // Reset page when filter changes
  const handleSearchChange = (val: string) => {
    setSearch(val);
    setPage(1);
  };

  const handleFieldSelect = (fieldId: string) => {
    setSelectedField(prev => (prev === fieldId ? '' : fieldId));
    setPage(1);
  };

  const handleLevelSelect = (level: string) => {
    setSelectedLevel(level);
    setPage(1);
  };

  const clearAllFilters = () => {
    setSearch('');
    setSelectedField('');
    setSelectedLevel('all');
    setPage(1);
  };

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paginatedEntries = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, currentPage]);

  const hasActiveFilters = Boolean(search || selectedField || selectedLevel !== 'all');

  return (
    <div>
      {/* Search Bar with Instant Input and Clear Button */}
      <div className="card p-5 mb-6 shadow-sm border border-line">
        <div className="relative mb-4">
          <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-muted">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </div>
          <input
            type="text"
            value={search}
            onChange={e => handleSearchChange(e.target.value)}
            placeholder="Search disciplines, careers, or topics (e.g. Computing, Engineering, Nursing, Fine Arts, Law)..."
            className="input-field pl-10 pr-10 py-3 text-base w-full focus:ring-2 focus:ring-green focus:border-green"
            aria-label="Instant search degree disciplines"
          />
          {search && (
            <button
              type="button"
              onClick={() => handleSearchChange('')}
              className="absolute inset-y-0 right-0 pr-3 flex items-center text-muted hover:text-ink font-bold text-lg"
              aria-label="Clear search"
            >
              ✕
            </button>
          )}
        </div>

        {/* Quick Field Chips */}
        <div>
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-xs font-bold text-muted uppercase tracking-wider">Browse by Field:</span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="text-xs text-green font-bold hover:underline"
              >
                Clear all filters
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleFieldSelect('')}
              className={`chip text-xs font-semibold ${!selectedField ? 'chip-on' : 'chip-off'}`}
            >
              All Fields ({entries.length})
            </button>
            {activeFields.map(f => (
              <button
                key={f.id}
                type="button"
                onClick={() => handleFieldSelect(f.id)}
                className={`chip text-xs font-semibold ${selectedField === f.id ? 'chip-on' : 'chip-off'}`}
              >
                {f.name} ({f.count})
              </button>
            ))}
          </div>
        </div>

        {/* Quick Level Filter */}
        <div className="mt-3 pt-3 border-t border-line flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-muted uppercase tracking-wider mr-1">Degree Duration:</span>
          {[
            { id: 'all', label: 'All Durations' },
            { id: '4y', label: '4-Year BS (8 Semesters)' },
            { id: '5y', label: '5-Year Professional (10 Semesters)' },
            { id: '2y', label: '2-Year Associate (4 Semesters)' },
          ].map(lvl => (
            <button
              key={lvl.id}
              type="button"
              onClick={() => handleLevelSelect(lvl.id)}
              className={`text-xs px-2.5 py-1 rounded-pill transition-colors ${
                selectedLevel === lvl.id
                  ? 'bg-ink text-white font-bold'
                  : 'bg-surface text-muted hover:text-ink border border-line'
              }`}
            >
              {lvl.label}
            </button>
          ))}
        </div>
      </div>

      {/* Results Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h2 className="text-xl font-bold text-ink">
            {selectedField ? activeFields.find(f => f.id === selectedField)?.name : 'HEC Degree Disciplines'}
          </h2>
          <p className="text-sm text-muted mt-0.5">
            Showing <strong>{filtered.length}</strong> verified curriculum disciplines matching your filters.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Link href="/compare" className="btn-secondary text-sm">
            Compare Side-by-Side ⚖
          </Link>
          <Link href="/admissions" className="btn-secondary text-sm">
            Active Admissions ↗
          </Link>
        </div>
      </div>

      {/* Discipline Cards Grid */}
      {paginatedEntries.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
          {paginatedEntries.map(discipline => (
            <article
              key={discipline.id}
              className="card p-5 flex flex-col justify-between hover:border-green transition-colors border border-line"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <span className="px-2.5 py-0.5 rounded-pill bg-green-tint text-green text-xs font-bold">
                    {discipline.field_name}
                  </span>
                  <span className="text-xs text-muted">
                    {discipline.revision_year ? `Rev. ${discipline.revision_year}` : 'HEC PQF'}
                  </span>
                </div>

                <h3 className="font-bold text-lg text-ink mb-1 line-clamp-1" title={discipline.name}>
                  {discipline.name}
                </h3>

                <div className="text-xs font-semibold mb-3">
                  {discipline.duration_years ? (
                    <span className="text-green">
                      {discipline.duration_years} Years
                      {discipline.semester_count ? ` (${discipline.semester_count} Semesters)` : ''}
                      {discipline.total_credit_hours ? ` · ${discipline.total_credit_hours} Cr. Hrs.` : ''}
                    </span>
                  ) : (
                    <span className="text-muted">
                      {discipline.degree_levels.length > 0 ? discipline.degree_levels.join(', ') : 'HEC Benchmark'} · Duration per university
                    </span>
                  )}
                </div>

                <div className="text-xs text-muted bg-surface/80 p-2.5 rounded border border-line mb-3 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-ink">Degree Levels:</span>
                    <span className="font-semibold text-ink">
                      {discipline.degree_levels.length > 0 ? discipline.degree_levels.join(', ') : 'BS / Undergraduate'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-ink">Academic System:</span>
                    <span>{discipline.academic_system ? `${discipline.academic_system} system` : 'Semester system'}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-ink">Verified Offerings:</span>
                    <span className={discipline.offering_count > 0 ? 'text-green font-semibold' : 'text-muted'}>
                      {discipline.offering_count > 0 ? `${discipline.offering_count} in catalog` : 'Offered nationwide'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-line flex items-center justify-between mt-auto">
                <Link
                  href={`/degrees/${encodeURIComponent(discipline.id)}`}
                  className="text-sm text-green font-bold hover:underline"
                >
                  View Roadmap &amp; Courses →
                </Link>
                {discipline.offering_count > 0 && (
                  <span className="text-xs text-muted font-medium">
                    {discipline.offering_count} offerings
                  </span>
                )}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="card p-12 text-center text-muted mb-8">
          <p className="text-lg font-bold text-ink mb-2">No matching disciplines found</p>
          <p className="text-sm max-w-md mx-auto mb-4">
            Try adjusting your search terms or clearing the field filter to see all 127 HEC curriculum disciplines.
          </p>
          <button type="button" onClick={clearAllFilters} className="btn-primary text-sm">
            Show all 127 disciplines
          </button>
        </div>
      )}

      {/* Sleek Pagination */}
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
