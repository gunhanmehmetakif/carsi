/**
 * Ürün DTO şemaları (Zod) — qr_urun tablosu (SCHEMA.md §4.2).
 * Ürün görseli ayrı endpoint'te yüklenir (POST /qr/urunler/:id/gorsel).
 */
import { z } from "zod";

export const UrunOlusturSchema = z.object({
  ad: z
    .string()
    .min(1, "Ad zorunludur")
    .max(200, "Ad en fazla 200 karakter olabilir"),
  aciklama: z.string().optional(),
  fiyat: z.number().positive("Fiyat sıfırdan büyük olmalıdır"),
  kategoriId: z.string().uuid("Geçersiz kategori ID"),
  durum: z.enum(["gorunur", "tukendi", "gizli"]).default("gorunur"),
  sira: z.number().int("Sıra tam sayı olmalıdır").default(0),
  gorselUrl: z.string().optional(), // Opsiyonel — ayrı endpoint ile upload sonrası set edilir
});
export type UrunOlusturDto = z.infer<typeof UrunOlusturSchema>;

export const UrunGuncelleSchema = z.object({
  ad: z
    .string()
    .min(1, "Ad zorunludur")
    .max(200, "Ad en fazla 200 karakter olabilir")
    .optional(),
  aciklama: z.string().optional(),
  fiyat: z.number().positive("Fiyat sıfırdan büyük olmalıdır").optional(),
  kategoriId: z.string().uuid("Geçersiz kategori ID").optional(),
  durum: z.enum(["gorunur", "tukendi", "gizli"]).optional(),
  sira: z.number().int("Sıra tam sayı olmalıdır").optional(),
  gorselUrl: z.string().optional(),
});
export type UrunGuncelleDto = z.infer<typeof UrunGuncelleSchema>;
