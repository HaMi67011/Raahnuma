'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { RESULT_KEY } from '@/lib/assessment';
import { hydrateResult, parseStoredResult } from '@/lib/results';
import type { StoredAssessmentResult } from '@/lib/results';
import type { EngineOutput } from '@raahnuma/engine';
import { Header } from '@/components/layout/Header';

const fitColors = { strong: 'fit-badge-strong', moderate: 'fit-badge-moderate', weak: 'fit-badge-weak' };

export default function ResultsPage() {
  const [result, setResult] = useState<StoredAssessmentResult | null>(null);
  const [engine, setEngine] = useState<EngineOutput | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const stored = await parseStoredResult(localStorage.getItem(RESULT_KEY));
        if (!active) return;
        setResult(stored);
        if (stored) {
          const hydrated = await hydrateResult(stored);
          if (active) setEngine(hydrated);
        }
      } catch {
        if (active) {
          setResult(null);
          setEngine(null);
        }
      } finally {
        if (active) setLoaded(true);
      }
    })();
    return () => { active = false; };
  }, []);

return (
    <div className="min-h-screen bg-bg">
      <Header />
      <main className="container-main py-section">
        {!loaded || (result && !engine) ? <div className="card p-8 text-center" role="status">Loading results…</div> : !result || !engine ? <ResultsEmpty /> : <Results engine={engine} onRetake={() => { localStorage.removeItem(RESULT_KEY); setResult(null); }} />}
      </main>
    </div>
  );
}

function ResultsEmpty() {
  return (
    <div className="card-featured p-8 text-center max-w-2xl mx-auto">
      <h1 className="text-h1 mb-4">No assessment results yet</h1>
      <p className="text-muted mb-8">Complete the assessment to get career matches calculated from your answers.</p>
      <Link href="/assessment" className="btn-primary px-8 py-4">Start Assessment</Link>
    </div>
  );
}

function Results({ engine, onRetake }: { engine: EngineOutput; onRetake: () => void }) {
  return (
    <>
      <div className="disclaimer-strip mb-8"><p className="text-center"><strong>These are suggestions based on your answers, not a verdict.</strong> Confirm all details on official university websites.</p></div>
      {engine.flags.insufficient_data && <div className="info-box info-box-gap mb-6">Some answers were missing. Treat these results as provisional.</div>}
      {engine.flags.straight_lining && <div className="info-box info-box-gap mb-6">Your interest answers were very similar. Consider whether they reflect your preferences carefully.</div>}
      {engine.ranked.length === 0 ? (
        <div className="card-featured p-8 text-center"><h1 className="text-h2 mb-4">Not enough information to rank careers</h1><button className="btn-primary" onClick={onRetake}>Retake assessment</button></div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-section">
          {engine.ranked.slice(0, 3).map((career, index) => (
            <article key={career.career.id} className={`card-featured p-6 ${index === 0 ? 'ring-2 ring-green' : ''}`}>
              <div className="flex items-start justify-between mb-4">
                <div><span className={`fit-badge ${fitColors[career.label]} mb-2 inline-block`}>{career.label === 'strong' ? 'Strong Fit' : career.label === 'moderate' ? 'Moderate Fit' : 'Weak Fit'}</span><h2 className="text-xl font-bold">{career.career.title}</h2></div>
                <div className="text-right"><div className="text-4xl font-bold text-green">{career.fit}%</div><div className="text-sm text-muted">Rank #{index + 1}</div></div>
              </div>
              <p className="text-muted mb-4">{career.career.summary}</p>
              <div className="space-y-3 mb-4">
                {Object.entries(career.byComponent).map(([key, value]) => (
                  <div key={key} className="dimension-bar"><span className="dimension-bar-label capitalize">{key.replace('workstyle', 'work style')}</span><div className="dimension-bar-track"><div className="dimension-bar-fill" style={{ width: `${value || 0}%` }} /></div><span className="text-sm font-medium w-12 text-right">{value === null ? 'N/A' : `${Math.round(value)}%`}</span></div>
                ))}
              </div>
              <div className="info-box info-box-strength mb-3"><div className="font-bold mb-2">Your Strengths</div>{career.strengths.length ? <ul className="space-y-1 text-sm">{career.strengths.map(item => <li key={item}>{career.profile.strength_text[item] || item}</li>)}</ul> : <p className="text-sm">More answers will help identify your strengths.</p>}</div>
              <div className="info-box info-box-gap mb-3"><div className="font-bold mb-2">Gaps to Work On</div>{career.gaps.length ? <ul className="space-y-1 text-sm">{career.gaps.map(item => <li key={item}>{career.profile.gap_text[item] || item}</li>)}</ul> : <p className="text-sm">No significant gaps were identified from these answers.</p>}</div>
              <div className="info-box info-box-next mb-4"><div className="font-bold mb-2">Your Next Steps</div><ul className="space-y-1 text-sm">{career.nextSteps.map(item => <li key={item}>{item}</li>)}</ul></div>
              <div className="info-box mb-4"><div className="font-bold">Eligibility: Check official rules</div><p className="text-sm mt-1">Your academic group was not collected, so direct eligibility cannot be confirmed.</p></div>
              <Link href={`/roadmap?career=${career.career.id}`} className="btn-primary w-full text-center">Plan My Path</Link>
            </article>
          ))}
        </div>
      )}
      <details className="card p-6 mb-8"><summary className="font-bold text-lg cursor-pointer">How this result was made</summary><div className="mt-4 text-sm text-muted space-y-2"><p>Results use the deterministic engine with weighted interests, aptitude, work style, values, and try-out scores.</p><p>AI explanations are not active. No invented fees, deadlines, or admissions claims are shown.</p><p>Engine version: {engine.engine_version}. Review your answers and retake the assessment if your preferences change.</p></div></details>
    </>
  );
}
