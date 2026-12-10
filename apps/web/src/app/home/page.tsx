import { Metadata } from 'next';
import Link from 'next/link';
import { Header } from '@/components/layout/Header';

export const metadata: Metadata = {
  title: 'Raahnuma - Career Guidance for Students in Pakistan',
  description: 'Explore career fits, compare degree options, and build a personalized admissions checklist.'
};

export default function HomePage() {
  return (
    <main className="min-h-screen">
      <Header />

      {/* Hero Section */}
      <section className="py-section-lg bg-gradient-to-b from-green-tint/30 to-bg">
        <div className="container-main">
          <div className="max-w-3xl mx-auto text-center">
            <span className="inline-block px-4 py-1.5 rounded-pill bg-green-tint text-green-dark text-small font-bold mb-6">
              Free • No Login Required • 15 Minutes
            </span>
            <h1 className="text-h1-hero mb-6 text-balance">
              Find careers that fit you.<br />
              <span className="text-green">Build a path to explore next.</span>
            </h1>
            <p className="text-body-lg text-muted mb-8 max-w-2xl mx-auto">
              Take a short assessment. Get career suggestions based on your answers, then explore HEC degree disciplines across every major field, entry tests, and university links. Admissions details must be confirmed on official websites.
            </p>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-4 mb-12">
              <Link href="/assessment" className="btn-primary text-lg px-8 py-4 w-full sm:w-auto">
                Start Free Assessment
              </Link>
              <Link href="/compare" className="btn-secondary text-lg px-8 py-4 w-full sm:w-auto">
                Compare Degrees Side by Side
              </Link>
              <Link href="/degrees" className="btn-secondary text-lg px-8 py-4 w-full sm:w-auto">
                Browse All Degrees & Fields
              </Link>
            </div>

            <p className="text-sm text-muted mb-12">
              No name, phone, school, or CNIC collected. Just your answers.
            </p>

            {/* Try It Panel */}
            <div className="card-featured p-6 md:p-8 animate-fade-in">
              <h2 className="text-h2 mb-4">Try it: Pick a field</h2>
              <div className="flex flex-wrap justify-center gap-3 mb-4" role="group" aria-label="Field picker">
                <Link href="/degrees?field=computing" className="chip chip-on">Computing & AI</Link>
                <Link href="/degrees?field=engineering" className="chip chip-off">Engineering</Link>
                <Link href="/degrees?field=medical_health" className="chip chip-off">Medical & Health</Link>
                <Link href="/degrees?field=natural_sciences" className="chip chip-off">Natural Sciences</Link>
                <Link href="/degrees?field=arts_humanities" className="chip chip-off">Arts & Humanities</Link>
                <Link href="/degrees?field=business" className="chip chip-off">Business & Economics</Link>
                <Link href="/degrees?field=social_sciences" className="chip chip-off">Social Sciences</Link>
                <Link href="/degrees?field=agriculture" className="chip chip-off">Agriculture</Link>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
                <div>
                  <h3 className="font-bold text-ink mb-2">Careers</h3>
                  <ul className="space-y-1 text-muted">
                    <li>Software Engineer</li>
                    <li>Data Scientist</li>
                    <li>Cybersecurity Analyst</li>
                  </ul>
                </div>
                <div>
                  <h3 className="font-bold text-ink mb-2">Degrees</h3>
                  <ul className="space-y-1 text-muted">
                    <li>HEC Fine Arts</li>
                    <li>HEC Nursing</li>
                    <li>HEC Physics</li>
                    <li>HEC Business Administration</li>
                  </ul>
                </div>
                <div>
                  <h3 className="font-bold text-ink mb-2">Entry Tests</h3>
                  <ul className="space-y-1 text-muted">
                    <li>NUST NET</li>
                    <li>FAST Admission Test</li>
                    <li>ECAT</li>
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how" className="py-section-lg container-main">
        <h2 className="text-h2 text-center mb-section">How It Works</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-gap-lg">
          <article className="card-featured p-6 text-center animate-slide-up">
            <div className="w-14 h-14 rounded-card bg-green-tint flex items-center justify-center mx-auto mb-4">
              <svg className="w-7 h-7 text-green" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </div>
            <h3 className="text-xl font-bold mb-2">Discover</h3>
            <p className="text-muted">Explore careers, degrees, and entry tests. Sample facts are clearly marked unverified until an official source is reviewed.</p>
          </article>
          <article className="card-featured p-6 text-center animate-slide-up" style={{ animationDelay: '100ms' }}>
            <div className="w-14 h-14 rounded-card bg-green-tint flex items-center justify-center mx-auto mb-4">
              <svg className="w-7 h-7 text-green" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
              </svg>
            </div>
            <h3 className="text-xl font-bold mb-2">Match / Verify</h3>
            <p className="text-muted">Take the full assessment to find your top 3 careers, or use Verify mode to quickly check one career.</p>
          </article>
          <article className="card-featured p-6 text-center animate-slide-up" style={{ animationDelay: '200ms' }}>
            <div className="w-14 h-14 rounded-card bg-green-tint flex items-center justify-center mx-auto mb-4">
              <svg className="w-7 h-7 text-green" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
              </svg>
            </div>
            <h3 className="text-xl font-bold mb-2">Plan</h3>
            <p className="text-muted">Build a personal checklist and university shortlist, then confirm current admissions details on official websites.</p>
          </article>
        </div>
      </section>

      {/* Explore vs Verify */}
      <section className="py-section-lg bg-surface border-y border-line">
        <div className="container-main">
          <h2 className="text-h2 text-center mb-section">Where Are You Right Now?</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-gap-lg">
            <article className="card-featured p-6 md:p-8">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-12 h-12 rounded-card bg-green-tint flex items-center justify-center flex-shrink-0">
                  <svg className="w-6 h-6 text-green" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                  </svg>
                </div>
                <h3 className="text-xl font-bold">Explore</h3>
              </div>
              <p className="text-muted mb-6">"Which careers fit me?"</p>
              <ul className="space-y-3 text-sm text-muted mb-6">
                <li className="flex items-center gap-2"><span className="w-1.5 h-1.5 rounded-full bg-green"></span> 15-minute assessment</li>
                <li className="flex items-center gap-2"><span className="w-1.5 h-1.5 rounded-full bg-green"></span> Top 3 careers with reasons</li>
                <li className="flex items-center gap-2"><span className="w-1.5 h-1.5 rounded-full bg-green"></span> Strengths, gaps, next steps</li>
                <li className="flex items-center gap-2"><span className="w-1.5 h-1.5 rounded-full bg-green"></span> Personal roadmap</li>
              </ul>
              <Link href="/assessment?mode=explore" className="btn-primary w-full">Start Explore Assessment</Link>
            </article>
            <article className="card-featured p-6 md:p-8">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-12 h-12 rounded-card bg-yellow-tint flex items-center justify-center flex-shrink-0">
                  <svg className="w-6 h-6 text-yellow" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
                <h3 className="text-xl font-bold">Verify</h3>
              </div>
              <p className="text-muted mb-6">"Is this career right for me?"</p>
              <ul className="space-y-3 text-sm text-muted mb-6">
                <li className="flex items-center gap-2"><span className="w-1.5 h-1.5 rounded-full bg-yellow"></span> 2-minute check per career</li>
                <li className="flex items-center gap-2"><span className="w-1.5 h-1.5 rounded-full bg-yellow"></span> 6 statements, live fit card</li>
                <li className="flex items-center gap-2"><span className="w-1.5 h-1.5 rounded-full bg-yellow"></span> What fits, what doesn't yet</li>
                <li className="flex items-center gap-2"><span className="w-1.5 h-1.5 rounded-full bg-yellow"></span> Path to full assessment</li>
              </ul>
              <Link href="/verify" className="btn-verify w-full">Check a Career</Link>
            </article>
          </div>
        </div>
      </section>

      {/* Degree Confusion */}
      <section className="py-section-lg container-main">
        <h2 className="text-h2 text-center mb-4">Confused Between Similar Degrees?</h2>
        <p className="text-muted text-center mb-section max-w-2xl mx-auto">
          Computer Science, Software Engineering, Data Science, Cybersecurity, Computer Engineering, and Robotics are useful selected comparisons. For arts, sciences, medical, and every other HEC discipline, use the full degree catalog.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
          {[
            { title: 'Computer Science', desc: 'Core computing, algorithms, theory', color: 'green' },
            { title: 'Software Engineering', desc: 'Building reliable software systems', color: 'blue' },
            { title: 'Data Science / AI', desc: 'Data analysis, ML, statistics', color: 'amber' },
            { title: 'Cybersecurity', desc: 'Protecting systems and data', color: 'coral' },
            { title: 'Computer Engineering', desc: 'Hardware + software integration', color: 'blue' },
            { title: 'Robotics / IoT', desc: 'Code controlling physical devices', color: 'green' },
          ].map((deg) => (
            <article key={deg.title} className="card p-5 hover:shadow-card-featured transition-shadow">
              <h3 className="font-bold text-lg mb-1">{deg.title}</h3>
              <p className="text-sm text-muted">{deg.desc}</p>
            </article>
          ))}
        </div>
        <div className="text-center">
          <Link href="/compare" className="btn-secondary inline-flex items-center gap-2">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
            </svg>
            Compare Degrees Side by Side
          </Link>
        </div>
      </section>

      {/* Trust Band */}
      <section className="py-section bg-green-dark text-white">
        <div className="container-main">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
            <div>
              <h2 className="text-h2 mb-4">Sample facts are marked. Official confirmation comes first.</h2>
              <ul className="space-y-3 text-sm opacity-90">
                <li className="flex items-center gap-2"><svg className="w-5 h-5 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" /></svg>Bundled admissions facts remain unverified until officially reviewed</li>
                <li className="flex items-center gap-2"><svg className="w-5 h-5 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" /></svg>Unverified facts show [date to be verified] and UNVERIFIED badge</li>
                <li className="flex items-center gap-2"><svg className="w-5 h-5 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" /></svg>AI explanations are inactive; no AI-generated admissions facts are presented</li>
                <li className="flex items-center gap-2"><svg className="w-5 h-5 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" /></svg>Report an error on any fact page</li>
              </ul>
            </div>
            <div className="bg-green/20 border border-green/30 rounded-card p-5">
              <div className="flex items-center gap-2 mb-3">
                <span className="trust-badge trust-badge-unverified text-xs">SAMPLE · UNVERIFIED</span>
              </div>
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <dt className="opacity-70">NUST BS Computer Science Fee</dt>
                  <dd className="font-medium">Not verified — check the official admissions page</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="opacity-70">Last verified</dt>
                  <dd className="font-medium">[date to be verified]</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="opacity-70">Source</dt>
                  <dd className="font-medium">Official source not yet linked</dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-section bg-surface border-t border-line">
        <div className="container-main">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-8 mb-8">
            <div>
              <h3 className="font-bold mb-3">Raahnuma</h3>
              <p className="text-sm text-muted">Exploratory career guidance for students in Pakistan. Sample data is marked unverified.</p>
            </div>
            <nav>
              <h3 className="font-bold mb-3">Explore</h3>
              <ul className="space-y-2 text-sm text-muted">
                <li><Link href="/assessment" className="hover:text-green transition-colors">Take Assessment</Link></li>
                <li><Link href="/verify" className="hover:text-green transition-colors">Verify a Career</Link></li>
                <li><Link href="/degrees" className="hover:text-green transition-colors">All Degrees & Fields</Link></li>
                <li><Link href="/compare" className="hover:text-green transition-colors">Compare Degrees</Link></li>
                <li><Link href="/roadmap" className="hover:text-green transition-colors">Plan Your Path</Link></li>
              </ul>
            </nav>
            <nav>
              <h3 className="font-bold mb-3">Data</h3>
              <ul className="space-y-2 text-sm text-muted">
                <li><Link href="/roadmap" className="hover:text-green transition-colors">Official Admissions Links</Link></li>
              </ul>
            </nav>
            <nav>
              <h3 className="font-bold mb-3">Legal</h3>
              <ul className="space-y-2 text-sm text-muted">
                <li><Link href="/privacy" className="hover:text-green transition-colors">Privacy</Link></li>
                <li><Link href="/terms" className="hover:text-green transition-colors">Terms</Link></li>
                <li><Link href="/report-error" className="hover:text-green transition-colors">Report an Error</Link></li>
              </ul>
            </nav>
          </div>
          <div className="disclaimer-strip text-center">
            <p className="text-xs">
              Raahnuma provides guidance based on your assessment answers. Results are suggestions, not verdicts.
              Confirm all details — fees, deadlines, eligibility, merit — on official university websites.
            </p>
          </div>
        </div>
      </footer>
    </main>
  );
}