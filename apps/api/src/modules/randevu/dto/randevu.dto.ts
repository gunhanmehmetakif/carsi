/**
 * Randevu CRUD + yaşam döngüsü DTO şemaları — Zod v4 (BACKEND.md §5.4).
 * Kanonik sözleşme: dosyalar/prd-randevu.md "API Sözleşmesi" + "Veri Modeli".
 *
 * KVKK onay alanları (aydinlatmaOnay/aydinlatmaMetinId/acikRizaOnay/acikRizaMetinId)
 * burada yalnız TİP olarak doğrulanır; "onaylanmadan kayıt yapılamaz" iş kuralı ve
 * "özel nitelikli sebep → açık rıza zorunlu" kararı servis katmanındadır (DB'den
 * sebep okunmadan bilinemez) — BACKEND.md §5.2 modül-özel kodları (AYDINLATMA_ONAY_YOK,
 * ACIK_RIZA_YOK) orada fırlatılır.
 */
import { z } from "zod";

const SAAT_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;
const TARIH_REGEX = /^\d{4}-\d{2}-\d{2}$/;

// ---------------------------------------------------------------------------
// POST /randevu
// ---------------------------------------------------------------------------
export const CreateRandevuSchema = z.object({
  ad: z.string().trim().min(1, "Ad zorunludur").max(100),
  soyad: z.string().trim().min(1, "Soyad zorunludur").max(100),
  telefon: z.string().min(1, "Telefon zorunludur"),
  sebepId: z.string().uuid().nullable().optional(),
  digerSebep: z.string().trim().max(500).nullable().optional(),
  tarih: z.string().regex(TARIH_REGEX, "YYYY-MM-DD formatında olmalı"),
  saat: z.string().regex(SAAT_REGEX, "HH:mm formatında olmalı"),
  calisanId: z.string().uuid().nullable().optional(),
  not: z.string().trim().max(500).nullable().optional(),
  etiketIdler: z.array(z.string().uuid()).max(20).optional().default([]),
  cakismayaIzin: z.boolean().optional().default(false),
  aydinlatmaOnay: z.boolean(),
  aydinlatmaMetinId: z.string().uuid("Geçersiz aydınlatma metni referansı"),
  acikRizaOnay: z.boolean().optional(),
  acikRizaMetinId: z.string().uuid().nullable().optional(),
});
export type CreateRandevuDto = z.infer<typeof CreateRandevuSchema>;

// ---------------------------------------------------------------------------
// PATCH /randevu/:id — tüm alanlar opsiyonel, yalnız gönderilen değişir
// ---------------------------------------------------------------------------
export const UpdateRandevuSchema = z
  .object({
    ad: z.string().trim().min(1).max(100).optional(),
    soyad: z.string().trim().min(1).max(100).optional(),
    telefon: z.string().min(1).optional(),
    sebepId: z.string().uuid().nullable().optional(),
    digerSebep: z.string().trim().max(500).nullable().optional(),
    tarih: z.string().regex(TARIH_REGEX, "YYYY-MM-DD formatında olmalı").optional(),
    saat: z.string().regex(SAAT_REGEX, "HH:mm formatında olmalı").optional(),
    calisanId: z.string().uuid().nullable().optional(),
    not: z.string().trim().max(500).nullable().optional(),
    etiketIdler: z.array(z.string().uuid()).max(20).optional(),
    cakismayaIzin: z.boolean().optional(),
    acikRizaOnay: z.boolean().optional(),
    acikRizaMetinId: z.string().uuid().nullable().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: "En az bir alan güncellenmeli" });
export type UpdateRandevuDto = z.infer<typeof UpdateRandevuSchema>;

// ---------------------------------------------------------------------------
// POST /randevu/:id/reddet — ops. sebep (yalnız audit meta'da tutulur)
// ---------------------------------------------------------------------------
export const ReddetRandevuSchema = z.object({
  sebep: z.string().trim().max(500).nullable().optional(),
});
export type ReddetRandevuDto = z.infer<typeof ReddetRandevuSchema>;

// ---------------------------------------------------------------------------
// POST /randevu/:id/tamamla — tamamlama notu + ops. takip randevusu
// ---------------------------------------------------------------------------
export const TamamlaRandevuSchema = z.object({
  tamamlamaNotu: z.string().trim().max(1000).nullable().optional(),
  takipRandevusu: z
    .object({
      tarih: z.string().regex(TARIH_REGEX, "YYYY-MM-DD formatında olmalı"),
      saat: z.string().regex(SAAT_REGEX, "HH:mm formatında olmalı"),
      sebepId: z.string().uuid().nullable().optional(),
    })
    .nullable()
    .optional(),
});
export type TamamlaRandevuDto = z.infer<typeof TamamlaRandevuSchema>;

// ---------------------------------------------------------------------------
// POST /randevu/:id/gelmedi — basit onay + ops. not
// ---------------------------------------------------------------------------
export const GelmediRandevuSchema = z.object({
  not: z.string().trim().max(1000).nullable().optional(),
});
export type GelmediRandevuDto = z.infer<typeof GelmediRandevuSchema>;

// ---------------------------------------------------------------------------
// GET /randevu/liste
// ---------------------------------------------------------------------------
export const ListeRandevuQuerySchema = z.object({
  sayfa: z.coerce.number().int().min(1).optional().default(1),
  adet: z.coerce.number().int().min(1).max(100).optional().default(20),
  durum: z.enum(["beklemede", "aktif", "tamamlandi", "gelmedi", "iptal"]).optional(),
  kaynak: z.enum(["panel", "api"]).optional(),
  siralama: z.enum(["tarih_desc", "tarih_asc"]).optional().default("tarih_desc"),
  baslangic: z.string().regex(TARIH_REGEX).optional(),
  bitis: z.string().regex(TARIH_REGEX).optional(),
  // Çoklu etiket filtresi (OR): ?etiketIds=a&etiketIds=b veya ?etiketIds=a,b.
  // Query string tekil/dizi/CSV gelebildiğinden normalize edilir.
  etiketIds: z
    .preprocess((v) => {
      if (v === undefined || v === null || v === "") return undefined;
      const arr = Array.isArray(v) ? v : String(v).split(",");
      return arr.map((s) => String(s).trim()).filter(Boolean);
    }, z.array(z.string().uuid()).max(20))
    .optional(),
  calisanId: z.string().uuid().optional(),
  q: z.string().trim().max(200).optional(),
});
export type ListeRandevuQuery = z.infer<typeof ListeRandevuQuerySchema>;

// ---------------------------------------------------------------------------
// GET /randevu/talepler
// ---------------------------------------------------------------------------
export const TalepRandevuQuerySchema = z.object({
  sayfa: z.coerce.number().int().min(1).optional().default(1),
  adet: z.coerce.number().int().min(1).max(100).optional().default(20),
});
export type TalepRandevuQuery = z.infer<typeof TalepRandevuQuerySchema>;
