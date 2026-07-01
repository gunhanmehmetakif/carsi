import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Inter } from 'next/font/google';
import './globals.css';
import { Providers } from '@/lib/providers';

/**
 * Kök layout — FRONTEND.md §3, §4.10.
 *
 * - Inter (next/font/google) — display + body (Geist kurulu değil; fallback Inter)
 * - <html suppressHydrationWarning> — ThemeProvider data-theme attribute'u client'ta set eder
 * - <Providers> — QueryClient + Tema + Socket + Tooltip + AuthBootstrap + Toaster
 * - PWA: manifest link + theme-color meta
 */

/**
 * Inter — body + display (Geist kurulu değil; Inter her iki rol için).
 * variable: '--font-body' → globals.css'teki :root'un üzerine yazar
 * (html element'teki class daha spesifik olduğu için kazanır).
 */
const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-body',
  display: 'swap',
});

export const metadata: Metadata = {
  title: {
    default: 'Kodbox',
    template: '%s — Kodbox',
  },
  description: 'Çok-kiracılı modüler B2B SaaS platformu',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: '/favicon.svg', type: 'image/svg+xml' },
      { url: '/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
      { url: '/favicon-16x16.png', sizes: '16x16', type: 'image/png' },
    ],
    apple: [{ url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Kodbox',
  },
  other: {
    // iOS "Ana Ekrana Ekle" desteği
    'mobile-web-app-capable': 'yes',
  },
};

export const viewport: Viewport = {
  themeColor: '#532468',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // suppressHydrationWarning: ThemeProvider data-theme'i client'ta set eder → mismatch yok
    <html lang="tr" suppressHydrationWarning className={inter.variable ?? ''}>
      <body className="font-body antialiased bg-core-bg text-core-fg">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
