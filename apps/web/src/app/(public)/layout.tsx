import type { ReactNode } from 'react';

/**
 * (public) kabuğu — Misafir yüzeyi (FRONTEND.md §5.5).
 *
 * - Auth kontrolü yok (anonim erişim — prd.md "Anonim/public erişim yolu").
 * - BrandThemeProvider her sayfada bağımsız uygulanır: firma marka verisi
 *   sayfa düzeyindeki API yanıtından gelir, layout bu veriyi bilmez.
 * - Katman 2 — Tenant-Branded Surface (DESIGN.md §1.1): yapı sabit,
 *   renk/logo firma tarafından --brand-* token'larıyla override edilir.
 */
export default function PublicLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
