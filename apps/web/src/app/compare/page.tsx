import type { Metadata } from 'next';
import { DegreeComparison } from '@/components/compare/DegreeComparison';
import { getDegreeCatalogEntries } from '@/lib/degree-catalog';

export const metadata: Metadata = {
  title: 'Compare Degrees - Raahnuma',
  description: 'Choose any two or three HEC degree disciplines and compare official curriculum facts side by side.',
};

export const dynamic = 'force-dynamic';

export default async function ComparePage() {
  const degrees = await getDegreeCatalogEntries();
  return <DegreeComparison degrees={degrees} />;
}
