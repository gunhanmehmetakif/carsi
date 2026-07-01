/**
 * Duyuru DTO şemaları — Zod v4 (BACKEND.md §5.4, MODULE-STANDARD §3.1).
 * shared-types'ta duyuru DTO'su yok; kendi modülümüzde tanımlıyoruz.
 *
 * Zod v4 not: required_error → error, errorMap → error (bkz. Zod v4 değişiklikleri).
 */
import { z } from "zod";

// ---------------------------------------------------------------------------
// CreateDuyuruSchema
// ---------------------------------------------------------------------------
export const CreateDuyuruSchema = z.object({
  baslik: z
    .string({ error: "Başlık zorunludur" })
    .min(1, "Başlık en az 1 karakter olmalıdır")
    .max(500, "Başlık en fazla 500 karakter olabilir"),
  icerik: z
    .string()
    .max(50_000, "İçerik en fazla 50.000 karakter olabilir")
    .nullable()
    .optional(),
  durum: z
    .enum(["aktif", "taslak"] as const, {
      error: "Durum 'aktif' veya 'taslak' olmalıdır",
    })
    .optional()
    .default("taslak"),
});

export type CreateDuyuruDto = z.infer<typeof CreateDuyuruSchema>;

// ---------------------------------------------------------------------------
// UpdateDuyuruSchema
// ---------------------------------------------------------------------------
export const UpdateDuyuruSchema = z
  .object({
    baslik: z
      .string()
      .min(1, "Başlık en az 1 karakter olmalıdır")
      .max(500, "Başlık en fazla 500 karakter olabilir")
      .optional(),
    icerik: z
      .string()
      .max(50_000, "İçerik en fazla 50.000 karakter olabilir")
      .nullable()
      .optional(),
    durum: z
      .enum(["aktif", "taslak"] as const, {
        error: "Durum 'aktif' veya 'taslak' olmalıdır",
      })
      .optional(),
  })
  .refine(
    (data) =>
      data.baslik !== undefined ||
      data.icerik !== undefined ||
      data.durum !== undefined,
    { message: "En az bir alan güncellenmeli" },
  );

export type UpdateDuyuruDto = z.infer<typeof UpdateDuyuruSchema>;

// ---------------------------------------------------------------------------
// ListeDuyuruQuery — opsiyonel filtreleme
// ---------------------------------------------------------------------------
export const ListeDuyuruQuerySchema = z.object({
  durum: z.enum(["aktif", "taslak"] as const).optional(),
  q: z.string().max(200).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type ListeDuyuruQuery = z.infer<typeof ListeDuyuruQuerySchema>;
