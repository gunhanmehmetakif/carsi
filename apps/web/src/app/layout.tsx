import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import { Providers } from '@/lib/providers';

/**
 * Kök layout — FRONTEND.md §3, §4.10.
 *
 * - Font: globals.css `--font-body` fallback zinciri ("Inter", system-ui, …).
 *   `next/font/google` BİLEREK kullanılmıyor: build sırasında Google Fonts'tan
 *   indirme yapıyordu ve ağı kısıtlı/kesintili VPS'te build'i düşürüyordu
 *   (NextFontError: Failed to fetch `Inter`). Font artık kullanıcı cihazındaki
 *   Inter'e, yoksa yerel sistem UI fontuna düşer — build tamamen offline.
 * - <html suppressHydrationWarning> — ThemeProvider data-theme'i client'ta set eder
 * - <Providers> — QueryClient + Tema + Socket + Tooltip + AuthBootstrap + Toaster
 * - PWA: manifest link + theme-color meta
 */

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
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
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
    <html lang="tr" suppressHydrationWarning>
      <body className="font-body antialiased bg-core-bg text-core-fg">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
