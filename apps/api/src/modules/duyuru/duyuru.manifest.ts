/**
 * Duyuru modülü manifesti (MODULE-STANDARD.md §3.2, prd.md Duyuru).
 *
 * Yüzey adlandırması (MODULE-STANDARD §1.13):
 *   id=duyuru · klasör=modules/duyuru · panel route=/duyurular
 *   API öneki=/duyurular · capability öneki=duyuru.* · misafirYuzey=null
 *
 * Sidebar: tek sayfa → tip='link' (prd.md, FRONTEND §6.E).
 * Kapı: aktifDuyurulariGetir(tenantId) — QR modülü misafir menüsü kullanır.
 *
 * Not: ModuleManifest tipi core/modules/registered-modules.ts'te yerel kopya olarak
 * tanımlı (circular import önlemek için @kodbox/module-contract doğrudan import edilmez).
 * Şekil registered-modules.ts'teki ModuleManifest[] atamasında doğrulanır.
 */
import type { ModuleManifest } from "@kodbox/module-contract";

export const manifest: ModuleManifest = {
  id: "duyuru",
  ad: "Duyurular",
  ikon: "megaphone",
  aciklama: "Firma içi ve misafire açık duyuru yayınlama.",
  surum: "1.0.0",
  kategori: "Restoran",

  capabilities: [
    "duyuru.duyuru.olustur",
    "duyuru.duyuru.duzenle",
    "duyuru.duyuru.sil",
  ],

  icOzellikler: [],

  sidebar: {
    tip: "link",
    sayfalar: [
      {
        ad: "Duyurular",
        yol: "/duyurular",
        capability: "duyuru.duyuru.olustur",
      },
    ],
  },

  tablolar: ["duyuru"],

  realtimeEventler: ["duyuru.yeni"],

  hassasAlanlar: [],

  dosyaGorunurluk: "yok",

  misafirYuzey: null,

  kapi: ["aktifDuyurulariGetir(tenantId)"],
};
