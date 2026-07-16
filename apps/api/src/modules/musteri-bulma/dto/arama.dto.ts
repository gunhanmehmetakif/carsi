/**
 * Müşteri Bulma DTO şemaları — Zod v4 (BACKEND.md §5.4, MODULE-STANDARD §3.1).
 *
 * Not: lat/lng client'tan ALINMAZ — yalnız ilSlug (+ opsiyonel ilceSlug) alınır,
 * server data/tr-konumlar.ts üzerinden resolve eder (maliyet/güvenlik hijyeni:
 * SerpAPI çağrısı ücretli, keyfi koordinat kabul edilmez).
 *
 * `yaricap` KALDIRILDI: SerpAPI `ll` zoom'u sert bir yarıçap sınırı değil, yalnız
 * bir odak ipucuydu — seçilen değer ne olursa olsun başka ilden sonuç dönebiliyordu.
 * Coğrafi kısıt artık dönen adres üzerinden uygulanıyor (musteri-bulma.konum.ts),
 * dolayısıyla kullanıcıya anlamı olmayan bir seçim sorulmuyor.
 */
import { z } from "zod";

// ---------------------------------------------------------------------------
// CreateAramaSchema
// ---------------------------------------------------------------------------
export const CreateAramaSchema = z.object({
  sektor: z
    .string({ error: "Sektör/işletme tipi zorunludur" })
    .min(2, "Sektör en az 2 karakter olmalıdır")
    .max(100, "Sektör en fazla 100 karakter olabilir"),
  ilSlug: z.string({ error: "İl zorunludur" }).min(1),
  /** Boş/atlanmış → il geneli arama: ilin tüm ilçeleri taranır. */
  ilceSlug: z.string().min(1).optional(),
});

export type CreateAramaDto = z.infer<typeof CreateAramaSchema>;

// ---------------------------------------------------------------------------
// ListeAramaQuery — sayfalı geçmiş listesi
// ---------------------------------------------------------------------------
export const ListeAramaQuerySchema = z.object({
  durum: z.enum(["bekliyor", "calisiyor", "tamamlandi", "hata"] as const).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type ListeAramaQuery = z.infer<typeof ListeAramaQuerySchema>;

// ---------------------------------------------------------------------------
// Export query
// ---------------------------------------------------------------------------
export const ExportAramaQuerySchema = z.object({
  format: z.enum(["excel", "csv"] as const, { error: "Format 'excel' veya 'csv' olmalıdır" }),
});

export type ExportAramaQuery = z.infer<typeof ExportAramaQuerySchema>;
