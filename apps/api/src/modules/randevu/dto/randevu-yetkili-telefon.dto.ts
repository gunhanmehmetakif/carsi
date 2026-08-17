/**
 * Yetkili telefon DTO şemaları — Zod v4 (prd-randevu-n8n.md §4.3).
 * Firma (tenant_admin) Randevu > Ayarlar'dan yetkili personel numaralarını yönetir.
 * Numara E.164'e normalize edilip şifreli + hmac saklanır (servis katmanında).
 *
 * Not: Numaranın KENDİSİ güncellenemez (hmac/uniqueness değişir) — değiştirmek için
 * sil + yeniden ekle. Güncelleme yalnız etiket (`ad`) ve `aktif` bayrağı içindir.
 */
import { z } from "zod";

export const CreateYetkiliTelefonSchema = z.object({
  telefon: z.string().min(1, "Telefon zorunludur").max(20),
  ad: z.string().max(200).nullish(),
  aktif: z.boolean().optional().default(true),
});
export type CreateYetkiliTelefonDto = z.infer<typeof CreateYetkiliTelefonSchema>;

export const UpdateYetkiliTelefonSchema = z
  .object({
    ad: z.string().max(200).nullish(),
    aktif: z.boolean().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: "En az bir alan güncellenmeli" });
export type UpdateYetkiliTelefonDto = z.infer<typeof UpdateYetkiliTelefonSchema>;
