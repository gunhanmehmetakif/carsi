/**
 * Excel/CSV export — eski bul.kodbox.com.tr panelinin kolon mapping'i (server.js
 * §EXPORT ENDPOINTS) native TS'e taşınmıştır. Yalnız en az bir satırda dolu olan
 * kolonlar dahil edilir (boş kolonları göstermeme deseni korunur).
 */
import * as XLSX from "xlsx";
import type { MusteriBulmaSonuc } from "@prisma/client";

interface WebZenginlestirme {
  webEmail?: string | null;
  webPhone?: string | null;
  webWhatsapp?: string | null;
  webFacebook?: string | null;
  webInstagram?: string | null;
  webX?: string | null;
  webYoutube?: string | null;
  webLinkedin?: string | null;
  webTiktok?: string | null;
  webSnapchat?: string | null;
  webPinterest?: string | null;
}

const KOLON_SIRASI: { key: string; etiket: string; al: (s: MusteriBulmaSonuc, i: number) => unknown }[] = [
  { key: "sira", etiket: "SIRA", al: (_s, i) => i + 1 },
  { key: "isim", etiket: "İSİM", al: (s) => s.isim },
  { key: "yorumSayisi", etiket: "YORUM SAYISI", al: (s) => s.yorumSayisi },
  { key: "rating", etiket: "PUAN", al: (s) => s.rating?.toString() },
  { key: "telefon", etiket: "TELEFON", al: (s) => s.telefon },
  { key: "adres", etiket: "ADRES", al: (s) => s.adres },
  { key: "website", etiket: "WEBSİTE", al: (s) => s.website },
  { key: "webEmail", etiket: "E-POSTA", al: (s) => (s.veri as WebZenginlestirme | null)?.webEmail },
  { key: "webPhone", etiket: "TELEFON 2", al: (s) => (s.veri as WebZenginlestirme | null)?.webPhone },
  { key: "webWhatsapp", etiket: "WHATSAPP", al: (s) => (s.veri as WebZenginlestirme | null)?.webWhatsapp },
  { key: "webFacebook", etiket: "FACEBOOK", al: (s) => (s.veri as WebZenginlestirme | null)?.webFacebook },
  { key: "webInstagram", etiket: "INSTAGRAM", al: (s) => (s.veri as WebZenginlestirme | null)?.webInstagram },
  { key: "webX", etiket: "X / TWITTER", al: (s) => (s.veri as WebZenginlestirme | null)?.webX },
  { key: "webYoutube", etiket: "YOUTUBE", al: (s) => (s.veri as WebZenginlestirme | null)?.webYoutube },
  { key: "webLinkedin", etiket: "LINKEDIN", al: (s) => (s.veri as WebZenginlestirme | null)?.webLinkedin },
  { key: "webTiktok", etiket: "TIKTOK", al: (s) => (s.veri as WebZenginlestirme | null)?.webTiktok },
  { key: "webSnapchat", etiket: "SNAPCHAT", al: (s) => (s.veri as WebZenginlestirme | null)?.webSnapchat },
  { key: "webPinterest", etiket: "PINTEREST", al: (s) => (s.veri as WebZenginlestirme | null)?.webPinterest },
];

function bosMu(v: unknown): boolean {
  return v === null || v === undefined || v === "" || v === "0";
}

function satirlariHazirla(sonuclar: MusteriBulmaSonuc[]): { basliklar: string[]; satirlar: unknown[][] } {
  const doluKolonlar = KOLON_SIRASI.filter(
    (k) => k.key === "sira" || sonuclar.some((s, i) => !bosMu(k.al(s, i))),
  );
  const basliklar = doluKolonlar.map((k) => k.etiket);
  const satirlar = sonuclar.map((s, i) => doluKolonlar.map((k) => k.al(s, i) ?? "-"));
  return { basliklar, satirlar };
}

export function aramaExcelBuffer(sonuclar: MusteriBulmaSonuc[]): Buffer {
  const { basliklar, satirlar } = satirlariHazirla(sonuclar);
  const ws = XLSX.utils.aoa_to_sheet([basliklar, ...satirlar]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Sonuçlar");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

function csvHucre(v: unknown): string {
  const s = String(v ?? "");
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function aramaCsvBuffer(sonuclar: MusteriBulmaSonuc[]): Buffer {
  const { basliklar, satirlar } = satirlariHazirla(sonuclar);
  const satirMetinleri = [basliklar, ...satirlar].map((satir) => satir.map(csvHucre).join(","));
  return Buffer.from("﻿" + satirMetinleri.join("\r\n"), "utf-8");
}

export function guvenliDosyaAdi(isim: string, uzanti: string): string {
  const ascii = isim.replace(/[^a-zA-Z0-9_\- ]/g, "_");
  const encoded = encodeURIComponent(isim);
  return `attachment; filename="${ascii}.${uzanti}"; filename*=UTF-8''${encoded}.${uzanti}`;
}
