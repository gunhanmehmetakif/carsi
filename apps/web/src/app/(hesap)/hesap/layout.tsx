"use client";

/**
 * (hesap) kabuğu — tüm girişli kullanıcılar (FRONTEND.md §5.4, §6.F).
 * Panel kabuğu içinde; sol dar sekme listesi (Profil/Güvenlik/Oturumlar) + içerik.
 * usePathname ile aktif sekme vurgulanır.
 */

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Sidebar } from "@/components/core/Sidebar";
import { Topbar } from "@/components/core/Topbar";
import { BottomNav } from "@/components/core/BottomNav";
import { cn } from "@/lib/utils";

const SEKMELER = [
  { ad: "Profil", yol: "/hesap/profil" },
  { ad: "Güvenlik", yol: "/hesap/guvenlik" },
  { ad: "Oturumlar", yol: "/hesap/oturumlar" },
] as const;

export default function HesapLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "";

  return (
    <div className="flex h-screen gap-3 overflow-hidden bg-core-bg p-3 sm:gap-6 sm:p-6">
      <Sidebar varyant="tenant" />
      <div className="flex flex-1 flex-col overflow-hidden">
        <Topbar />
        <main className="flex-1 overflow-auto px-6 pb-28 pt-6 sm:px-8 lg:pb-6">
          <div className="flex flex-col gap-6 sm:flex-row sm:gap-8">
            {/* Sekme navigasyonu */}
            <nav
              className="flex shrink-0 flex-row gap-1 sm:w-44 sm:flex-col"
              aria-label="Hesap menüsü"
            >
              {SEKMELER.map((s) => {
                const aktif = pathname.startsWith(s.yol);
                return (
                  <Link
                    key={s.yol}
                    href={s.yol}
                    className={cn(
                      "relative block rounded-sm px-3 py-2 text-sm font-medium transition-colors",
                      aktif
                        ? "bg-core-accent-soft text-core-accent"
                        : "text-core-muted hover:bg-core-surface-2 hover:text-core-fg",
                    )}
                    aria-current={aktif ? "page" : undefined}
                  >
                    {aktif && (
                      <span
                        aria-hidden
                        className="absolute left-0 top-1/2 hidden h-5 w-[3px] -translate-y-1/2 rounded-full bg-core-accent sm:block"
                      />
                    )}
                    {s.ad}
                  </Link>
                );
              })}
            </nav>

            {/* Sekme içeriği */}
            <div className="flex-1 min-w-0">{children}</div>
          </div>
        </main>
      </div>
      <BottomNav varyant="tenant" />
    </div>
  );
}
