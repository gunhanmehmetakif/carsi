import type { ReactNode } from "react";
import { Sidebar } from "@/components/core/Sidebar";
import { Topbar } from "@/components/core/Topbar";
import { BottomNav } from "@/components/core/BottomNav";

/**
 * (admin) kabuğu — Platform paneli (platform_admin), my.kodbox.com.tr/admin.
 * DESIGN.md §8.1/§8.2; FRONTEND.md §5.2.
 * Masaüstü: yüzen koyu rail (Sidebar). Mobil (<lg): rail gizlenir, BottomNav devralır —
 * `main`'e pb-28 ile bottom-nav'ın altında içerik kaybolmaz.
 */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-screen gap-3 overflow-hidden bg-core-bg p-3 sm:gap-6 sm:p-6">
      <Sidebar varyant="platform" />
      <div className="flex flex-1 flex-col overflow-hidden">
        <Topbar breadcrumb="Platform" rolEtiketi="Süper Admin" />
        <main className="flex-1 overflow-auto px-6 pb-28 pt-6 lg:pb-6">{children}</main>
      </div>
      <BottomNav varyant="platform" />
    </div>
  );
}
