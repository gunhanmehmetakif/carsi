import type { ReactNode } from "react";
import { Sidebar } from "@/components/core/Sidebar";
import { Topbar } from "@/components/core/Topbar";

/**
 * (panel) kabuğu — Firma paneli (tenant_admin + tenant_user), my.kodbox.com.tr/.
 * DESIGN.md §8.1/§8.2; FRONTEND.md §5.3.
 * Sidebar varyant=tenant: Genel Bakış + manifest modüller (ability filtreli) +
 *   tenant_admin ise Kullanıcılar/Ayarlar/Oturumlar.
 */
export default function PanelLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-screen overflow-hidden bg-core-bg">
      <Sidebar varyant="tenant" />
      <div className="flex flex-1 flex-col overflow-hidden">
        <Topbar />
        <main className="flex-1 overflow-auto px-6 py-6 sm:px-8">{children}</main>
      </div>
    </div>
  );
}
