/**
 * Public randevu DTO şemaları — Zod v4 (PRD §"Public API Endpoint'leri", R4).
 * Tüm GET uçları isteğe bağlı `?dil=` alır (verilmezse `varsayilan_dil`).
 */
import { z } from "zod";
import { DESTEKLENEN_DIL_KODLARI } from "../lib/dil-sabitleri";

const SAAT_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;
const TARIH_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const PublicDilQuerySchema = z.object({
  dil: z.enum(DESTEKLENEN_DIL_KODLARI).optional(),
});
export type PublicDilQuery = z.infer<typeof PublicDilQuerySchema>;

export const PublicMusaitSaatlerQuerySchema = z.object({
  tarih: z.string().regex(TARIH_REGEX, "YYYY-MM-DD formatında olmalı"),
  dil: z.enum(DESTEKLENEN_DIL_KODLARI).optional(),
});
export type PublicMusaitSaatlerQuery = z.infer<typeof PublicMusaitSaatlerQuerySchema>;

// ---------------------------------------------------------------------------
// POST /public/randevu
// ---------------------------------------------------------------------------
export const CreatePublicRandevuSchema = z.object({
  ad: z.string().trim().min(1, "Ad zorunludur").max(100),
  soyad: z.string().trim().min(1, "Soyad zorunludur").max(100),
  telefon: z.string().min(1, "Telefon zorunludur"),
  sebepId: z.string().uuid().nullable().optional(),
  digerSebep: z.string().trim().max(500).nullable().optional(),
  tarih: z.string().regex(TARIH_REGEX, "YYYY-MM-DD formatında olmalı"),
  saat: z.string().regex(SAAT_REGEX, "HH:mm formatında olmalı"),
  calisanId: z.string().uuid().nullable().optional(),
  not: z.string().trim().max(500).nullable().optional(),
  dil: z.enum(DESTEKLENEN_DIL_KODLARI).optional(),
  etiketIdler: z.array(z.string().uuid()).max(20).optional().default([]),
  aydinlatmaOnay: z.boolean(),
  aydinlatmaMetinId: z.string().uuid("Geçersiz aydınlatma metni referansı"),
  acikRizaOnay: z.boolean().optional(),
  acikRizaMetinId: z.string().uuid().nullable().optional(),
  turnstileToken: z.string().min(1, "Turnstile token zorunludur").optional(),
});
export type CreatePublicRandevuDto = z.infer<typeof CreatePublicRandevuSchema>;
