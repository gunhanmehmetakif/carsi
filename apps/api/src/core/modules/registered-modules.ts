/**
 * registered-modules.ts — Kayıtlı iş modülü manifestlerinin tek listesi.
 *
 * Manifest tipleri **@kodbox/module-contract**'tan (kanonik sözleşme) gelir.
 * Daha önce burada birebir bir yerel kopya duruyordu; tip iki yerde elle senkron
 * tutulduğu için drift üretiyordu (dosyanın kendi yorumu da zaten birleştirmeyi
 * planlıyordu). SECURITY.md §13 kripto işi `hassasAlanlar`'ı `string[]`'ten
 * yapılandırılmış `HassasAlan[]`'a çevirdiği için birleştirme burada yapıldı.
 *
 * NOT (isolatedModules): module-contract yalnız TİP ihraç eder ve `"type": "module"`
 * + `main: ./src/index.ts` ile derlenmeden yayınlanır. apps/api ise `commonjs`.
 * Bu yüzden import'lar **`import type`/`export type` olmak ZORUNDA** — aksi halde
 * derleyici runtime `require()` üretir ve ESM/TS kaynağı çözülemez.
 */

import type {
  ModuleManifest,
  ModulAyarAlani,
  ModulKotaTanimi,
} from "@kodbox/module-contract";

// Kanonik tipleri yeniden ihraç et — mevcut tüketiciler (modules-registry.service,
// *.manifest.ts) yollarını değiştirmeden çalışmaya devam eder.
export type {
  ModuleManifest,
  ModuleSidebar,
  ModuleSidebarSayfa,
  ModuleSidebarTip,
  ModuleDosyaGorunurluk,
  ModuleMisafirYuzey,
  ModulAyarAlani,
  ModulKotaTanimi,
  HassasAlan,
} from "@kodbox/module-contract";

/**
 * `ayarSemasi`/`platformAyarSemasi`'nı `kotaSemasi`'yla birleştirir (MODULE-STANDARD §1.17).
 * Her kota, min=0 sayı alanı olarak sentezlenir (boş = sınırsız) — böylece hem firma hem
 * platform ayar formu AYNI mantıkla üretilir; kota limit değeri ayar değerleriyle aynı düz
 * jsonb isim alanında (kota `key`'i ile) saklanır (§1.15 `urunLimiti` deseniyle birebir).
 * `FirmalarService` (firma-bazlı) ve `ModulAyarService` (platform) bu tek kaynağı paylaşır.
 */
export function birlesikAyarSemasi(
  ayarSemasi: ModulAyarAlani[] | undefined,
  kotaSemasi: ModulKotaTanimi[] | undefined,
): ModulAyarAlani[] {
  const kotaAlanlari: ModulAyarAlani[] = (kotaSemasi ?? []).map((k) => ({
    key: k.key,
    ad: k.ad,
    tip: "sayi",
    varsayilan: null,
    aciklama: k.aciklama ?? `Pencere: ${k.pencere}. Boş = sınırsız.`,
    min: 0,
  }));
  return [...(ayarSemasi ?? []), ...kotaAlanlari];
}

// ---------------------------------------------------------------------------
// Kayıtlı modüller (self-registration listesi)
// ---------------------------------------------------------------------------

import { manifest as qrManifest } from '../../modules/qr-menu/qr-menu.manifest';
import { manifest as duyuruManifest } from '../../modules/duyuru/duyuru.manifest';
import { manifest as musteriBulmaManifest } from '../../modules/musteri-bulma/musteri-bulma.manifest';
import { manifest as randevuManifest } from '../../modules/randevu/randevu.manifest';

export const registeredModules: ModuleManifest[] = [
  qrManifest,
  duyuruManifest,
  musteriBulmaManifest,
  randevuManifest,
];
