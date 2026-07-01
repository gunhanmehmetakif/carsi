/**
 * Tenant — Kullanıcılar DTO sözleşmesi (tenant_admin) — BACKEND.md §5.5.
 * Endpoints: /kullanicilar (liste/oluştur), /kullanicilar/:id (detay/güncelle/sil),
 *   /kullanicilar/:id/grants.
 */
import type { UserOzetDto, DavetLinkiDto } from "./common.js";

/** GET /kullanicilar → firmanın çalışanları (tenant izole). */
export type KullaniciListeDto = UserOzetDto[];

/** POST /kullanicilar — çalışan oluştur → davet linki döner (limit dahilinde). */
export interface CreateKullaniciRequestDto {
  ad: string;
  eposta: string;
}
export type CreateKullaniciResponseDto = DavetLinkiDto;

/** PATCH /kullanicilar/:id. */
export interface UpdateKullaniciRequestDto {
  ad?: string;
}

/**
 * GET/PUT /kullanicilar/:id/grants.
 * Grant YALNIZ firmanın entitlement'ı dahilinde verilebilir (sunucu zorlar).
 * Efektif yetki = Entitlement ∩ Grant.
 */
export interface KullaniciGrantsDto {
  /** Kullanıcıya atanmış capability_key'ler. */
  capabilityKeys: string[];
}

export interface UpdateKullaniciGrantsRequestDto {
  capabilityKeys: string[];
}

/**
 * GET /kullanicilar/firma-entitlements.
 * tenant_admin'in KENDİ firmasının ham entitlement (capability_key) listesi.
 * Grant atama ekranı (kullanıcı bazlı yetki seçimi) yalnızca bu kapsam
 * içindeki capability'leri seçilebilir göstermek için kullanır — ability.can()
 * DEĞİL (o, oturum açan tenant_admin'in KENDİ efektif yetkisidir, firmanın
 * ham entitlement'ı değil).
 */
export interface KullaniciFirmaEntitlementsResponseDto {
  capabilityKeys: string[];
}
