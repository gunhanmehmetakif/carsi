/**
 * Randevu sebebi + çeviri DTO şemaları — Zod v4.
 * PRD "Ayarlar → Sebepler" + "randevu_sebep" / "randevu_sebep_ceviri" (v1.7 i18n).
 */
import { z } from "zod";
import { DESTEKLENEN_DIL_KODLARI } from "../lib/dil-sabitleri";

// ---------------------------------------------------------------------------
// randevu_sebep — CRUD
// ---------------------------------------------------------------------------
export const CreateSebepSchema = z.object({
  ad: z.string().min(1, "Ad zorunludur").max(200),
  sira: z.coerce.number().int().min(0).optional().default(0),
  aktif: z.boolean().optional().default(true),
  /** KVKK özel nitelikli (sağlık) veri — true ise randevuda açık rıza zorunlu olur. */
  ozelNitelikli: z.boolean().optional().default(false),
});
export type CreateSebepDto = z.infer<typeof CreateSebepSchema>;

export const UpdateSebepSchema = z
  .object({
    ad: z.string().min(1).max(200).optional(),
    sira: z.coerce.number().int().min(0).optional(),
    aktif: z.boolean().optional(),
    ozelNitelikli: z.boolean().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: "En az bir alan güncellenmeli" });
export type UpdateSebepDto = z.infer<typeof UpdateSebepSchema>;

// ---------------------------------------------------------------------------
// randevu_sebep_ceviri — dil başına sebep adı (upsert)
// ---------------------------------------------------------------------------
export const UpsertSebepCeviriSchema = z.object({
  sebepId: z.string().uuid("Geçerli bir sebep id'si olmalı"),
  dilKodu: z.enum(DESTEKLENEN_DIL_KODLARI),
  ad: z.string().min(1).max(200),
});
export type UpsertSebepCeviriDto = z.infer<typeof UpsertSebepCeviriSchema>;

export const ListeSebepCeviriQuerySchema = z.object({
  sebepId: z.string().uuid("Geçerli bir sebep id'si olmalı"),
});
export type ListeSebepCeviriQuery = z.infer<typeof ListeSebepCeviriQuerySchema>;
