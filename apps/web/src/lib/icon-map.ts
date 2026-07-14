/**
 * Paylaşılan lucide ikon haritası — manifest/DTO'lardaki ikon ADI (string) →
 * lucide-react bileşeni.
 *
 * Modül manifestleri (`ikon`) ve nabız sağlayıcıları (§1.18) ikonu string olarak
 * ilan eder — sunucu React bileşeni gönderemez. Bu harita tek çeviri noktasıdır;
 * Sidebar, modül ana sayfası (hub) ve stat kartları aynı haritayı paylaşır ki bir
 * modül ikonu bir yerde görünüp diğerinde kutu ikonuna düşmesin.
 *
 * KAPSAM: yalnız bir manifest ya da nabız sağlayıcısının GERÇEKTEN ilan ettiği adlar
 * burada durur — "ileride lazım olur" diye ikon eklenmez (kullanılmayan girdi ölü koddur).
 * Yeni modül yeni bir ikon adı ilan ettiğinde buraya o zaman eklenir.
 *
 * Platform statik menüsü (nav-groups.ts) lucide'ı doğrudan import eder; oradaki
 * ikonlar bu haritadan geçmez.
 *
 * Bilinmeyen ad → `Box` (sessiz fallback; ikon eksikliği sayfayı kırmamalı).
 */
import {
  Bell,
  Box,
  Building2,
  Calendar,
  LayoutGrid,
  Loader,
  Megaphone,
  QrCode,
  ScrollText,
  Search,
  Settings,
  ShoppingBag,
  Tag,
  type LucideIcon,
} from 'lucide-react';

export const ICON_MAP: Record<string, LucideIcon> = {
  // Modül ikonları (manifest.ikon)
  'qr-code': QrCode,
  megaphone: Megaphone,
  search: Search,

  // Sidebar sayfa / hub kısayol ikonları (manifest.sidebar.sayfalar[].ikon)
  tag: Tag,
  'shopping-bag': ShoppingBag,
  'layout-grid': LayoutGrid,
  bell: Bell,
  settings: Settings,
  'scroll-text': ScrollText,

  // Nabız istatistik ikonları (ModulNabizIstatistik.ikon)
  'building-2': Building2,
  calendar: Calendar,
  loader: Loader,
};

/** Ada karşılık gelen ikon; bilinmiyorsa `Box`. */
export function ikonuCoz(name: string | undefined): LucideIcon {
  return (name ? ICON_MAP[name] : undefined) ?? Box;
}
