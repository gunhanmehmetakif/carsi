/**
 * Randevu dil DTO şemaları — Zod v4 (v1.7 çoklu dil desteği). En az 1 dil zorunlu
 * kuralı (silme/pasifleştirme sırasında) servis katmanında uygulanır.
 */
import { z } from "zod";

export const CreateDilSchema = z.object({
  dilKodu: z.string().min(2).max(10),
  ad: z.string().min(1, "Ad zorunludur").max(100),
  aktif: z.boolean().optional().default(true),
  varsayilan: z.boolean().optional().default(false),
});
export type CreateDilDto = z.infer<typeof CreateDilSchema>;
