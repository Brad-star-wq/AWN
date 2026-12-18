import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import { RegisterSW } from '@/components/pwa/register-sw';

// Slate type (spec §2): Inter carries everything, with tabular numerals on
// figures. The CSS var stays `--font-display` so existing `font-display`
// utilities keep resolving.
const display = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-display',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'AWN Resale',
  description: 'Store-credit & buy-outright back office.',
  applicationName: 'AWN Resale',
  // Next auto-links /manifest.webmanifest from app/manifest.ts; naming it here is
  // explicit and harmless.
  manifest: '/manifest.webmanifest',
  // Generated PNG icons (see app/pwa/*). `apple` drives the iOS home-screen icon.
  icons: {
    icon: [
      { url: '/pwa/icon-192', sizes: '192x192', type: 'image/png' },
      { url: '/pwa/icon-512', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/pwa/apple-icon', sizes: '180x180', type: 'image/png' }],
  },
  // iOS full-screen + custom title. Emits apple-mobile-web-app-capable=yes,
  // apple-mobile-web-app-title, and apple-mobile-web-app-status-bar-style.
  appleWebApp: {
    capable: true,
    title: 'AWN Resale',
    statusBarStyle: 'default',
  },
};

// themeColor lives on the viewport export — the surface token, matching the
// white top bar of the shell.
export const viewport: Viewport = {
  themeColor: '#FFFFFF',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={display.variable}>
      <body>
        {children}
        <RegisterSW />
      </body>
    </html>
  );
}
