import type { Metadata } from 'next';
import { Header } from '@/components/layout/Header';
import { getDegreeCatalogPayload, type DegreeCatalogQuery } from '@/lib/degree-catalog';
import { DegreeCatalogClient } from '@/components/degrees/DegreeCatalogClient';

export const metadata: Metadata = {
  title: 'All Degrees & Fields - Raahnuma',
  description: 'Instant interactive explorer for Pakistan HEC revised-curriculum disciplines, credit hours, durations, and career roadmaps.',
};

export const dynamic = 'force-dynamic';

type SearchParams = Record<string, string | string[] | undefined>;

function searchQuery(params: SearchParams): DegreeCatalogQuery {
  const query: DegreeCatalogQuery = {};
  for (const key of ['q', 'field', 'level'] as const) {
    const value = params[key];
    query[key] = Array.isArray(value) ? value[0] : value;
  }
  return query;
}

export default async function DegreesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const query = searchQuery(await searchParams);
  // Fetch all catalog entries for instant client-side interactivity
  const payload = await getDegreeCatalogPayload({ pageSize: 500 } as unknown as DegreeCatalogQuery);

  return (
    <div className="min-h-screen bg-bg">
      <Header />
      <main className="container-main py-section">
        <div className="max-w-6xl mx-auto">
          <header className="mb-6">
            <div className="flex flex-wrap items-center gap-2 mb-3">
              <span className="trust-badge trust-badge-verified">HEC National Qualifications Framework</span>
              <span className="trust-badge trust-badge-verified">Official Curriculum Benchmarks</span>
            </div>
            <h1 className="text-h1 mb-2">Explore Degrees &amp; Disciplines in Pakistan</h1>
            <p className="text-body-lg text-muted max-w-3xl">
              Instant interactive search across all {payload.summary.catalogTotal} canonical HEC revised-curriculum disciplines.
              Explore semester roadmaps, typical credit hours, accredited councils, and required Intermediate streams.
            </p>
          </header>

          <DegreeCatalogClient
            entries={payload.entries}
            fields={payload.fields}
            levels={payload.levels}
            initialField={query.field || ''}
            initialQuery={query.q || ''}
          />

          <div className="disclaimer-strip text-center mt-10">
            <p className="text-xs">
              <strong>Official HEC Reference:</strong> Curriculum structures establish national benchmarks.
              Individual universities may organize elective courses or credit splits within HEC guidelines.
              Confirm current semester schedules directly with respective university departments.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
