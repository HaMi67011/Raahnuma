import Link from 'next/link';

export default function TermsPage() {
  return (
    <main className="container-main py-section max-w-3xl">
      <h1 className="text-h1 mb-6">Terms</h1>
      <div className="card space-y-4 text-muted">
        <p>Raahnuma provides exploratory guidance, not an educational or employment verdict. Scores are suggestions based on self-reported answers and bundled sample content.</p>
        <p>Admissions data is explicitly marked unverified until checked against official university sources. Always confirm fees, deadlines, eligibility, merit rules, and program availability directly with the institution.</p>
        <p>Do not rely on this application as the sole basis for an academic or career decision. The bundled content is a demonstration dataset and has not been professionally reviewed.</p>
        <Link href="/" className="btn-secondary inline-block">Back to home</Link>
      </div>
    </main>
  );
}
