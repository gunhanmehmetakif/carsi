/**
 * Kategori DTO şemaları (Zod) — qr_kategori tablosu (SCHEMA.md §4.1).
 */
import { z } from "zod";

export const KategoriOlusturSchema = z.object({
  ad: z
    .string()
    .min(1, "Ad zorunludur")
    .max(100, "Ad en fazla 100 karakter olabilir"),
  sira: z.number().int("Sıra tam sayı olmalıdır").default(0),
  gorunur: z.boolean().default(true),
});
export type KategoriOlusturDto = z.infer<typeof KategoriOlusturSchema>;

export const KategoriGuncelleSchema = z.object({
  ad: z
    .string()
    .min(1, "Ad zorunludur")
    .max(100, "Ad en fazla 100 karakter olabilir")
    .optional(),
  sira: z.number().int("Sıra tam sayı olmalıdır").optional(),
  gorunur: z.boolean().optional(),
});
export type KategoriGuncelleDto = z.infer<typeof KategoriGuncelleSchema>;
