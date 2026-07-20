/**
 * Randevu etiket DTO şemaları — Zod v4 (v1.8 etiketleme).
 */
import { z } from "zod";

const HEX_RENK_REGEX = /^#[0-9a-fA-F]{6}$/;

export const CreateEtiketSchema = z.object({
  ad: z.string().min(1, "Ad zorunludur").max(100),
  renk: z.string().regex(HEX_RENK_REGEX, "#RRGGBB formatında olmalı").nullable().optional(),
  sira: z.coerce.number().int().min(0).optional().default(0),
  aktif: z.boolean().optional().default(true),
});
export type CreateEtiketDto = z.infer<typeof CreateEtiketSchema>;

export const UpdateEtiketSchema = z
  .object({
    ad: z.string().min(1).max(100).optional(),
    renk: z.string().regex(HEX_RENK_REGEX, "#RRGGBB formatında olmalı").nullable().optional(),
    sira: z.coerce.number().int().min(0).optional(),
    aktif: z.boolean().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: "En az bir alan güncellenmeli" });
export type UpdateEtiketDto = z.infer<typeof UpdateEtiketSchema>;
