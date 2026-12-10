import type { Metadata } from 'next';
import { Header } from '@/components/layout/Header';
import { getAdmissionsPayload, type AdmissionsQuery } from '@/lib/admissions';
import { AdmissionsCatalogClient } from '@/components/admissions/AdmissionsCatalogClient';

export const metadata: Metadata = {
  title: 'Admissions Catalog - Raahnuma',
  description: 'Instant interactive explorer for verified Pakistani university admissions, application deadlines, fee schedules, and closing merit aggregates.',
};

export const dynamic = 'force-dynamic';

type SearchParams = Record<string, string | string[] | undefined>;

function searchQuery(params: SearchParams): AdmissionsQuery {
  const query: AdmissionsQuery = {};
  for (const key of ['university', 'degree', 'discipline', 'status', 'deadline', 'q'] as const) {
    const value = params[key];
    query[key] = Array.isArray(value) ? value[0] : value;
  }
  return query;
}

export default async function AdmissionsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const query = searchQuery(await searchParams);
  const payload = await getAdmissionsPayload({});

  return (
    <div className="min-h-screen bg-bg">
      <Header />
      <main className="container-main py-section">
        <div className="max-w-6xl mx-auto">
          <header className="mb-6">
            <div className="flex flex-wrap items-center gap-2 mb-3">
              <span className="trust-badge trust-badge-verified">Official University Sources</span>
              <span className="trust-badge trust-badge-verified">Zero Hallucinations · Strict Provenance</span>
            </div>
            <h1 className="text-h1 mb-2">University Admissions &amp; Deadlines in Pakistan</h1>
            <p className="text-body-lg text-muted max-w-3xl">
              Verified undergraduate admissions, application deadlines, tuition fee structures, and historical merit cutoffs across Pakistan.
              Search and filter instantly without page reloads.
            </p>
          </header>

          {/* Quick Metrics Bar */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            {[
              ['HEC Universities', payload.summary.universities],
              ['Verified Offerings', payload.summary.programs],
              ['Active Deadlines', payload.summary.deadlines],
              ['Historical Cutoffs', payload.summary.meritRecords],
            ].map(([label, value]) => (
              <div key={label} className="card p-4 border border-line">
                <div className="text-2xl font-bold text-green">{value}</div>
                <div className="text-xs text-muted mt-1 uppercase tracking-wider font-semibold">{label}</div>
              </div>
            ))}
          </div>

          {/* Interactive Client Catalog */}
          <AdmissionsCatalogClient
            programs={payload.programs}
            initialQuery={query.q || ''}
            initialUniversity={query.university || ''}
          />

          <div className="disclaimer-strip text-center mt-10">
            <p className="text-xs">
              <strong>Important Notice:</strong> Admissions dates and seat allocations are determined solely by each university.
              Always confirm bank challan deadlines and eligibility criteria directly on the official university portal before paying application fees.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
