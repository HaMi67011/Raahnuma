import type { Metadata } from 'next';
import { Inter, Noto_Naskh_Arabic } from 'next/font/google';
import './globals.css';
import { AuthProvider } from '@/components/auth/AuthProvider';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
  weight: ['400', '500', '600', '700', '800'],
});

const notoNaskh = Noto_Naskh_Arabic({
  subsets: ['arabic'],
  variable: '--font-urdu',
  display: 'swap',
  weight: ['500', '700'],
});

export const metadata: Metadata = {
  title: 'Raahnuma - Career Guidance for Students in Pakistan',
  description: 'Explore careers, check your fit, compare degree options, and build a personalized admissions checklist.',
  keywords: ['career guidance', 'Pakistan', 'students', 'FSc', 'university admissions', 'career assessment'],
  authors: [{ name: 'Raahnuma' }],
  openGraph: {
    title: 'Raahnuma - Career Guidance for Students in Pakistan',
    description: 'Explore career fits and plan your next steps with clear verification reminders.',
    type: 'website',
    locale: 'en_PK',
    siteName: 'Raahnuma',
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${inter.variable} ${notoNaskh.variable}`} suppressHydrationWarning>
      <head>
        <link rel="manifest" href="/manifest.json" />
        <meta name="theme-color" content="#0A6B4B" />
      </head>
      <body className="bg-bg text-ink antialiased">
        <AuthProvider>
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}