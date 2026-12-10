import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="min-h-screen bg-bg flex items-center justify-center px-4 py-16">
      <div className="card-featured w-full max-w-lg p-8 text-center">
        <p className="text-sm font-semibold uppercase tracking-wide text-green">404</p>
        <h1 className="text-h1 font-bold text-ink mt-3">Page not found</h1>
        <p className="text-muted mt-3">
          The page you requested does not exist or may have moved.
        </p>
        <Link href="/" className="btn-primary inline-flex mt-8">
          Return home
        </Link>
      </div>
    </main>
  );
}
