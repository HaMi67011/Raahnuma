'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { getAssessmentQuestions, PROGRESS_KEY, RESULT_KEY } from '@/lib/assessment';
import { assessmentQuestions, type AssessmentQuestion } from '@raahnuma/content';
import { Header } from '@/components/layout/Header';

const SECTIONS = [
  { id: 'interests', label: 'Interests', prefix: 'INT-' },
  { id: 'aptitude', label: 'Aptitude', prefix: 'APT-' },
  { id: 'workstyle', label: 'Work Style', prefix: 'WS-' },
  { id: 'values', label: 'Values', prefix: 'VAL-' },
  { id: 'tryout', label: 'Try-out', prefix: 'TRY-' },
] as const;

export default function AssessmentPage() {
  return (
    <Suspense fallback={<AssessmentLoading />}>
      <AssessmentContent />
    </Suspense>
  );
}

function AssessmentLoading() {
  return (
    <div className="min-h-screen bg-bg">
      <Header />
      <main className="container-assessment py-section">
        <div className="card-featured p-8 text-center" role="status">Loading assessment…</div>
      </main>
    </div>
  );
}

function AssessmentContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [questions, setQuestions] = useState<AssessmentQuestion[]>([]);
  const [mode, setMode] = useState<'explore' | 'verify'>(searchParams.get('mode') === 'verify' ? 'verify' : 'explore');
  const [verifyCareerId, setVerifyCareerId] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [questionIndex, setQuestionIndex] = useState(0);
  const [restored, setRestored] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const restore = useCallback(async () => {
    setQuestions(await getAssessmentQuestions());
    try {
      const saved = localStorage.getItem(PROGRESS_KEY);
      if (saved) {
        const data = JSON.parse(saved);
        if (data.mode === mode && data.answers && typeof data.answers === 'object' && !Array.isArray(data.answers)) {
          setAnswers(data.answers);
          setVerifyCareerId(data.verifyCareerId || '');
          setQuestionIndex(Math.max(0, Math.min(Number(data.questionIndex) || 0, assessmentQuestions.length - 1)));
        }
      }
    } catch {
      localStorage.removeItem(PROGRESS_KEY);
    } finally {
      setRestored(true);
    }
  }, [mode]);

  useEffect(() => { void restore(); }, [restore]);

  useEffect(() => {
    if (!restored || questions.length === 0) return;
    localStorage.setItem(PROGRESS_KEY, JSON.stringify({ mode, verifyCareerId, answers, questionIndex }));
  }, [restored, questions.length, mode, verifyCareerId, answers, questionIndex]);

  const sectionIndex = SECTIONS.findIndex(section => questions[questionIndex]?.id.startsWith(section.prefix));
  const section = SECTIONS[Math.max(0, sectionIndex)];
  const question = questions[questionIndex];
  const sectionQuestions = questions.filter(item => item.id.startsWith(section.prefix));
  const positionInSection = sectionQuestions.findIndex(item => item.id === question?.id) + 1;
  const progress = questions.length ? Math.round((questionIndex / questions.length) * 100) : 0;
  const answered = question ? answers[question.id] !== undefined : false;

  function selectMode(nextMode: 'explore' | 'verify') {
    setMode(nextMode);
    setAnswers({});
    setVerifyCareerId('');
    setQuestionIndex(0);
    setError('');
  }

  async function finish() {
    if (mode === 'verify' && !verifyCareerId) {
      setError('Choose a career to verify before finishing.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const response = await fetch('/api/assessment/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, verifyCareerId: verifyCareerId || undefined, answers }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to submit assessment.');
      localStorage.setItem(RESULT_KEY, JSON.stringify({ sessionId: data.sessionId, mode, engineResult: data.engineResult }));
      localStorage.removeItem(PROGRESS_KEY);
      router.push('/results');
    } catch (submissionError) {
      setError(submissionError instanceof Error ? submissionError.message : 'Unable to submit assessment.');
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-bg">
      <Header />
      <main className="container-assessment py-section">
        <div className="card p-4 mb-6">
          <div className="flex flex-wrap gap-3" role="group" aria-label="Assessment mode">
            <button className={`chip ${mode === 'explore' ? 'chip-on' : 'chip-off'}`} onClick={() => selectMode('explore')} aria-pressed={mode === 'explore'}>Explore: Find careers for me</button>
            <button className={`chip ${mode === 'verify' ? 'chip-on' : 'chip-off'}`} onClick={() => selectMode('verify')} aria-pressed={mode === 'verify'}>Verify: Check a specific career</button>
          </div>
          {mode === 'verify' && (
            <label className="block mt-4 text-sm font-medium text-muted">
              Choose a career to verify
              <select value={verifyCareerId} onChange={event => setVerifyCareerId(event.target.value)} className="mt-2 block w-full md:w-1/2 px-4 py-2 border-2 border-line rounded-control bg-surface text-ink">
                <option value="">Select a career</option>
                <option value="software_engineer">Software Engineer</option>
                <option value="data_scientist">Data Scientist</option>
                <option value="cybersecurity_analyst">Cybersecurity Analyst</option>
                <option value="embedded_iot_robotics">Embedded / IoT Engineer</option>
              </select>
            </label>
          )}
        </div>

        {!question ? (
          <div className="card-featured p-8 text-center" role="status">Loading assessment…</div>
        ) : (
          <>
            <div className="card p-4 mb-6" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label="Assessment progress">
              <div className="flex items-center justify-between mb-2 text-small font-bold">
                <span>Section {sectionIndex + 1} of {SECTIONS.length}: {section.label}</span>
                <span>Question {questionIndex + 1} of {questions.length}</span>
              </div>
              <div className="progress-bar"><div className="progress-fill" style={{ width: `${progress}%` }} /></div>
            </div>

            <div className="flex flex-wrap gap-2 mb-6" aria-label="Assessment sections">
              {SECTIONS.map((item, index) => {
                const firstIndex = questions.findIndex(q => q.id.startsWith(item.prefix));
                return (
                  <button key={item.id} className={`chip ${index === sectionIndex ? 'chip-on' : 'chip-off'} text-sm`} disabled={firstIndex > questionIndex} onClick={() => setQuestionIndex(firstIndex)}>
                    {index + 1}. {item.label}
                  </button>
                );
              })}
            </div>

            <article className="card-featured p-6 md:p-8">
              <p className="text-small text-muted mb-3">{section.label} · Question {positionInSection} of {sectionQuestions.length}</p>
              <h1 className="text-h2 mb-6 whitespace-pre-line">{question.prompt}</h1>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" role="radiogroup" aria-label={question.prompt}>
                {question.options.map((option, index) => {
                  const selected = answers[question.id] === String(index + 1);
                  return (
                    <button key={option} className={`option-row ${selected ? 'option-row-selected' : ''}`} onClick={() => setAnswers(previous => ({ ...previous, [question.id]: String(index + 1) }))} role="radio" aria-checked={selected}>
                      <span className="font-medium">{index + 1}</span><span>{option}</span>
                    </button>
                  );
                })}
              </div>
              {error && <p className="mt-4 text-coral font-medium" role="alert">{error}</p>}
              <div className="flex justify-between mt-8 pt-6 border-t border-line">
                <button className="btn-secondary" disabled={questionIndex === 0 || submitting} onClick={() => setQuestionIndex(index => index - 1)}>Back</button>
                <button className="btn-primary" disabled={!answered || submitting} onClick={() => questionIndex === questions.length - 1 ? void finish() : setQuestionIndex(index => index + 1)}>
                  {submitting ? 'Preparing results…' : questionIndex === questions.length - 1 ? 'Finish' : 'Next'}
                </button>
              </div>
            </article>
          </>
        )}
      </main>
    </div>
  );
}
