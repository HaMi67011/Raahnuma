import type { Metadata } from 'next';
import { getAdmissionsPayload } from '@/lib/admissions';
import { getDegreeCatalogEntries } from '@/lib/degree-catalog';
import { RoadmapClient } from '@/components/roadmap/RoadmapClient';

export const metadata: Metadata = {
  title: 'Personal Admissions Roadmap - Raahnuma',
  description: 'Plan your university path, shortlist verified HEC-recognized universities across Pakistan, and track admissions milestones.',
};

export const dynamic = 'force-dynamic';

export default async function RoadmapPage() {
  const [admissions, disciplines] = await Promise.all([
    getAdmissionsPayload({}),
    getDegreeCatalogEntries(),
  ]);

  return (
    <RoadmapClient
      universities={admissions.universities}
      disciplines={disciplines}
    />
  );
}
