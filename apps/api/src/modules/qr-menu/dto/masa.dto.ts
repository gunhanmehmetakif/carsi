/**
 * Masa DTO şemaları (Zod) — qr_masa tablosu (SCHEMA.md §4.3).
 * masaKodu immutable'dır (QR kırılmasın — SCHEMA.md §0.1.1 notları).
 */
import { z } from "zod";

export const MasaOlusturSchema = z.object({
  ad: z
    .string()
    .min(1, "Ad zorunludur")
    .max(50, "Ad en fazla 50 karakter olabilir"),
  // Opsiyonel: verilmezse backend `ad`'dan benzersiz üretir (bkz. olusturMasa).
  // Verilirse format doğrulanır; QR kırılmasın diye sonradan değiştirilemez.
  masaKodu: z
    .string()
    .min(1, "Masa kodu zorunludur")
    .max(50, "Masa kodu en fazla 50 karakter olabilir")
    .regex(
      /^[a-z0-9-]+$/,
      "Masa kodu yalnız küçük harf, rakam ve tire içerebilir",
    )
    .optional(),
});
export type MasaOlusturDto = z.infer<typeof MasaOlusturSchema>;

/** masaKodu immutable; yalnız ad güncellenebilir. */
export const MasaGuncelleSchema = z.object({
  ad: z
    .string()
    .min(1, "Ad zorunludur")
    .max(50, "Ad en fazla 50 karakter olabilir"),
});
export type MasaGuncelleDto = z.infer<typeof MasaGuncelleSchema>;
