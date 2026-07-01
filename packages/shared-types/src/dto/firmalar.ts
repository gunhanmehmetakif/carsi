/**
 * Platform — Firmalar DTO sözleşmesi (platform_admin) — BACKEND.md §5.5.
 * Endpoints: /firmalar (liste/oluştur), /firmalar/slug-kontrol,
 *   /firmalar/:id (detay/güncelle/sil), /firmalar/:id/entitlements,
 *   /firmalar/:id/moduller/:mid/kaldir, /firmalar/:id/kullanicilar.
 */
import type { FirmaOzetDto, DavetLinkiDto, TenantModuleDto } from "./common.js";
import type { TenantModuleDurum } from "../enums.js";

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

/** DELETE /firmalar/:id — yıkıcı; ad-yazma + TOTP zorunlu (BACKEND.md §5.7). */
export interface FirmaSilRequestDto {
  /** Onay için elle yazılan firma adı (eşleşmezse reddedilir). */
  onayAdi: string;
  /** 6 haneli TOTP kodu. */
  totpKodu: string;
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
export interface ModulKaldirRequestDto {
  /** silindi=Tam Silme(purge) · donduruldu=Dondurma · gizli=Gizleme. */
  mod: Extract<TenantModuleDurum, "silindi" | "donduruldu" | "gizli">;
  /** Yalnız Tam Silme (purge) için zorunlu (ad-yazma + TOTP). */
  onayAdi?: string;
  totpKodu?: string;
}

/** POST /firmalar/:id/kullanicilar — ilk firma_admin oluştur → davet linki döner. */
export interface CreateFirmaKullaniciRequestDto {
  ad: string;
  eposta: string;
}
export type CreateFirmaKullaniciResponseDto = DavetLinkiDto;
