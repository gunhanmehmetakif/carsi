/**
 * Randevu modülü — self-register manifesti (MODULE-STANDARD §1.2, §3.2).
 * Kanonik sözleşme: dosyalar/prd-randevu.md v1.9 "Modül Manifesti" bölümü.
 *
 * id         : "randevu"
 * Panel route: /randevu/*   (Türkçe slug, FRONTEND.md §3.1)
 * API öneki  : /randevu     (MODULE-STANDARD §1.13)
 * Misafir    : yok — `misafirYuzey: null`. Public API farklı bir yüzeydir:
 *   API-key + Turnstile + Origin ile korunan, tenant-branded MİSAFİR UI değil,
 *   entegratöre (firma web sitesi) sunulan bir B2B API yüzeyi (R4'te kurulur:
 *   ApiKeyGuard + randevu_api_key + Turnstile siteverify + Redis rate-limit —
 *   kod tabanında emsalsiz, net-yeni altyapı). `ModuleManifest.misafirYuzey`
 *   tipi tenant-branded subdomain misafir deseni içindir (qr.kodbox.com.tr/{slug}/...)
 *   ve bu yüzeye uymadığından burada kasıtlı olarak kullanılmadı; public uç listesi
 *   PRD §"API Sözleşmesi"nde ve R4'te yazılacak gerçek controller'da yaşar.
 *
 * Randevu, `hassasAlanlar` ilan eden İLK modül (SECURITY.md §13 ilk gerçek tüketici).
 *
 * Not (R0 kapsam): `kapi: []` — şu an başka hiçbir modül randevu verisine ihtiyaç
 * duymuyor; cross-module bağımlılık çıkarsa `randevu.gate.ts` o zaman eklenir
 * (MODULE-STANDARD §3.4, "ops.").
 */
import type { ModuleManifest } from "@kodbox/module-contract";

export const manifest: ModuleManifest = {
  id: "randevu",
  ad: "Randevu",
  ikon: "calendar",
  aciklama: "Randevu takvimi ve yönetimi. Panel, public API ve n8n/otomasyon (WhatsApp) üzerinden randevu alma.",
  surum: "1.1.0", // 1.1.0: n8n/otomasyon API yüzeyi (prd-randevu-n8n.md) — 2 yeni tablo + guard'lar
  kategori: "İşletme",

  capabilities: [
    "randevu.takvim.goruntule",
    "randevu.randevu.olustur",
    "randevu.randevu.duzenle",
    "randevu.randevu.iptal",
    "randevu.rapor.goruntule",
    "randevu.ayarlar.yonet",
  ],

  /**
   * İç-özellik:
   * - `randevu.public_api.*` — Public API (web formu) firmada açık mı? Kapalıysa
   *   API key üretilemez ve public endpoint'ler çalışmaz (R4).
   * - `randevu.n8n_api.*` — n8n/otomasyon API (WhatsApp) firmada açık mı? Kapalıysa
   *   n8n key üretilemez ve `/n8n/randevu/*` uçları 401 döner (prd-randevu-n8n.md §2.1).
   */
  icOzellikler: ["randevu.public_api.*", "randevu.n8n_api.*"],

  sidebar: {
    tip: "grup", // >1 sayfa → açılır grup (MODULE-STANDARD §1.2)
    anaSayfa: "/randevu", // hub — bespoke takvim-workspace (§1.18 muafiyeti, PRD Not #29)
    // Dinamik "bekleyen talep" sayaç rozeti — sayı frontend nav-badge registry'sinden
    // (randevu.ozet → kpi.bekleyen) gelir; backend yalnız drift-parity için taşır.
    rozet: { kaynak: "randevu.bekleyen", capability: "randevu.takvim.goruntule" },
    sayfalar: [
      {
        ad: "Randevu Talepleri",
        yol: "/randevu/talepler",
        capability: "randevu.takvim.goruntule",
        ikon: "clock",
        // NOT: koşullu görünürlük (yalnız onayModu=manuel) ve bekleyenSayisi
        // badge'i ModuleSidebarSayfa tipinde yok (yalnız capability/icOzellik
        // destekler) — bu davranış R1'de sayfa/route seviyesinde uygulanacak,
        // manifest sözleşmesini genişletmeyi gerektirmez.
      },
      {
        ad: "Tüm Randevular",
        yol: "/randevu/liste",
        capability: "randevu.takvim.goruntule",
        ikon: "list",
      },
      {
        ad: "Rapor",
        yol: "/randevu/rapor",
        capability: "randevu.rapor.goruntule",
        ikon: "chart-bar",
      },
      {
        ad: "Ayarlar",
        yol: "/randevu/ayarlar",
        capability: "randevu.ayarlar.yonet",
        ikon: "settings",
      },
    ],
  },

  tablolar: [
    "randevu_ayar",
    "randevu_calisma_saati",
    "randevu_tatil",
    "randevu_sebep",
    "randevu_sebep_ceviri",
    "randevu",
    "randevu_api_key",
    "randevu_kvkk_metin",
    "randevu_calisan",
    "randevu_dil",
    "randevu_etiket",
    "randevu_etiket_iliskisi",
    // n8n/otomasyon API yüzeyi (prd-randevu-n8n.md §4) — 12 → 14 tablo.
    "randevu_n8n_key",
    "randevu_yetkili_telefon",
  ],

  realtimeEventler: [
    "randevu.randevu.yeni",
    "randevu.randevu.beklemede",
    "randevu.randevu.onaylandi",
    "randevu.randevu.tamamlandi",
    "randevu.randevu.gelmedi",
    "randevu.randevu.iptal",
  ],

  /**
   * Boot'ta `information_schema`'ya karşı doğrulanır (SECURITY.md §13,
   * modules-registry.service.ts). 6 alan — kolon isimleri migration'da
   * (0014_randevu) birebir bu isimlerle `text` tipinde oluşturuldu.
   */
  hassasAlanlar: [
    {
      tablo: "randevu",
      kolonSifreli: "kisi_ad_sifreli",
      aciklama: "Kişi adı — PII",
    },
    {
      tablo: "randevu",
      kolonSifreli: "kisi_soyad_sifreli",
      aciklama: "Kişi soyadı — PII",
    },
    {
      tablo: "randevu",
      kolonSifreli: "kisi_telefon_sifreli",
      kolonHmac: "kisi_telefon_hmac",
      aciklama: "Telefon — PII, firma tam numarayı çözüp görür/arar; hmac spam sorgusu için",
    },
    {
      tablo: "randevu",
      kolonSifreli: "diger_sebep_sifreli",
      aciklama: "'Diğer' sebep açık metni — PII/hassas olabilir",
    },
    {
      tablo: "randevu",
      kolonSifreli: "not_sifreli",
      aciklama: "Randevu notu — serbest metin, PII/hassas olabilir",
    },
    {
      tablo: "randevu",
      kolonSifreli: "tamamlama_notu_sifreli",
      aciklama: "Hizmet sonrası tamamlama notu — PII/hassas olabilir",
    },
    {
      tablo: "randevu_yetkili_telefon",
      kolonSifreli: "telefon_sifreli",
      kolonHmac: "telefon_hmac",
      aciklama: "Yetkili personel telefonu — PII; hmac K1 eşleşmesi için (prd-randevu-n8n.md §4.3)",
    },
  ],

  dosyaGorunurluk: "yok",

  misafirYuzey: null,

  /** Dışa açılan kapı — R0'da yok (bkz. dosya başı notu). */
  kapi: [],

  /**
   * Firma-bazlı düz ayar yok — spam/önceden-alma ayarları `randevu_ayar` gerçek
   * kolonlarında yaşar (PRD Mimari #12, v1.9 §1.15 muafiyeti).
   */
  ayarSemasi: [],

  /**
   * Modül Dış API'leri (MODULE-STANDARD §1.19) — süper admin firma-modül
   * detayında "API'ler" sekmesini besler. Randevu'nun tek dış API'si: R4'te
   * kurulan Public Randevu API (API-key + Turnstile + Origin allowlist).
   * Canlı durum `RandevuApiProvider` (§1.19 `ModulApiProvider`) tarafından
   * sağlanır — `firmalar.module.ts`'te `MODUL_API_PROVIDERS`'a bağlanır.
   */
  firmaModulApiler: [
    {
      id: "public",
      ad: "Public Randevu API",
      aciklama: "Entegratöre (firma web sitesi) API-key + Turnstile ile randevu alma yüzeyi.",
      capability: "randevu.public_api.*",
      originDestekli: true,
    },
    {
      id: "n8n",
      ad: "n8n Otomasyon API",
      aciklama: "Sunucu-sunucu otomasyon (n8n/WhatsApp) için API-key + yetkili-telefon ile randevu yönetimi.",
      capability: "randevu.n8n_api.*",
      originDestekli: false,
    },
  ],
};
