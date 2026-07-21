import type { ReactNode } from "react";

/**
 * (auth) kabuğu — sidebar/topbar YOK. Ortalı kart, Kodbox logosu, footer.
 * FRONTEND.md §5.1.
 */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-core-bg px-4 py-8">
      {/* Logo + marka adı */}
      <div className="mb-6 flex flex-col items-center gap-2">
        <KodboxLogo />
        <span className="font-display text-lg font-semibold tracking-tight text-core-fg">
          Kodbox
        </span>
      </div>

      {/* İçerik kartı */}
      <div className="w-full max-w-sm rounded-md border border-core-border bg-core-surface p-6 shadow-sm dark:shadow-none">
        {children}
      </div>

      {/* Footer */}
      <footer className="mt-6 flex items-center gap-3 text-[13px] text-core-muted">
        <span>© {new Date().getFullYear()} Kodbox</span>
        <span aria-hidden="true">·</span>
        <a
          href="#"
          className="hover:text-core-fg hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-core-accent/40 rounded-sm"
        >
          Gizlilik
        </a>
      </footer>
    </div>
  );
}

/** KodBox marka logosu — çift-K geometrik monogram, marka mavisi #175ac5. */
function KodboxLogo() {
  return (
    <svg
      width="40"
      height="40"
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="Kodbox logosu"
      role="img"
    >
      {/* Arka plan kutusu */}
      <rect width="40" height="40" rx="10" fill="#175ac5" />
      {/* Sol K çubuğu */}
      <rect x="9" y="9" width="4" height="22" rx="2" fill="white" />
      {/* Üst çapraz kol */}
      <path
        d="M13 20 L22 10"
        stroke="white"
        strokeWidth="4"
        strokeLinecap="round"
      />
      {/* Alt çapraz kol */}
      <path
        d="M13 20 L22 30"
        stroke="white"
        strokeWidth="4"
        strokeLinecap="round"
      />
      {/* Sağ mini kutu vurgusu */}
      <rect x="24" y="22" width="7" height="7" rx="2" fill="white" opacity="0.6" />
    </svg>
  );
}
