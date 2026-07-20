/**
 * KVKK metin DTO şemaları — R2'de yalnız TEMEL "yayında metni getir / yeni sürüm
 * yayınla" mekaniği kurulur (randevu oluşturma/düzenleme akışı buna bağımlı —
 * R2/R3 sıralama kararı, bkz. checkpoint raporu). Sürüm geçmişi detay ucu, platform
 * varsayılan süper-admin ekranı ve eksik-çeviri uyarısı R3 kapsamındadır.
 */
import { z } from "zod";

export const KvkkQuerySchema = z.object({
  dil: z.string().min(2).max(10).optional(),
});
export type KvkkQuery = z.infer<typeof KvkkQuerySchema>;

export const CreateKvkkMetinSchema = z.object({
  tur: z.enum(["aydinlatma", "acik_riza"]),
  icerik: z.string().trim().min(1, "İçerik boş olamaz").max(20000),
  dilKodu: z.string().min(2).max(10).optional().default("tr"),
});
export type CreateKvkkMetinDto = z.infer<typeof CreateKvkkMetinSchema>;
