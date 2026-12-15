import type { ReactNode } from "react";

import { CarsiLogo } from '@/components/core/CarsiMark';
/**
 * (auth) kabuğu — sidebar/topbar YOK. Ortalı kart, Çarşı logosu, footer.
 * FRONTEND.md §5.1.
 */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-core-bg px-4 py-8">
      {/* Logo + marka adı */}
      <div className="mb-6 flex flex-col items-center gap-2">
        <CarsiLogo />
        <span className="font-display text-lg font-semibold tracking-tight text-core-fg">
          Çarşı
        </span>
      </div>

      {/* İçerik kartı */}
      <div className="w-full max-w-sm rounded-md border border-core-border bg-core-surface p-6 shadow-sm dark:shadow-none">
        {children}
      </div>

      {/* Footer */}
      <footer className="mt-6 flex items-center gap-3 text-[13px] text-core-muted">
        <span>© {new Date().getFullYear()} Çarşı</span>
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

