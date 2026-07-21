/**
 * Platform — Modüller (registry) DTO sözleşmesi — BACKEND.md §5.5 / GET /moduller.
 * Self-registered modüllerin manifest yansıması (salt görüntüleme).
 *
 * Not: `ModuleDetayDto`/`ModulOzetDto` şekli @kodbox/module-contract'taki
 * `ModuleManifest`/`ModulOzetDto` ile birebir eşdeğerdir; paketler arası
 * bağımlılık eklememek için burada yerel kopya tanımlanır (registered-modules.ts
 * ile aynı gerekçe — circular/gereksiz bağımlılık önleme).
 */

/**
 * `ModulAyarAlaniDto` (§1.15, firma-bazlı ayar) ile AYNI şekil — platform ayar formu
 * (§1.17) da bu tipi kullanır; burada yeniden tanımlanmaz, dto/firmalar.ts'ten import
 * edilir (index.ts zaten oradan re-export ediyor — burada ayrıca export EDİLMEZ, aksi
 * halde `export *` ambiguity'sine yol açar).
 */
import type { ModulAyarAlaniDto } from "./firmalar.js";

/** GET /moduller → kayıtlı modül kaydı. */
export interface ModuleRegistryDto {
  /** Manifest id (örn. "qr", "duyuru"). */
  id: string;
  ad: string;
  /** Kodda kayıtlı/aktif mi. */
  aktif: boolean;
  /** Sağladığı capability'ler (manifestten). */
  capabilities: string[];
  /** Toggle'lanabilir iç-özellikler. */
  icOzellikler: string[];
  /** Yayılan realtime event tipleri. */
  realtimeEventler: string[];
  /** Misafir yüzey ilan ediyor mu. */
  misafirYuzeyVar: boolean;
}

export type ModuleRegistryListeDto = ModuleRegistryDto[];

export interface ModuleSidebarSayfaDto {
  ad: string;
  yol: string;
  capability?: string;
  icOzellik?: string;
  /** lucide ikon adı (ops.) — hub kısayol kartı için (§1.18). */
  ikon?: string;
}

export interface ModuleMisafirYuzeyDto {
  yolOneki: string;
  publicVeri: string[];
  yazmaEylemleri: string[];
}

/** GET /moduller/:id → tek modülün tam detayı (manifest + DB kaydı). */
export interface ModuleDetayDto {
  id: string;
  ad: string;
  ikon: string;
  aciklama?: string;
  surum?: string;
  kategori?: string;
  aktif: boolean;
  capabilities: string[];
  icOzellikler: string[];
  sidebar: {
    tip: "link" | "grup";
    sayfalar: ModuleSidebarSayfaDto[];
    /** Hub route'u (§1.18) — yalnız tip="grup" modüllerde. */
    anaSayfa?: string;
  };
  tablolar: string[];
  realtimeEventler: string[];
  hassasAlanlar: string[];
  dosyaGorunurluk: "public" | "private" | "yok";
  misafirYuzey: ModuleMisafirYuzeyDto | null;
  kapi: string[];
  /** ISO tarih. */
  createdAt: string;
  /** ISO tarih. */
  updatedAt: string;
}

export interface ModulOzetIstatistikDto {
  etiket: string;
  deger: number | string;
  ikon?: string;
  sinyal?: "notr" | "iyi" | "uyari";
}

export interface ModulOzetHareketDto {
  /** ISO tarih. */
  zaman: string;
  baslik: string;
  aciklama?: string;
  firma?: string;
}

/** GET /moduller/:id/ozet → modülün platform (sistem geneli) özeti. */
export interface ModulOzetDto {
  istatistikler: ModulOzetIstatistikDto[];
  sonHareketler: ModulOzetHareketDto[];
}

/**
 * GET /firma/moduller/:id/nabiz → modülün TENANT (firma paneli) nabzı — hub sayfasını
 * besler (MODULE-STANDARD §1.18). `ModulOzetDto`nun (platform) tenant ikizi; RLS'li
 * okumadır (bypass yok). Kısayollar burada YOK — manifest `sidebar.sayfalar`'dan türetilir.
 */
export interface ModulNabizIstatistikDto {
  etiket: string;
  deger: number | string;
  ikon?: string;
  sinyal?: "notr" | "iyi" | "uyari";
  /** Kart bazlı ince gizleme (§1.4) — istemcide visibleFor() ile süzülür. */
  capability?: string;
  icOzellik?: string;
}

export interface ModulNabizHareketDto {
  /** ISO tarih. */
  zaman: string;
  baslik: string;
  aciklama?: string;
  yol?: string;
}

export interface ModulNabizDto {
  istatistikler: ModulNabizIstatistikDto[];
  sonHareketler?: ModulNabizHareketDto[];
}

/** Bir kota tanımı — module-contract ModulKotaTanimi ile birebir eşdeğer. */
export interface ModulKotaTanimiDto {
  key: string;
  ad: string;
  pencere: "aylik" | "yillik" | "toplam";
  kaynak: "sayac" | "mevcut";
  action?: string;
  aciklama?: string;
  uyariEsigi?: number;
}

/**
 * GET /moduller/:id/ayarlar → platform ayar şeması + kota şeması + o modülün mevcut
 * değerleri. Kota limit değerleri, ayar değerleriyle AYNI düz `degerler` isim alanında
 * saklanır (kota `key`'i ile) — firma tarafındaki `tenant_module.ayarlar` ile birebir
 * aynı desen (§1.15 `urunLimiti` deseni); ayrı bir alt-nesne yok.
 */
export interface ModulPlatformAyarlariDto {
  platformAyarSemasi: ModulAyarAlaniDto[];
  /** Yalnız görüntüleme/etiketleme amaçlı (pencere, kaynak) — değer `degerler`'de. */
  kotaSemasi: ModulKotaTanimiDto[];
  /** platformAyarSemasi VE kotaSemasi key'lerinin güncel değerleri (aynı düz nesne). */
  degerler: Record<string, unknown>;
}

/** PUT /moduller/:id/ayarlar gövdesi — platformAyarSemasi + kotaSemasi key'lerini içerir. */
export interface ModulPlatformAyarGuncelleRequestDto {
  ayarlar: Record<string, unknown>;
}

/** PUT /moduller/:id/ayarlar yanıtı — yazılan güncel değerler. */
export interface ModulPlatformAyarGuncelleResponseDto {
  ayarlar: Record<string, unknown>;
}

/** Tek bir kotanın sistem geneli (tüm firmalar toplamı) durumu. */
export interface ModulKotaDurumDto {
  key: string;
  ad: string;
  pencere: "aylik" | "yillik" | "toplam";
  /** Platform tavanı (null = sınırsız). */
  platformLimit: number | null;
  /** Sistem geneli güncel kullanım (tüm firmalar toplamı). */
  kullanim: number;
}

/** GET /moduller/:id/kota-durum → modülün tüm kotalarının platform seviyesi görünümü. */
export type ModulKotaDurumListeDto = ModulKotaDurumDto[];

/**
 * Modül Dış API'leri (MODULE-STANDARD §1.19) — module-contract `ModulApiTanimi`/
 * `ModulApiKeyDurum` ile birebir eşdeğer. Bir modülün dışarı açtığı her API için
 * ilan (manifest, veri) + canlı durum (provider) birleştirilmiş halde döner.
 */
export interface ModulApiTanimiDto {
  id: string;
  ad: string;
  aciklama?: string;
  capability?: string;
  originDestekli?: boolean;
  dokumanUrl?: string;
}

export interface ModulApiDurumDto {
  apiId: string;
  durum: "yok" | "aktif" | "iptal";
  maskeliAnahtar?: string | null;
  izinliOriginler?: string[];
  createdAt?: string | null;
  revokedAt?: string | null;
  sonKullanim?: string | null;
  sonKullanmaTarihi?: string | null;
}

/** GET /firmalar/:id/moduller/:mid/api → ilan + canlı durum birleşimi (modülün API'si yoksa boş dizi). */
export interface FirmaModulApiListesiDto {
  apiler: (ModulApiTanimiDto & ModulApiDurumDto)[];
}

/** POST .../api/:apiId/uret ve .../yenile yanıtı — ham anahtar BİR KEZ döner. */
export interface ModulApiKeyUretResponseDto {
  apiKey: string;
}

/** PUT .../api/:apiId/originler gövdesi. */
export interface ModulApiOriginlerRequestDto {
  izinliOriginler: string[];
}
