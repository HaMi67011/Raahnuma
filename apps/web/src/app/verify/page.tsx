'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { seedCareers, verifyStatements } from '@raahnuma/content';
import type { VerifyResult } from '@raahnuma/engine';
import { Header } from '@/components/layout/Header';

const scale = [
  { value: 0, label: 'Not me' },
  { value: 33, label: 'A little' },
  { value: 67, label: 'Mostly' },
  { value: 100, label: 'Very me' },
] as const;

export default function VerifyPage() {
  const [selectedCareer, setSelectedCareer] = useState('software_engineer');
  const [answers, setAnswers] = useState<Record<number, 0 | 33 | 67 | 100>>({});
  const [result, setResult] = useState<VerifyResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const career = seedCareers.find(item => item.id === selectedCareer)!;
  const statements = verifyStatements[selectedCareer];

  useEffect(() => {
    const entries = Object.entries(answers);
    if (entries.length === 0) { setResult(null); return; }
    let active = true;
    setLoading(true);
    const timer = window.setTimeout(() => {
      void fetch('/api/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ careerId: selectedCareer, answers }),
      }).then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Unable to calculate fit.');
        if (active) setResult(data as VerifyResult);
      }).catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : 'Unable to calculate fit.'); })
        .finally(() => { if (active) setLoading(false); });
    }, 150);
    return () => { active = false; window.clearTimeout(timer); };
  }, [answers, selectedCareer]);

  function chooseCareer(id: string) {
    setSelectedCareer(id);
    setAnswers({});
    setResult(null);
    setError('');
  }

  const answeredCount = Object.keys(answers).length;
  return (
    <div className="min-h-screen bg-bg">
      <Header />

      <main className="container-main py-section">
        <h1 className="text-h1 text-center mb-2">Verify a Career</h1>
        <p className="text-muted text-center mb-8">Quick 2-minute check: rate 6 statements and see how well you fit.</p>
        <div className="card-featured p-6 mb-8">
          <div className="flex flex-wrap gap-3 mb-4" role="group" aria-label="Choose career to verify">
            {seedCareers.map(item => <button key={item.id} onClick={() => chooseCareer(item.id)} className={`chip ${selectedCareer === item.id ? 'chip-on' : 'chip-off'} text-sm`} aria-pressed={selectedCareer === item.id}>{item.title}</button>)}
          </div>
          <p className="text-muted text-sm">{career.summary}</p>
        </div>

        <div className="grid lg:grid-cols-[1fr_380px] gap-8 items-start">
          <div className="card-featured p-6">
            <h2 className="text-h2 mb-4">Rate Each Statement</h2>
            <p className="text-muted mb-6">How true is this for you?</p>
            <div className="space-y-6">
              {statements.map(statement => (
                <div key={statement.n} className="space-y-3">
                  <div className="flex items-center gap-2"><span className="text-xs font-bold text-green bg-green-tint px-2 py-0.5 rounded-pill">{statement.dimension}</span><p className="font-medium">{statement.text_en}</p></div>
                  <div className="grid grid-cols-4 gap-3" role="radiogroup" aria-label={statement.text_en}>
                    {scale.map(option => <button key={option.value} onClick={() => setAnswers(previous => ({ ...previous, [statement.n]: option.value }))} className={`option-row ${answers[statement.n] === option.value ? 'option-row-selected' : ''} py-3`} role="radio" aria-checked={answers[statement.n] === option.value} aria-label={option.label}><span className="block text-center font-medium text-sm">{option.label}</span></button>)}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <aside className="card-featured p-6 lg:sticky lg:top-24" aria-live="polite">
            <div className="flex items-center justify-between mb-4"><h2 className="text-xl font-bold">Live Fit Card</h2><span className={`fit-badge ${result?.label === 'strong' ? 'fit-badge-strong' : result?.label === 'moderate' ? 'fit-badge-moderate' : 'fit-badge-weak'}`}>{loading ? 'Calculating…' : result && !result.provisional ? `${result.label[0].toUpperCase()}${result.label.slice(1)} Fit` : 'Provisional'}</span></div>
            <div className="text-5xl font-bold text-center text-green mb-2">{result?.overall ?? 0}%</div>
            <p className="text-center text-sm text-muted mb-4">{answeredCount} of {statements.length} answered</p>
            {error && <p className="text-coral mb-4" role="alert">{error}</p>}
            <div className="space-y-3 mb-4">{result?.areas.map(area => <div key={area.area} className="dimension-bar"><span className="dimension-bar-label">{area.area}</span><div className="dimension-bar-track"><div className="dimension-bar-fill" style={{ width: `${area.score}%` }} /></div><span className="text-sm font-medium w-10 text-right">{area.score}%</span></div>)}</div>
            {result && result.strengths.length > 0 && <div className="info-box info-box-strength mb-3"><div className="font-bold mb-2">What Fits</div><ul className="space-y-1 text-sm">{result.strengths.map(item => <li key={item}>{item}</li>)}</ul></div>}
            {result && result.gaps.length > 0 && <div className="info-box info-box-gap mb-3"><div className="font-bold mb-2">What Does Not Yet</div><ul className="space-y-1 text-sm">{result.gaps.map(item => <li key={item}>{item}</li>)}</ul></div>}
            {result && <div className="info-box mb-4"><div className="font-bold">{result.verdict}</div><p className="text-sm mt-1">This self-reported check cannot measure ability. Take the full assessment for a stronger signal.</p></div>}
            <Link href={`/roadmap?career=${career.id}`} className="btn-secondary w-full text-center">See Path to This Career</Link>
          </aside>
        </div>
        <div className="disclaimer-strip mt-6"><p className="text-center"><strong>Honesty notice:</strong> This quick check is self-reported and cannot measure ability.</p></div>
      </main>
    </div>
  );
}
