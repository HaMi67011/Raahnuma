'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/components/auth/AuthProvider';
import { createClient } from '@/lib/supabase/client';

interface StoredResult {
  id: string;
  created_at: string;
  ranked: Array<{
    career_id: string;
    fit: number;
    label: 'strong' | 'moderate' | 'weak';
    career: {
      id: string;
      title: string;
      summary: string;
    };
    strengths: string[];
    gaps: string[];
  }>;
  top3: string[];
  shortlist: string[];
  flags: Record<string, unknown>;
  disclaimers: string[];
  engine_version: string;
  session_id: string;
}

const fitColors = { strong: 'fit-badge-strong', moderate: 'fit-badge-moderate', weak: 'fit-badge-weak' };
const fitLabels = { strong: 'Strong Fit', moderate: 'Moderate Fit', weak: 'Weak Fit' };

export default function DashboardPage() {
  const { user, profile, loading: authLoading, refresh } = useAuth();
  const [results, setResults] = useState<StoredResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (user) {
      fetchResults();
    }
  }, [user, refresh]);

  const fetchResults = async () => {
    const supabase = createClient();
    const { data, error: err } = await supabase
      .from('engine_results')
      .select(`
        id,
        created_at,
        ranked,
        top3,
        shortlist,
        flags,
        disclaimers,
        engine_version,
        session_id
      `)
      .order('created_at', { ascending: false })
      .limit(20);

    if (err) {
      setError(err.message);
    } else {
      setResults(data || []);
    }
    setLoading(false);
  };

  if (authLoading || loading) {
    return (
      <div className="min-h-screen bg-bg flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-4 border-green border-t-transparent" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-bg flex items-center justify-center py-12">
        <div className="card-featured p-8 text-center max-w-md">
          <h1 className="text-h1 mb-4">Please sign in</h1>
          <p className="text-muted mb-6">You need to be signed in to view your dashboard.</p>
          <Link href="/login?callbackUrl=/dashboard" className="btn-primary inline-block">
            Sign in
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bg">
      <header className="border-b border-line bg-surface/80 backdrop-blur-sm sticky top-0 z-50">
        <div className="container-main flex items-center justify-between h-16">
          <Link href="/" className="flex items-center gap-2" aria-label="Raahnuma Home">
            <div className="w-10 h-10 rounded-control bg-green flex items-center justify-center">
              <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 18.657A8 8 0 016.343 7.343S7 9 9 10c0-2 .5-5 2.986-7C14 2 16.09 5.777 17.656 7.343A7.975 7.975 0 0120 13a7.975 7.975 0 01-2.343 5.657z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
            </div>
            <span className="text-h2 font-bold text-ink hidden sm:block">Raahnuma</span>
          </Link>
          <nav className="flex items-center gap-3">
            <Link href="/dashboard" className="btn-primary text-sm">Dashboard</Link>
            <Link href="/roadmap" className="btn-secondary text-sm">My Roadmap</Link>
            <div className="flex items-center gap-3 pl-3 border-l border-line">
              <div className="text-sm text-ink">{profile?.full_name || user.email}</div>
              <button className="btn-secondary text-sm" onClick={() => refresh()}>Refresh</button>
            </div>
          </nav>
        </div>
      </header>

      <main className="container-main py-section">
        <div className="flex flex-col md:flex-row gap-8 mb-section">
          <div className="md:w-1/3">
            <div className="card-featured p-6">
              <h2 className="text-h2 mb-4">Your Profile</h2>
              <div className="space-y-3 text-sm">
                <div><strong>Name:</strong> {profile?.full_name || 'Not set'}</div>
                <div><strong>Email:</strong> {user.email}</div>
                <div><strong>FSc Group:</strong> {profile?.fsc_group || 'Not set'}</div>
                <div><strong>Matric:</strong> {profile?.matric_marks ? `${profile.matric_marks}/${profile.matric_total} (${profile.matric_year})` : 'Not set'}</div>
                <div><strong>FSc:</strong> {profile?.fsc_marks ? `${profile.fsc_marks}/${profile.fsc_total} (${profile.fsc_year})` : 'Not set'}</div>
                <div><strong>Domicile:</strong> {profile?.domicile || 'Not set'}</div>
                <div><strong>City:</strong> {profile?.city || 'Not set'}</div>
              </div>
              <Link href="/profile/edit" className="btn-secondary mt-4 inline-block">Edit Profile</Link>
            </div>
          </div>

          <div className="md:w-2/3">
            <div className="flex items-center justify-between mb-6">
              <h1 className="text-h1">Your Assessment History</h1>
              <Link href="/assessment" className="btn-primary">
                New Assessment
              </Link>
            </div>

            {error && (
              <div className="info-box info-box-gap mb-6" role="alert">
                <p className="text-sm">{error}</p>
              </div>
            )}

            {results.length === 0 ? (
              <div className="card-featured p-8 text-center">
                <svg className="w-16 h-16 mx-auto text-line mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
                </svg>
                <h2 className="text-h2 mb-2">No assessments yet</h2>
                <p className="text-muted mb-6">Complete your first assessment to see your career matches here.</p>
                <Link href="/assessment" className="btn-primary inline-block">Start Assessment</Link>
              </div>
            ) : (
              <div className="space-y-4">
                {results.map((result) => (
                  <article key={result.id} className="card-featured p-6">
                    <div className="flex items-start justify-between mb-4">
                      <div>
                        <span className="text-sm text-muted mb-1 block">
                          {new Date(result.created_at).toLocaleDateString('en-PK', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                        </span>
                        <h3 className="text-h2 font-bold">Assessment Results</h3>
                      </div>
                      <Link href={`/results?sessionId=${result.id}`} className="btn-secondary">
                        View Details
                      </Link>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      {(result.ranked || []).slice(0, 3).map((career) => (
                        <div key={career.career_id} className="bg-surface p-4 rounded-control border border-line">
                          <div className="flex items-center justify-between mb-2">
                            <span className={`fit-badge ${fitColors[career.label]}`}>{fitLabels[career.label]}</span>
                            <span className="text-2xl font-bold text-green">{career.fit}%</span>
                          </div>
                          <h4 className="font-bold text-ink mb-1">{career.career?.title || 'Career'}</h4>
                          <p className="text-sm text-muted line-clamp-2">{career.career?.summary || 'No description available'}</p>
                          <div className="mt-3 space-y-1 text-xs">
                            <div><strong>Top strength:</strong> {career.strengths[0] || 'N/A'}</div>
                            <div><strong>Main gap:</strong> {career.gaps[0] || 'N/A'}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}