"use client";

/**
 * Landing — Kodbox tanıtım bileşeni.
 *
 * Kullanım:
 *   (panel)/page.tsx host apex kontrolünden dinamik import ile yüklenir.
 *   Panel agent bu kontrolü sağlar; bu bileşen yalnız görsel içeriği sunar.
 *
 * Tasarım: DESIGN.md token'ları, light/dark, responsive.
 * İçerik: Kodbox hero + kısa açıklama + "Panele Giriş" butonu + footer.
 *
 * ÖNEMLI: (panel)/page.tsx `m.default` olarak import eder →
 *   bu dosyada default export ZORUNLUDUR.
 */

import Link from "next/link";

// ── Logo ──────────────────────────────────────────────────────────────────────

function KodboxLogo({ size = 48 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="Kodbox logosu"
      role="img"
    >
      <rect width="40" height="40" rx="10" fill="#175ac5" />
      <rect x="9" y="9" width="4" height="22" rx="2" fill="white" />
      <path
        d="M13 20 L22 10"
        stroke="white"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <path
        d="M13 20 L22 30"
        stroke="white"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <rect x="24" y="22" width="7" height="7" rx="2" fill="white" opacity="0.6" />
    </svg>
  );
}

// ── Ana Bileşen ───────────────────────────────────────────────────────────────

export function Landing() {
  return (
    <div className="flex min-h-screen flex-col bg-core-bg">
      {/* ── Topbar ─────────────────────────────────────────────────────────── */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-core-border bg-core-surface px-6 sm:px-12">
        <div className="flex items-center gap-2.5">
          <KodboxLogo size={32} />
          <span className="font-display text-base font-semibold tracking-tight text-core-fg">
            Kodbox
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
          <KodboxLogo size={64} />

          {/* Başlık */}
          <h1 className="font-display text-[32px] font-semibold leading-tight tracking-tight text-core-fg sm:text-[40px]">
            Kodbox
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
            <KodboxLogo size={20} />
            <span className="text-sm font-medium text-core-fg">Kodbox</span>
          </div>
          <div className="flex items-center gap-4 text-[13px] text-core-muted">
            <span>
              © {new Date().getFullYear()} Kodbox. Tüm hakları saklıdır.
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
