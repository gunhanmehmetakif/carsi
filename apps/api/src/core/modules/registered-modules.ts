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
  /** lucide ikon adı (ops.) — hub kısayol kartı için (§1.18). */
  ikon?: string;
}

export interface ModuleSidebar {
  tip: ModuleSidebarTip;
  sayfalar: ModuleSidebarSayfa[];
  /**
   * Modülün ana sayfası — hub route'u (MODULE-STANDARD §1.18), örn. "/qr-menu".
   * `tip: "grup"` modüllerde zorunlu; `tip: "link"` modüllerde bulunmaz.
   * `sayfalar[].yol`'un hiçbiriyle aynı olamaz. Boot'ta doğrulanır
   * (ModulesRegistryService.onModuleInit).
   */
  anaSayfa?: string;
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
  /** Kısa açıklama — modül ne işe yarar (detay ekranı kimlik başlığı). */
  aciklama?: string;
  /** Modül sürümü (semver), örn. "1.0.0". */
  surum?: string;
  /** Gruplama etiketi, örn. "Restoran". */
  kategori?: string;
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
  /**
   * Firma-bazlı ayar/limit şeması (MODULE-STANDARD "Modül Ayar Şeması").
   * Yoksa modülün firma-bazlı ayarı yok demektir. Değerler `tenant_module.ayarlar`
   * (jsonb) içinde saklanır; enforcement modülün kendi servisinin sorumluluğundadır.
   */
  ayarSemasi?: ModulAyarAlani[];
  /**
   * Platform (ana) ayar şeması (MODULE-STANDARD §1.17). `ayarSemasi`'nın platform
   * ikizi; değerler `module.ayarlar` (jsonb) içinde saklanır.
   */
  platformAyarSemasi?: ModulAyarAlani[];
  /**
   * Kota şeması (MODULE-STANDARD §1.17). Efektif = min(firma, platform), null = sınırsız.
   */
  kotaSemasi?: ModulKotaTanimi[];
}

/** Bir modülün tek bir firma-bazlı ayar/limit alanı (admin formu bundan üretilir). */
export interface ModulAyarAlani {
  /** Ayarlar jsonb objesindeki anahtar, örn. "urunLimiti". */
  key: string;
  /** Görünen ad (Türkçe), örn. "Ürün Limiti". */
  ad: string;
  tip: "sayi" | "switch" | "metin";
  /** Değer yoksa uygulanacak varsayılan (örn. sayı için null = sınırsız). */
  varsayilan: number | boolean | string | null;
  aciklama?: string;
  /** tip="sayi" için opsiyonel sınırlar. */
  min?: number;
  max?: number;
}

/** Bir kota tanımı (MODULE-STANDARD §1.17 — @kodbox/module-contract ModulKotaTanimi ile birebir). */
export interface ModulKotaTanimi {
  /** Kota anahtarı, örn. "aylikUrunEkleme". */
  key: string;
  ad: string;
  /** Sayım penceresi — takvim-bazlı. */
  pencere: "aylik" | "yillik" | "toplam";
  /** "sayac" → audit_log sayımı (§1.16 deseni); "mevcut" → modülün canlı satır sayısı. */
  kaynak: "sayac" | "mevcut";
  /** kaynak="sayac" için sayılacak audit action, örn. "qr.urun.olustur". */
  action?: string;
  aciklama?: string;
  /** Kullanım/limit oranı bu değeri geçince bilgi uyarısı üretilir (0..1). */
  uyariEsigi?: number;
}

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

export const registeredModules: ModuleManifest[] = [qrManifest, duyuruManifest, musteriBulmaManifest];
