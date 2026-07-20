/**
 * Randevu ayarları DTO şemaları — Zod v4 (BACKEND.md §5.4, MODULE-STANDARD §3.1).
 * PRD dosyalar/prd-randevu.md "Ayarlar — /randevu/ayarlar" + "Veri Modeli"
 * (randevu_ayar, randevu_calisma_saati, randevu_tatil).
 */
import { z } from "zod";

const SAAT_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;
const TARIH_REGEX = /^\d{4}-\d{2}-\d{2}$/;

// ---------------------------------------------------------------------------
// PATCH /randevu/ayarlar — genel ayar
// ---------------------------------------------------------------------------
export const PatchRandevuAyarSchema = z
  .object({
    randevuSuresiDk: z.union([z.literal(15), z.literal(30), z.literal(45), z.literal(60)]).optional(),
    cokluCalisanAcik: z.boolean().optional(),
    onayModu: z.enum(["otomatik", "manuel"] as const).optional(),
    varsayilanDil: z.string().min(2).max(10).optional(),
    spamPenceresiGun: z.coerce.number().int().min(0).max(365).optional(),
    randevuOncedenAlmaDk: z.coerce.number().int().min(0).max(10080).optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: "En az bir alan güncellenmeli" });

export type PatchRandevuAyarDto = z.infer<typeof PatchRandevuAyarSchema>;

// ---------------------------------------------------------------------------
// PUT /randevu/ayarlar/calisma-saatleri — haftanın TAMAMI tek seferde değişir
// ---------------------------------------------------------------------------
export const CalismaSaatiAralikSchema = z
  .object({
    gun: z.coerce.number().int().min(0).max(6),
    baslangic: z.string().regex(SAAT_REGEX, "HH:mm formatında olmalı"),
    bitis: z.string().regex(SAAT_REGEX, "HH:mm formatında olmalı"),
  })
  .refine((d) => d.bitis > d.baslangic, {
    message: "Bitiş saati başlangıçtan sonra olmalı",
    path: ["bitis"],
  });

export const PutCalismaSaatleriSchema = z.object({
  aralikar: z.array(CalismaSaatiAralikSchema).max(200),
});

export type PutCalismaSaatleriDto = z.infer<typeof PutCalismaSaatleriSchema>;

// ---------------------------------------------------------------------------
// POST /randevu/ayarlar/tatiller
// ---------------------------------------------------------------------------
export const CreateTatilSchema = z.object({
  tarih: z.string().regex(TARIH_REGEX, "YYYY-MM-DD formatında olmalı"),
  aciklama: z.string().max(500).nullable().optional(),
});

export type CreateTatilDto = z.infer<typeof CreateTatilSchema>;

// ---------------------------------------------------------------------------
// GET /randevu/takvim?ay= — GET /randevu/gun?tarih=
// ---------------------------------------------------------------------------
export const TakvimQuerySchema = z.object({
  ay: z.string().regex(/^\d{4}-\d{2}$/, "YYYY-MM formatında olmalı"),
});
export type TakvimQuery = z.infer<typeof TakvimQuerySchema>;

export const GunQuerySchema = z.object({
  tarih: z.string().regex(TARIH_REGEX, "YYYY-MM-DD formatında olmalı"),
});
export type GunQuery = z.infer<typeof GunQuerySchema>;
