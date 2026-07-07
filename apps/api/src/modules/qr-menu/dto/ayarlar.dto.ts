/**
 * QR Menü ayarları DTO şeması (Zod) — qr_menu_ayarlari tablosu.
 * Tenant başına tek satır; ilk kullanım: misafir açılış animasyonu aç/kapat + tür seçimi.
 * Garson çağrı sesi (2 alan izin + 1 varsayılan ses türü) burada 1. katman (firma) olarak durur.
 */
import { z } from "zod";

/** Bilinen açılış animasyonu anahtarları — yeni animasyon eklenince buraya eklenir. */
export const ACILIS_ANIMASYON_ANAHTARLARI = ["coffee-love"] as const;

/**
 * Bildirim sesi registry ile birebir (apps/web/src/lib/notifications/sounds.ts
 * SOUND_REGISTRY) — tek doğruluk kaynağı burası, frontend anahtarları buradan türetir.
 */
export const QR_BILDIRIM_SESLERI = ["bildirim", "yumusak", "dikkat"] as const;

export const AyarlarGuncelleSchema = z.object({
  acilisAnimasyonuAktif: z.boolean(),
  acilisAnimasyonuTuru: z.enum(ACILIS_ANIMASYON_ANAHTARLARI),
  garsonSesliAnonsIzin: z.boolean(),
  garsonBildirimSesiIzin: z.boolean(),
  garsonBildirimSesiTuru: z.enum(QR_BILDIRIM_SESLERI),
});
export type AyarlarGuncelleDto = z.infer<typeof AyarlarGuncelleSchema>;

/**
 * Garson çağrı sesi — 2. katman (hesap bazlı kullanıcı tercihi). `.partial()`:
 * gönderilmeyen alan değiştirilmez; gönderilip `null` olan alan firma
 * varsayılanına döner (bkz. qr-menu.service.ts getirGarsonSesAyarlari —
 * Model B etkin değer hesabı). UI tek seferde tek alan gönderir.
 */
export const GarsonSesTercihiSchema = z
  .object({
    sesliAnons: z.boolean().nullable(),
    bildirimSesi: z.boolean().nullable(),
    bildirimSesiTuru: z.enum(QR_BILDIRIM_SESLERI).nullable(),
  })
  .partial();
export type GarsonSesTercihiDto = z.infer<typeof GarsonSesTercihiSchema>;
