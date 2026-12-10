'use client';

import Link from 'next/link';
import { useAuth } from '@/components/auth/AuthProvider';

export function Header() {
  const { user, profile, signOut, loading, configured } = useAuth();

  return (
    <header className="border-b border-line bg-surface/80 backdrop-blur-sm sticky top-0 z-50">
      <div className="container-main flex items-center justify-between h-16">
        <Link href="/home" className="flex items-center gap-2" aria-label="Raahnuma Home">
          <div className="w-10 h-10 rounded-control bg-green flex items-center justify-center">
            <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 18.657A8 8 0 016.343 7.343S7 9 9 10c0-2 .5-5 2.986-7C14 2 16.09 5.777 17.656 7.343A7.975 7.975 0 0120 13a7.975 7.975 0 01-2.343 5.657z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
          </div>
          <span className="text-h2 font-bold text-ink hidden sm:block">Raahnuma</span>
        </Link>

        <nav className="flex items-center gap-2 sm:gap-3">
          <Link href="/assessment" className="btn-secondary text-sm">
            Career Quiz
          </Link>
          <Link href="/degrees" className="btn-secondary text-sm">
            Degrees
          </Link>
          <Link href="/admissions" className="btn-secondary text-sm">
            Admissions
          </Link>
          {loading ? (
            <div className="h-8 w-20 animate-pulse bg-line rounded-control" />
          ) : user ? (
            <>
              <Link href="/results" className="btn-secondary text-sm">
                My Results
              </Link>
              <Link href="/roadmap" className="btn-primary text-sm">
                My Roadmap
              </Link>
              <div className="flex items-center gap-3 pl-3 border-l border-line">
                <div className="text-sm text-ink">
                  {profile?.full_name || user.email}
                </div>
                <button
                  onClick={() => signOut()}
                  className="btn-secondary text-sm"
                >
                  Sign out
                </button>
              </div>
            </>
          ) : (
            <>
              <Link href="/roadmap" className="btn-secondary text-sm hidden md:inline-flex">
                Roadmap
              </Link>
              <Link href="/login" className="btn-secondary text-sm">
                Sign in
              </Link>
              <Link href="/register" className="btn-primary text-sm">
                Sign up
              </Link>
              {!configured && <span className="text-xs text-muted hidden lg:inline">Local mode</span>}
            </>
          )}
        </nav>
      </div>
    </header>
  );
}