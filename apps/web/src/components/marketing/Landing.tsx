"use client";

/**
 * Landing — Çarşı tanıtım bileşeni.
 *
 * Kullanım:
 *   (panel)/page.tsx host apex kontrolünden dinamik import ile yüklenir.
 *   Panel agent bu kontrolü sağlar; bu bileşen yalnız görsel içeriği sunar.
 *
 * Tasarım: DESIGN.md token'ları, light/dark, responsive.
 * İçerik: Çarşı hero + kısa açıklama + "Panele Giriş" butonu + footer.
 *
 * ÖNEMLI: (panel)/page.tsx `m.default` olarak import eder →
 *   bu dosyada default export ZORUNLUDUR.
 */

import Link from "next/link";

import { CarsiLogo } from '@/components/core/CarsiMark';
// ── Logo ──────────────────────────────────────────────────────────────────────


// ── Ana Bileşen ───────────────────────────────────────────────────────────────

export function Landing() {
  return (
    <div className="flex min-h-screen flex-col bg-core-bg">
      {/* ── Topbar ─────────────────────────────────────────────────────────── */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-core-border bg-core-surface px-6 sm:px-12">
        <div className="flex items-center gap-2.5">
          <CarsiLogo size={32} />
          <span className="font-display text-base font-semibold tracking-tight text-core-fg">
            Çarşı
          </span>
        </div>
        <Link
          href="/giris"
          className="inline-flex h-9 items-center justify-center gap-2 whitespace-nowrap rounded-sm bg-core-accent px-4 text-sm font-medium text-white transition-colors hover:bg-core-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-core-accent/40 disabled:pointer-events-none disabled:opacity-45"
        >
          Panele Giriş
        </Link>
      </header>

      {/* ── Hero ───────────────────────────────────────────────────────────── */}
      <main className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center sm:px-12">
        <div className="flex max-w-2xl flex-col items-center gap-6">
          {/* Logo büyük */}
          <CarsiLogo size={64} />

          {/* Başlık */}
          <h1 className="font-display text-[32px] font-semibold leading-tight tracking-tight text-core-fg sm:text-[40px]">
            Çarşı
          </h1>

          {/* Alt başlık */}
          <p className="max-w-md text-base leading-relaxed text-core-muted sm:text-lg">
            Çok-kiracılı modüler B2B SaaS platformu.{" "}
            <br className="hidden sm:inline" />
            Tek panelden, modüler hizmetlerinizi yönetin.
          </p>

          {/* Özellik rozetleri */}
          <div className="flex flex-wrap items-center justify-center gap-2">
            {[
              "Modüler mimari",
              "Veritabanı düzeyinde izolasyon",
              "İki katmanlı yetki",
              "Tam denetim kaydı",
              "Gerçek zamanlı senkronizasyon",
            ].map((ozellik) => (
              <span
                key={ozellik}
                className="inline-flex items-center rounded-full bg-core-accent-soft px-3 py-1 text-xs font-medium text-core-accent"
              >
                {ozellik}
              </span>
            ))}
          </div>

          {/* CTA */}
          <Link
            href="/giris"
            className="inline-flex h-11 min-w-[160px] items-center justify-center rounded-sm bg-core-accent px-6 text-sm font-medium text-white transition-colors hover:bg-core-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-core-accent/40"
          >
            Panele Giriş
          </Link>
        </div>
      </main>

      {/* ── Footer ─────────────────────────────────────────────────────────── */}
      <footer className="border-t border-core-border bg-core-surface px-6 py-5 sm:px-12">
        <div className="flex flex-col items-center gap-2 text-center sm:flex-row sm:justify-between sm:text-left">
          <div className="flex items-center gap-2">
            <CarsiLogo size={20} />
            <span className="text-sm font-medium text-core-fg">Çarşı</span>
          </div>
          <div className="flex items-center gap-4 text-[13px] text-core-muted">
            <span>
              © {new Date().getFullYear()} Çarşı. Tüm hakları saklıdır.
            </span>
            <span aria-hidden="true" className="hidden sm:inline">
              ·
            </span>
            <a
              href="#"
              className="hidden rounded-sm hover:text-core-fg hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-core-accent/40 sm:inline"
            >
              Gizlilik
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}

// default export — (panel)/page.tsx dinamik import için gerekli
export default Landing;
