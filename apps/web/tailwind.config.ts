import type { Config } from 'tailwindcss';

// "Slate" design tokens (Dec 2026 redesign spec). These exact hexes come from
// the spec; components reference them by name (bg-surface, text-ink,
// border-line, bg-accent) — never raw hex. The same values are mirrored as CSS
// variables in app/globals.css; this is the single source of truth.
const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#F8FAFC', // app background
        surface: '#FFFFFF', // panels, cards, tiles
        surface2: '#F1F5F9', // inputs, inactive controls
        ink: '#0F172A', // primary text
        'ink-soft': '#475569', // secondary text
        muted: '#64748B', // muted metadata
        faint: '#94A3B8', // placeholders, empty marks
        line: '#E2E8F0', // 1px borders & dividers
        'line-2': '#E2E8F0',
        accent: '#2563EB',
        'accent-hover': '#1D4ED8',
        'accent-soft': '#EFF6FF', // active / selected tint
        'accent-line': '#2563EB',
        pos: '#F1F5F9',
        // Semantic sets: text / fill / border.
        success: '#15803D',
        'success-soft': '#DCFCE7',
        'success-line': '#86EFAC',
        warn: '#B45309',
        'warn-soft': '#FEF3C7',
        'warn-line': '#FCD34D',
        danger: '#B91C1C',
        'danger-soft': '#FEE2E2',
        'danger-line': '#FCA5A5',
      },
      borderRadius: {
        // One radius everywhere (spec §3). `rounded-full` stays for true circles.
        DEFAULT: '4px',
        sm: '4px',
        md: '4px',
        lg: '4px',
        xl: '4px',
        '2xl': '4px',
      },
      fontFamily: {
        // Inter everywhere (spec §2). next/font wires --font-display in
        // app/layout.tsx; the four names are kept so existing utilities resolve.
        display: ['var(--font-display)', 'system-ui', 'sans-serif'],
        ui: ['var(--font-display)', 'system-ui', 'sans-serif'],
        body: ['var(--font-display)', 'system-ui', 'sans-serif'],
        sans: ['var(--font-display)', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};

export default config;
