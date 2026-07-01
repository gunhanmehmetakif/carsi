/**
 * Tenant — Firma profili DTO sözleşmesi (tenant_admin) — BACKEND.md §5.5.
 * Endpoints: GET/PATCH /firma/profil (logo/ad; slug salt-okunur/immutable).
 */
import type { TenantDurum } from "../enums.js";

/** GET /firma/profil — kendi firmasının görünür profili. */
export interface FirmaProfilDto {
  id: string;
  ad: string;
  /** Salt-okunur (immutable; QR + subdomain bağı). */
  slug: string;
  logoUrl: string | null;
  durum: TenantDurum;
  kullaniciLimiti: number;
  aktifKullaniciSayisi: number;
}

/** PATCH /firma/profil — yalnız ad + logo. */
export interface UpdateFirmaProfilRequestDto {
  ad?: string;
  logoUrl?: string | null;
}
