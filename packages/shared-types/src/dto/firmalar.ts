/**
 * Platform — Firmalar DTO sözleşmesi (platform_admin) — BACKEND.md §5.5.
 * Endpoints: /firmalar (liste/oluştur), /firmalar/slug-kontrol,
 *   /firmalar/:id (detay/güncelle/sil), /firmalar/:id/entitlements,
 *   /firmalar/:id/moduller/:mid/kaldir, /firmalar/:id/kullanicilar.
 */
import type { FirmaOzetDto, DavetLinkiDto, TenantModuleDto } from "./common.js";
import type { TenantModuleDurum } from "../enums.js";
import type { IkinciFaktorDto } from "./me.js";

/** GET /firmalar → liste (meta: sayfalama). */
export type FirmaListeDto = FirmaOzetDto[];

/** POST /firmalar — slug + logo + limit (slug immutable; prd.md). */
export interface CreateFirmaRequestDto {
  ad: string;
  /** DNS-güvenli: ^[a-z0-9-]+$, benzersiz, yasaklı listede değil; SONRA DEĞİŞMEZ. */
  slug: string;
  logoUrl?: string | null;
  /** Öneri 2–5+. */
  kullaniciLimiti: number;
}

/** GET /firmalar/slug-kontrol?slug= → uygunluk. */
export interface SlugKontrolDto {
  slug: string;
  uygun: boolean;
  /** uygun=false ise sebep. */
  sebep?: "alinmis" | "yasakli" | "gecersiz_format";
}

/** GET /firmalar/:id — detay (özet + sayım). */
export interface FirmaDetayDto extends FirmaOzetDto {
  moduller: TenantModuleDto[];
}

/** PATCH /firmalar/:id — slug HARİÇ (immutable). */
export interface UpdateFirmaRequestDto {
  ad?: string;
  logoUrl?: string | null;
  kullaniciLimiti?: number;
}

/**
 * DELETE /firmalar/:id — yıkıcı; ad-yazma + ikinci faktör zorunlu (BACKEND.md §5.7).
 * Faktör: TOTP / kurtarma kodu / (e-posta kodu + şifre).
 */
export interface FirmaSilRequestDto extends IkinciFaktorDto {
  /** Onay için elle yazılan firma adı (eşleşmezse reddedilir). */
  onayAdi: string;
}

/** GET /firmalar/:id/entitlements → capability_key listesi. */
export interface EntitlementsDto {
  /** `<modül>.<kaynak>.<aksiyon>` veya joker (`qr.*`, `qr.garson_cagri.*`). */
  capabilityKeys: string[];
}

/** PUT /firmalar/:id/entitlements — tam set (super_admin verir). */
export interface UpdateEntitlementsRequestDto {
  capabilityKeys: string[];
}

/** POST /firmalar/:id/moduller/:mid/kaldir — 3 mod. */
export interface ModulKaldirRequestDto extends IkinciFaktorDto {
  /** silindi=Tam Silme(purge) · donduruldu=Dondurma · gizli=Gizleme. */
  mod: Extract<TenantModuleDurum, "silindi" | "donduruldu" | "gizli">;
  /** Yalnız Tam Silme (purge) için zorunlu (ad-yazma + ikinci faktör). */
  onayAdi?: string;
}

/**
 * Firma-bazlı modül ayar/limit alanı (MODULE-STANDARD "Modül Ayar Şeması").
 * `@kodbox/module-contract`'taki `ModulAyarAlani` ile birebir eşdeğer — aynı
 * gerekçeyle (paketler arası bağımlılık eklenmez) burada yerel kopya.
 */
export interface ModulAyarAlaniDto {
  key: string;
  ad: string;
  tip: "sayi" | "switch" | "metin";
  varsayilan: number | boolean | string | null;
  aciklama?: string;
  min?: number;
  max?: number;
}

/** GET /firmalar/:id/moduller/:mid/ayarlar → şema + o firmanın mevcut değerleri. */
export interface ModulAyarlariDto {
  semaAlanlari: ModulAyarAlaniDto[];
  degerler: Record<string, unknown>;
}

/** PUT /firmalar/:id/moduller/:mid/ayarlar gövdesi. */
export interface ModulAyarGuncelleRequestDto {
  ayarlar: Record<string, unknown>;
}

/** PUT /firmalar/:id/moduller/:mid/ayarlar yanıtı — yazılan güncel değerler. */
export interface ModulAyarGuncelleResponseDto {
  ayarlar: Record<string, unknown>;
}

/**
 * Modül İşlem Günlüğü & Raporları (MODULE-STANDARD §1.16). Log + zaman-bazlı
 * rapor `audit_log`'tan JENERİKTİR (modül başına kod yok); domain KPI
 * opsiyoneldir (`ModulRaporProvider` sağlayan modüllerde dolar).
 */

/** GET /firmalar/:id/moduller/:mid/kpi → o firmanın domain KPI'ları (varsa). */
export interface ModulRaporKpiDto {
  etiket: string;
  deger: number | string;
  ikon?: string;
  sinyal?: "notr" | "iyi" | "uyari";
}
export interface ModulKpiDto {
  kpiler: ModulRaporKpiDto[];
}

/** GET /firmalar/:id/moduller/:mid/rapor?aralik= → zaman-bazlı işlem kovaları + kırılım. */
export interface ModulRaporKovaDto {
  /** Kova etiketi (aralığa göre "2026-07-01", "2026-07", "2026"). */
  etiket: string;
  deger: number;
}
export interface ModulRaporKirilimDto {
  /** Tam `action` değeri, örn. "qr.urun.olustur". */
  action: string;
  adet: number;
}
export interface ModulRaporDto {
  aralik: "gunluk" | "aylik" | "yillik";
  kovalar: ModulRaporKovaDto[];
  kirilim: ModulRaporKirilimDto[];
  toplam: number;
}

/** GET /firmalar/:id/moduller/:mid/gunluk → işlem günlüğü (sayfalı). */
export interface ModulGunlukKaydiDto {
  id: string;
  actorUserId: string | null;
  /** Aktör adı (çözülmüş; kullanıcı silinmişse null). */
  aktorAdi: string | null;
  action: string;
  resourceType: string | null;
  resourceId: string | null;
  oldValue: unknown | null;
  newValue: unknown | null;
  createdAt: string;
}
export interface ModulGunlukDto {
  data: ModulGunlukKaydiDto[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

/** POST /firmalar/:id/kullanicilar — ilk firma_admin oluştur → davet linki döner. */
export interface CreateFirmaKullaniciRequestDto {
  ad: string;
  eposta: string;
}
export type CreateFirmaKullaniciResponseDto = DavetLinkiDto;
