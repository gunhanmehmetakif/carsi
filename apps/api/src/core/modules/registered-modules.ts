/**
 * registered-modules.ts — Kayıtlı iş modülü manifestlerinin tek listesi.
 *
 * ModuleManifest tipi; packages/module-contract/src/index.ts'deki
 * arayüzle birebir eşdeğerdir. @kodbox/module-contract apps/api'nin
 * bağımlılıkları arasında henüz yer almadığından yerel kopya tanımlanmıştır.
 * Faz 3-4'te paket bağımlılığa eklenip bu tanımlar silinerek paketten
 * import edilebilir.
 */

// ---------------------------------------------------------------------------
// Tip tanımları (mirrors @kodbox/module-contract ModuleManifest)
// ---------------------------------------------------------------------------

export type ModuleSidebarTip = "link" | "grup";
export type ModuleDosyaGorunurluk = "public" | "private" | "yok";

export interface ModuleSidebarSayfa {
  /** Görünen ad (Türkçe). */
  ad: string;
  /** Panel route'u (Türkçe slug), örn. "/qr-menu/urunler". */
  yol: string;
  /** Bu sayfanın gerektirdiği capability (varsa), örn. "qr.urun.*". */
  capability?: string;
  /** İç-özellik entitlement'ı (varsa), örn. "qr.garson_cagri.*". */
  icOzellik?: string;
}

export interface ModuleSidebar {
  tip: ModuleSidebarTip;
  sayfalar: ModuleSidebarSayfa[];
}

export interface ModuleMisafirYuzey {
  /** Misafir yol öneki, örn. "/menu". */
  yolOneki: string;
  /** Public veri kümeleri, örn. ["menu", "kategori"]. */
  publicVeri: string[];
  /** Entitlement'a bağlı izinli yazma eylemleri, örn. ["garson_cagri.olustur"]. */
  yazmaEylemleri: string[];
}

export interface ModuleManifest {
  /** Modül kimliği — kısa, tekil, lowercase/kebab (örn. "qr", "duyuru"). */
  id: string;
  /** Görünen ad (Türkçe). */
  ad: string;
  /** lucide-react ikon adı (DESIGN.md §8.1). */
  ikon: string;
  /** Sağladığı capability'ler: `<modül>.<kaynak>.<aksiyon>` listesi. */
  capabilities: string[];
  /** Toggle'lanabilir iç-özellik entitlement'ları (yoksa boş dizi). */
  icOzellikler: string[];
  /** Sidebar/route kaydı. */
  sidebar: ModuleSidebar;
  /** Modülün sahip olduğu tablolar — her biri fail-closed RLS taşır. */
  tablolar: string[];
  /** Yayılan realtime event tipleri. */
  realtimeEventler: string[];
  /** Şifrelenecek hassas alanlar (yoksa boş dizi = açıkça "yok"). */
  hassasAlanlar: string[];
  /** Dosya/medya görünürlük politikası. */
  dosyaGorunurluk: ModuleDosyaGorunurluk;
  /** Misafir yüzey ilanı (yoksa null). */
  misafirYuzey: ModuleMisafirYuzey | null;
  /** Dışa açılan kapı imzaları (dokümantasyon amaçlı). */
  kapi: string[];
}

// ---------------------------------------------------------------------------
// Kayıtlı modüller (self-registration listesi)
// ---------------------------------------------------------------------------

import { manifest as qrManifest } from '../../modules/qr-menu/qr-menu.manifest';
import { manifest as duyuruManifest } from '../../modules/duyuru/duyuru.manifest';

export const registeredModules: ModuleManifest[] = [qrManifest, duyuruManifest];
