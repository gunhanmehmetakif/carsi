import type { ReactNode } from "react";
import { Sidebar } from "@/components/core/Sidebar";
import { Topbar } from "@/components/core/Topbar";

/**
 * (admin) kabuğu — Platform paneli (platform_admin), my.kodbox.com.tr/admin.
 * DESIGN.md §8.1/§8.2; FRONTEND.md §5.2. Faz 0: statik kabuk + boş sayfalar.
 */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-screen overflow-hidden bg-core-bg">
      <Sidebar varyant="platform" />
      <div className="flex flex-1 flex-col overflow-hidden">
        <Topbar breadcrumb="Platform" rolEtiketi="Süper Admin" />
        <main className="flex-1 overflow-auto p-6">{children}</main>
      </div>
    </div>
  );
}
