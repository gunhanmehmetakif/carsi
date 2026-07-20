/**
 * Randevu çalışan/hizmet sağlayıcı DTO şemaları — Zod v4 (v1.7 çoklu çalışan).
 */
import { z } from "zod";

export const CreateCalisanSchema = z.object({
  ad: z.string().min(1, "Ad zorunludur").max(200),
  sira: z.coerce.number().int().min(0).optional().default(0),
  aktif: z.boolean().optional().default(true),
});
export type CreateCalisanDto = z.infer<typeof CreateCalisanSchema>;

export const UpdateCalisanSchema = z
  .object({
    ad: z.string().min(1).max(200).optional(),
    sira: z.coerce.number().int().min(0).optional(),
    aktif: z.boolean().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: "En az bir alan güncellenmeli" });
export type UpdateCalisanDto = z.infer<typeof UpdateCalisanSchema>;
