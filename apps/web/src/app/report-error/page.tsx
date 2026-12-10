'use client';

import { useState } from 'react';
import Link from 'next/link';

export default function ReportErrorPage() {
  const [status, setStatus] = useState<'idle' | 'sending' | 'saved' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setStatus('sending');
    setErrorMessage('');
    try {
      const response = await fetch('/api/report-error', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entityType: form.get('entityType'),
          entityId: form.get('entityId'),
          field: form.get('field') || undefined,
          message: form.get('message'),
        }),
      });
      if (!response.ok) {
        setErrorMessage(response.status === 413
          ? 'This report is too large to save on this device. Please shorten it and try again.'
          : 'Unable to save the report. Please try again.');
        setStatus('error');
        return;
      }
      setMessage('Report saved on this device. Please also contact the university or data maintainer for time-sensitive corrections.');
      setStatus('saved');
    } catch {
      setErrorMessage('Unable to save the report. Please try again.');
      setStatus('error');
    }
  }

  return (
    <div className="min-h-screen bg-bg">
      <header className="border-b border-line bg-surface"><div className="container-main flex items-center justify-between h-16"><Link href="/" className="text-h2 font-bold text-green">Raahnuma</Link><Link href="/roadmap" className="btn-secondary text-sm">Back to Roadmap</Link></div></header>
      <main className="container-main py-section">
        <div className="max-w-2xl mx-auto card-featured p-6 md:p-8">
          <h1 className="text-h1 mb-4">Report a Data Issue</h1>
          <p className="text-muted mb-6">Flag a fee, deadline, eligibility rule, or other content that needs review. Do not include passwords, CNIC numbers, or other sensitive personal information.</p>
          {status === 'saved' ? <div className="info-box info-box-strength" role="status"><p>{message}</p></div> : (
            <form onSubmit={submit} className="space-y-4">
              <label className="block text-sm font-medium">Content type<input name="entityType" required className="form-input" placeholder="e.g. university, entry test, career" /></label>
              <label className="block text-sm font-medium">Page or record identifier<input name="entityId" required className="form-input" placeholder="e.g. NUST NET or a page URL" /></label>
              <label className="block text-sm font-medium">Field (optional)<input name="field" className="form-input" placeholder="e.g. deadline or fee" /></label>
              <label className="block text-sm font-medium">What needs correcting?<textarea name="message" required maxLength={1000} rows={5} className="form-input" placeholder="Describe the issue and, if available, include an official source URL." /></label>
              {status === 'error' && <p className="text-coral" role="alert">{errorMessage}</p>}
              <button className="btn-primary" disabled={status === 'sending'}>{status === 'sending' ? 'Saving…' : 'Save Report Locally'}</button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
