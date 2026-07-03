/**
 * QR Menü ayarları DTO şeması (Zod) — qr_menu_ayarlari tablosu.
 * Tenant başına tek satır; ilk kullanım: misafir açılış animasyonu aç/kapat + tür seçimi.
 */
import { z } from "zod";

/** Bilinen açılış animasyonu anahtarları — yeni animasyon eklenince buraya eklenir. */
export const ACILIS_ANIMASYON_ANAHTARLARI = ["coffee-love"] as const;

export const AyarlarGuncelleSchema = z.object({
  acilisAnimasyonuAktif: z.boolean(),
  acilisAnimasyonuTuru: z.enum(ACILIS_ANIMASYON_ANAHTARLARI),
});
export type AyarlarGuncelleDto = z.infer<typeof AyarlarGuncelleSchema>;
