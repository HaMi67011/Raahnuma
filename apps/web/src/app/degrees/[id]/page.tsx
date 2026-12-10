import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Header } from '@/components/layout/Header';
import { getDegreeDetails } from '@/lib/degree-catalog';
import { DegreeDetailClient } from '@/components/degrees/DegreeDetailClient';

export const metadata: Metadata = {
  title: 'Degree breakdown - Raahnuma',
  description: 'Verified HEC curriculum structure, university course details, credit hours, fee structures, and official source links.',
};

export const dynamic = 'force-dynamic';

export default async function DegreeDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const payload = await getDegreeDetails(id);
  if (!payload) notFound();

  return (
    <div className="min-h-screen bg-bg">
      <Header />
      <main className="container-main py-section">
        <div className="max-w-6xl mx-auto space-y-6">
          <Link href="/degrees" className="inline-flex items-center gap-1 text-sm text-green font-bold hover:underline">
            <span>←</span>
            <span>Back to all degrees</span>
          </Link>
          <DegreeDetailClient payload={payload} />
        </div>
      </main>
    </div>
  );
}
