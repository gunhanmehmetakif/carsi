/**
 * Ortak DTO parçaları — birden çok endpoint grubunun paylaştığı şekiller.
 * Yalnızca TİP sözleşmesi (BACKEND.md §5.5). Controller/handler bu fazda yazılmaz.
 */
import type {
  UserRol,
  TenantDurum,
  TenantModuleDurum,
} from "../enums.js";

/** Kullanıcı özet DTO'su (liste/tablo gösterimi). */
export interface UserOzetDto {
  id: string;
  ad: string;
  eposta: string;
  rol: UserRol;
  /** tenant_id NULL → platform_admin. */
  tenantId: string | null;
  ikiFaAktif: boolean;
  sonGirisAt: string | null;
  /** Soft-delete: null = aktif. */
  deletedAt: string | null;
  createdAt: string;
}

/** Firma özet DTO'su (liste). */
export interface FirmaOzetDto {
  id: string;
  ad: string;
  slug: string;
  logoUrl: string | null;
  durum: TenantDurum;
  kullaniciLimiti: number;
  /** Aktif (soft-delete edilmemiş) kullanıcı sayısı. */
  aktifKullaniciSayisi: number;
  /** Aktif modül (entitlement) sayısı. */
  modulSayisi: number;
  createdAt: string;
}

/** Davet/kurulum linki yanıtı — admin'e gösterilir, otomatik mail YOK (prd.md). */
export interface DavetLinkiDto {
  /** my.kodbox.com.tr/kurulum/<token> */
  kurulumLinki: string;
  /** ISO tarih — link son kullanma (öneri 72s). */
  expiresAt: string;
}

/** Bir firmanın bir modüle dair durumu (kaldırma 3 mod). */
export interface TenantModuleDto {
  moduleId: string;
  durum: TenantModuleDurum;
  removedAt: string | null;
}
