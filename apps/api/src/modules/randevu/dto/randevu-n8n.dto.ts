/**
 * n8n/otomasyon API DTO şemaları — Zod v4 (prd-randevu-n8n.md §5).
 * Oluşturma alan kuralları public/panel ile AYNI (CreatePublicRandevuSchema'dan
 * türetilir; `turnstileToken` çıkar, `talepEdenTelefon` eklenir). Tip-özel
 * gereksinimler (ör. isim aramada tarih penceresi) SERVİSTE doğru hata koduyla
 * zorlanır — Zod yalnız temel şekli doğrular.
 */
import { z } from "zod";
import { CreatePublicRandevuSchema } from "./randevu-public.dto";

const TARIH_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const DURUMLAR = ["beklemede", "aktif", "tamamlandi", "gelmedi", "iptal"] as const;

/** §5.1 POST /yetki-kontrol — numara yetkili mi? (K1 muaf) */
export const YetkiKontrolSchema = z.object({
  telefon: z.string().min(1, "Telefon zorunludur").max(20),
});
export type YetkiKontrolDto = z.infer<typeof YetkiKontrolSchema>;

/** §5.2 POST / — randevu oluştur (K1). Alan kuralları CreatePublicRandevuSchema ile aynı. */
export const CreateN8nRandevuSchema = CreatePublicRandevuSchema.omit({ turnstileToken: true }).extend({
  talepEdenTelefon: z.string().min(1, "Yetkili telefon zorunludur").max(20),
});
export type CreateN8nRandevuDto = z.infer<typeof CreateN8nRandevuSchema>;

/** §5.3 POST /iptal — id VEYA telefon+tarih (Karar 4; hedefleme serviste ayrıştırılır). */
export const N8nIptalSchema = z.object({
  talepEdenTelefon: z.string().min(1).max(20),
  id: z.string().uuid().optional(),
  telefon: z.string().max(20).optional(),
  tarih: z.string().regex(TARIH_REGEX).optional(),
});
export type N8nIptalDto = z.infer<typeof N8nIptalSchema>;

/** §5.4 GET /ara — 3 mod (tarih | telefon | isim). Tip-özel zorunluluk serviste. */
export const N8nAraQuerySchema = z.object({
  talepEdenTelefon: z.string().min(1).max(20),
  tip: z.enum(["tarih", "telefon", "isim"]),
  baslangic: z.string().regex(TARIH_REGEX).optional(),
  bitis: z.string().regex(TARIH_REGEX).optional(),
  telefon: z.string().max(20).optional(),
  q: z.string().max(100).optional(),
  durum: z.enum(DURUMLAR).optional(),
  sayfa: z.coerce.number().int().min(1).optional().default(1),
  adet: z.coerce.number().int().min(1).max(100).optional().default(20),
});
export type N8nAraQuery = z.infer<typeof N8nAraQuerySchema>;

/** §5.5 GET /rapor — 2 tarih aralıklı özet (K1 muaf; PII yok). */
export const N8nRaporQuerySchema = z.object({
  baslangic: z.string().regex(TARIH_REGEX).optional(),
  bitis: z.string().regex(TARIH_REGEX).optional(),
  detay: z.coerce.boolean().optional().default(false),
});
export type N8nRaporQuery = z.infer<typeof N8nRaporQuerySchema>;

/** §5.6 POST /gun-blokla — gün blokla + o günün verisini döndür (Karar 3). */
export const N8nGunBloklaSchema = z.object({
  talepEdenTelefon: z.string().min(1).max(20),
  tarih: z.string().regex(TARIH_REGEX, "YYYY-MM-DD formatında olmalı"),
  aciklama: z.string().max(200).nullish(),
  iptalEt: z.boolean().optional().default(false),
});
export type N8nGunBloklaDto = z.infer<typeof N8nGunBloklaSchema>;

/** §5.7 DELETE /gun-blokla — gün bloğunu kaldır (K1). */
export const N8nGunBlokKaldirQuerySchema = z.object({
  talepEdenTelefon: z.string().min(1).max(20),
  tarih: z.string().regex(TARIH_REGEX, "YYYY-MM-DD formatında olmalı"),
});
export type N8nGunBlokKaldirQuery = z.infer<typeof N8nGunBlokKaldirQuerySchema>;

/** §5.8 opsiyonel yardımcı okumalar — dil parametresi (public ile aynı). */
export const N8nDilQuerySchema = z.object({ dil: z.string().max(5).optional() });
export type N8nDilQuery = z.infer<typeof N8nDilQuerySchema>;

export const N8nMusaitSaatlerQuerySchema = z.object({
  tarih: z.string().regex(TARIH_REGEX, "YYYY-MM-DD formatında olmalı"),
  dil: z.string().max(5).optional(),
});
export type N8nMusaitSaatlerQuery = z.infer<typeof N8nMusaitSaatlerQuerySchema>;
