/**
 * Bildirim/Push zod şemaları — istek gövdesi doğrulama (BACKEND.md §5.4-5.5).
 */
import { z } from "zod";

export const PushAboneSchema = z.object({
  endpoint: z.string().url("Geçerli bir push endpoint URL'i girin"),
  keys: z.object({
    p256dh: z.string().min(1, "p256dh boş olamaz"),
    auth: z.string().min(1, "auth boş olamaz"),
  }),
});
export type PushAboneRequestDto = z.infer<typeof PushAboneSchema>;

export const PushAbonelikIptalSchema = z.object({
  endpoint: z.string().url("Geçerli bir push endpoint URL'i girin"),
});
export type PushAbonelikIptalRequestDto = z.infer<typeof PushAbonelikIptalSchema>;
