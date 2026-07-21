/**
 * FirmalarModule — Zod doğrulama şemaları (BACKEND.md §5.4, §5.5).
 * ZodValidationPipe ile controller katmanında kullanılır.
 *
 * Yasaklı subdomain listesi (prd.md §Frontend Mimari & URL Yapısı):
 * [my, admin, www, api, app, static, cdn, mail]
 *
 * Slug kuralı (SCHEMA.md §1.1): DNS-güvenli, ^[a-z0-9-]+$, immutable.
 */

import { z } from "zod";
import {
  ikinciFaktorShape,
  ikinciFaktorGecerli,
  IKINCI_FAKTOR_MESAJ,
} from "../../../auth/dto/me.dto";

// ---------------------------------------------------------------------------
// Sabitler
// ---------------------------------------------------------------------------

export const YASAKLI_SLUGLAR: ReadonlySet<string> = new Set([
  "my",
  "admin",
  "www",
  "api",
  "app",
  "static",
  "cdn",
  "mail",
]);

/** DNS-güvenli slug deseni: yalnızca küçük harf, rakam ve tire. */
export const SLUG_PATTERN = /^[a-z0-9-]+$/;

/** Capability key deseni: segment.segment[.segment][.*] */
export const CAPABILITY_PATTERN =
  /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*(\.\*)?$/;

// ---------------------------------------------------------------------------
// POST /firmalar
// ---------------------------------------------------------------------------

export const CreateFirmaSchema = z.object({
  ad: z.string().min(1, "Firma adı gerekli").max(200, "Firma adı en fazla 200 karakter"),
  slug: z
    .string()
    .min(2, "Slug en az 2 karakter olmalı")
    .max(63, "Slug en fazla 63 karakter olabilir")
    .regex(SLUG_PATTERN, "Slug yalnızca küçük harf, rakam ve tire içerebilir")
    .refine((s) => !YASAKLI_SLUGLAR.has(s), {
      message: "Bu slug kullanılamaz (yasaklı sistem adı)",
    }),
  logoUrl: z.string().url("Geçerli bir URL giriniz").nullable().optional(),
  kullaniciLimiti: z
    .number()
    .int("Tam sayı olmalı")
    .min(1, "En az 1 kullanıcı limiti belirlenmelidir")
    .max(999, "Kullanıcı limiti 999'u geçemez"),
});

export type CreateFirmaDto = z.infer<typeof CreateFirmaSchema>;

// ---------------------------------------------------------------------------
// PATCH /firmalar/:id
// ---------------------------------------------------------------------------

export const UpdateFirmaSchema = z.object({
  ad: z
    .string()
    .min(1, "Firma adı boş olamaz")
    .max(200, "Firma adı en fazla 200 karakter")
    .optional(),
  logoUrl: z.string().url("Geçerli bir URL giriniz").nullable().optional(),
  kullaniciLimiti: z
    .number()
    .int("Tam sayı olmalı")
    .min(1, "En az 1 kullanıcı limiti")
    .max(999, "Kullanıcı limiti 999'u geçemez")
    .optional(),
});

export type UpdateFirmaDto = z.infer<typeof UpdateFirmaSchema>;

// ---------------------------------------------------------------------------
// DELETE /firmalar/:id — yıkıcı: ad yazma + TOTP (BACKEND.md §5.7)
// ---------------------------------------------------------------------------

export const FirmaSilSchema = z
  .object({
    onayAdi: z.string().min(1, "Onay için firma adını giriniz"),
    ...ikinciFaktorShape,
  })
  .refine(ikinciFaktorGecerli, {
    message: IKINCI_FAKTOR_MESAJ,
    path: ["totpKodu"],
  });

export type FirmaSilDto = z.infer<typeof FirmaSilSchema>;

// ---------------------------------------------------------------------------
// PUT /firmalar/:id/entitlements
// ---------------------------------------------------------------------------

export const UpdateEntitlementsSchema = z.object({
  capabilityKeys: z
    .array(
      z
        .string()
        .min(1, "Capability key boş olamaz")
        .regex(
          CAPABILITY_PATTERN,
          "Geçersiz capability format: <modül>.<kaynak>.<aksiyon> veya joker (qr.*)",
        ),
    )
    .default([]),
});

export type UpdateEntitlementsDto = z.infer<typeof UpdateEntitlementsSchema>;

// ---------------------------------------------------------------------------
// POST /firmalar/:id/moduller/:mid/kaldir
// ---------------------------------------------------------------------------

export const ModulKaldirSchema = z.object({
  mod: z.enum(["silindi", "donduruldu", "gizli"], "mod değeri 'silindi', 'donduruldu' veya 'gizli' olmalıdır"),
  /** Yalnız mod='silindi' için zorunlu — modül adıyla eşleşmeli. */
  onayAdi: z.string().optional(),
  /**
   * Yalnız mod='silindi' için zorunlu — ikinci faktör (TOTP / kurtarma kodu /
   * e-posta kodu + şifre). "En az biri" kontrolü servis katmanında yapılır
   * (yalnız purge modunda zorunlu olduğu için burada refine kullanılmaz).
   */
  ...ikinciFaktorShape,
});

export type ModulKaldirDto = z.infer<typeof ModulKaldirSchema>;

// ---------------------------------------------------------------------------
// PUT /firmalar/:id/moduller/:mid/ayarlar (MODULE-STANDARD "Modül Ayar Şeması")
// Kablo seviyesi: düz key→ilkel değer objesi. Semantik doğrulama (manifest
// ayarSemasi'na göre tip/min/max + bilinmeyen key reddi) servis katmanında.
// ---------------------------------------------------------------------------

export const ModulAyarGuncelleSchema = z.object({
  ayarlar: z.record(
    z.string().min(1),
    z.union([z.number(), z.boolean(), z.string(), z.null()]),
  ),
});

export type ModulAyarGuncelleDto = z.infer<typeof ModulAyarGuncelleSchema>;

// ---------------------------------------------------------------------------
// POST /firmalar/:id/kullanicilar
// ---------------------------------------------------------------------------

export const CreateFirmaKullaniciSchema = z.object({
  ad: z.string().min(1, "Ad gerekli").max(200, "Ad en fazla 200 karakter"),
  eposta: z
    .string()
    .email("Geçerli bir e-posta adresi giriniz")
    .toLowerCase()
    .trim(),
});

export type CreateFirmaKullaniciDto = z.infer<typeof CreateFirmaKullaniciSchema>;

// ---------------------------------------------------------------------------
// Query: GET /firmalar (sayfalama + filtre)
// ---------------------------------------------------------------------------

export const ListeFirmaQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().optional(),
  durum: z.enum(["aktif", "donduruldu"]).optional(),
});

export type ListeFirmaQueryDto = z.infer<typeof ListeFirmaQuerySchema>;

// ---------------------------------------------------------------------------
// Query: GET /firmalar/:id/kullanicilar
// ---------------------------------------------------------------------------

export const ListeKullaniciQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type ListeKullaniciQueryDto = z.infer<typeof ListeKullaniciQuerySchema>;

// ---------------------------------------------------------------------------
// Query: GET /firmalar/:id/moduller/:mid/gunluk (MODULE-STANDARD §1.16)
// ---------------------------------------------------------------------------

export const ModulGunlukQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type ModulGunlukQueryDto = z.infer<typeof ModulGunlukQuerySchema>;

// ---------------------------------------------------------------------------
// Query: GET /firmalar/:id/moduller/:mid/rapor (MODULE-STANDARD §1.16)
// ---------------------------------------------------------------------------

export const ModulRaporQuerySchema = z.object({
  aralik: z.enum(["gunluk", "aylik", "yillik"], "aralik 'gunluk', 'aylik' veya 'yillik' olmalıdır").default("aylik"),
});

export type ModulRaporQueryDto = z.infer<typeof ModulRaporQuerySchema>;

// ---------------------------------------------------------------------------
// PUT /firmalar/:id/moduller/:mid/api/:apiId/originler (MODULE-STANDARD §1.19
// "Modül Dış API'leri") — randevu'daki ApiKeyOriginlerSchema ile aynı şekil
// (dto/randevu-api-key.dto.ts), core'a taşındı (core jenerik doğrular).
// ---------------------------------------------------------------------------

const MODUL_API_ORIGIN_REGEX = /^https?:\/\/[a-zA-Z0-9.-]+(?::\d{1,5})?$/;

export const ModulApiOriginlerSchema = z.object({
  izinliOriginler: z
    .array(z.string().regex(MODUL_API_ORIGIN_REGEX, "Geçersiz origin (örn. https://firma.com)"))
    .max(20),
});

export type ModulApiOriginlerDto = z.infer<typeof ModulApiOriginlerSchema>;
