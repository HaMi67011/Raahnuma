import Link from 'next/link';

export default function PrivacyPage() {
  return (
    <main className="container-main py-section max-w-3xl">
      <h1 className="text-h1 mb-6">Privacy</h1>
      <div className="card space-y-4 text-muted">
        <p>Assessment answers, progress, results, roadmap choices, and error reports are stored in your browser on this device. This local version does not send assessment answers to an AI provider or a shared database.</p>
        <p>Clearing site data removes this information. A shared account or reporting service has not been configured, so do not use this application for sensitive personal records.</p>
        <p>The local error-report cookie is limited to 30 days and contains only the report you submit. Avoid names, CNIC numbers, passwords, and other sensitive information.</p>
        <p>If cloud features are enabled later, their providers and data flows must be documented here before personal data is collected.</p>
        <Link href="/" className="btn-secondary inline-block">Back to home</Link>
      </div>
    </main>
  );
}
