/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/**/*.{js,ts,jsx,tsx,mdx}',
    '../../packages/ui/src/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        bg: '#F7F8F4',
        surface: '#FFFFFF',
        ink: '#10231C',
        muted: '#4A5F57',
        line: '#DDE3DC',
        track: '#E3E8E1',
        green: {
          DEFAULT: '#0A6B4B',
          dark: '#07503A',
          tint: '#E3F2EA',
        },
        yellow: {
          DEFAULT: '#F2B632',
          tint: '#FDF3D6',
          ink: '#5C3F00',
        },
        blue: {
          DEFAULT: '#1F5FAD',
          tint: '#E4EEF9',
        },
        coral: {
          DEFAULT: '#B4452B',
          tint: '#FBEDE8',
          ink: '#8A2E16',
        },
        amber: '#D69A12',
      },
      fontFamily: {
        sans: ['Plus Jakarta Sans', 'system-ui', 'sans-serif'],
        urdu: ['Noto Naskh Arabic', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Monaco', 'Consolas', 'monospace'],
      },
      fontSize: {
        'h1': ['clamp(28px, 4vw, 40px)', { lineHeight: '1.1', letterSpacing: '-0.02em', fontWeight: '800' }],
        'h1-hero': ['clamp(32px, 5vw, 56px)', { lineHeight: '1.1', letterSpacing: '-0.02em', fontWeight: '800' }],
        'h2': ['clamp(20px, 2.5vw, 38px)', { lineHeight: '1.2', fontWeight: '800' }],
        'body': ['15px', { lineHeight: '1.7' }],
        'body-lg': ['17px', { lineHeight: '1.7' }],
        'small': ['12px', { lineHeight: '1.5', fontWeight: '700', letterSpacing: '0.06em', textTransform: 'uppercase' }],
        'small-lg': ['14px', { lineHeight: '1.5', fontWeight: '700', letterSpacing: '0.06em', textTransform: 'uppercase' }],
      },
      borderRadius: {
        'pill': '999px',
        'control': '12px',
        'control-lg': '14px',
        'card': '18px',
        'card-lg': '22px',
      },
      boxShadow: {
        'card': '0 10px 28px rgba(16,35,28,0.06)',
        'card-featured': '0 12px 32px rgba(16,35,28,0.08)',
      },
      maxWidth: {
        'content': '1160px',
        'assessment': '820px',
      },
      spacing: {
        'gutter': '24px',
        'gap': '20px',
        'gap-lg': '24px',
        'section': '56px',
        'section-lg': '72px',
      },
      minHeight: {
        'touch': '44px',
      },
      transitionDuration: {
        'fast': '150ms',
      },
      transitionTimingFunction: {
        'default': 'ease-out',
      },
    },
  },
  plugins: [],
}