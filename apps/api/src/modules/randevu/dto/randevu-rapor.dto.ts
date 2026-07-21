/**
 * Randevu rapor DTO şemaları — Zod v4 (BACKEND.md §5.4).
 * Kanonik sözleşme: dosyalar/prd-randevu.md v1.9 "Rapor — /randevu/rapor" +
 * "API Sözleşmesi" (`GET /randevu/rapor/ozet`, `GET /randevu/rapor/detay`).
 *
 * `randevu.rapor.goruntule` yetkisiyle korunur (takvim yetkisinden ayrı — çalışan
 * performansı kırılımı takvimi gören her tenant_user'a açık olmasın, PRD v1.9 §4).
 *
 * baslangic/bitis verilmezse servis "son 30 gün"e düşer (Istanbul TZ) — varsayılan
 * hesabı `istanbulSimdi()` gerektirdiğinden zod'da değil serviste yapılır.
 */
import { z } from "zod";

const TARIH_REGEX = /^\d{4}-\d{2}-\d{2}$/;

// ---------------------------------------------------------------------------
// GET /randevu/rapor/ozet?baslangic=&bitis=
// ---------------------------------------------------------------------------
export const RaporOzetQuerySchema = z.object({
  baslangic: z.string().regex(TARIH_REGEX, "YYYY-MM-DD formatında olmalı").optional(),
  bitis: z.string().regex(TARIH_REGEX, "YYYY-MM-DD formatında olmalı").optional(),
});
export type RaporOzetQuery = z.infer<typeof RaporOzetQuerySchema>;

// ---------------------------------------------------------------------------
// GET /randevu/rapor/detay?baslangic=&bitis=&gruplama=
// ---------------------------------------------------------------------------
export const RaporDetayQuerySchema = z.object({
  baslangic: z.string().regex(TARIH_REGEX, "YYYY-MM-DD formatında olmalı").optional(),
  bitis: z.string().regex(TARIH_REGEX, "YYYY-MM-DD formatında olmalı").optional(),
  gruplama: z.enum(["gunluk", "aylik"]).optional().default("gunluk"),
});
export type RaporDetayQuery = z.infer<typeof RaporDetayQuerySchema>;
