/**
 * Randevu — frontend modül manifesti (FRONTEND.md §3.1, MODULE-STANDARD §1.13).
 * Kanonik sözleşme: dosyalar/prd-randevu.md v1.9 "Modül Manifesti" bölümü —
 * backend `randevu.manifest.ts` ile birebir senkron tutulur (elle; iki katman
 * ayrı derlenir, drift API'nin boot-time + web'in dev-time doğrulamasıyla yakalanır).
 *
 * id="randevu" · panel route=/randevu · API öneki=/randevu · misafirYuzey=null
 * (public API tenant-branded misafir yüzeyi değildir — B2B API-key entegrasyonu, R4).
 *
 * Hub (§1.18 muafiyeti, PRD Not #29): `/randevu` bespoke bir takvim-workspace'tir,
 * jenerik `ModulNabizSayfasi` KULLANMAZ — ama `anaSayfa` yine ilan edilir (sidebar
 * grup başlığı bu yola gider) ve `sayfalar[]` içinde tekrarlanmaz.
 */
import type { ModuleManifest } from '@kodbox/module-contract';

export const randevuManifest: ModuleManifest = {
  id: 'randevu',
  ad: 'Randevu',
  ikon: 'calendar',
  aciklama: 'Randevu takvimi ve yönetimi. Panel ve public API üzerinden randevu alma.',
  capabilities: [
    'randevu.takvim.goruntule',
    'randevu.randevu.olustur',
    'randevu.randevu.duzenle',
    'randevu.randevu.iptal',
    'randevu.rapor.goruntule',
    'randevu.ayarlar.yonet',
  ],
  icOzellikler: ['randevu.public_api.*'],
  sidebar: {
    tip: 'grup',
    anaSayfa: '/randevu',
    // Dinamik "bekleyen talep" sayaç rozeti — sayı lib/nav-badges.ts registry'sinden
    // (randevu.ozet → kpi.bekleyen) çekilir; backend manifest ile senkron.
    rozet: { kaynak: 'randevu.bekleyen', capability: 'randevu.takvim.goruntule' },
    // R5 itibarıyla Rapor sayfası (/randevu/rapor) gerçek — backend
    // randevu.manifest.ts ile senkron (dev-time drift doğrulaması).
    sayfalar: [
      {
        ad: 'Randevu Talepleri',
        yol: '/randevu/talepler',
        capability: 'randevu.takvim.goruntule',
        ikon: 'clock',
      },
      {
        ad: 'Tüm Randevular',
        yol: '/randevu/liste',
        capability: 'randevu.takvim.goruntule',
        ikon: 'list',
      },
      {
        ad: 'Rapor',
        yol: '/randevu/rapor',
        capability: 'randevu.rapor.goruntule',
        ikon: 'chart-bar',
      },
      {
        ad: 'Ayarlar',
        yol: '/randevu/ayarlar',
        capability: 'randevu.ayarlar.yonet',
        ikon: 'settings',
      },
    ],
  },
  tablolar: [
    'randevu_ayar',
    'randevu_calisma_saati',
    'randevu_tatil',
    'randevu_sebep',
    'randevu_sebep_ceviri',
    'randevu',
    'randevu_api_key',
    'randevu_kvkk_metin',
    'randevu_calisan',
    'randevu_dil',
    'randevu_etiket',
    'randevu_etiket_iliskisi',
  ],
  realtimeEventler: [
    'randevu.randevu.yeni',
    'randevu.randevu.beklemede',
    'randevu.randevu.onaylandi',
    'randevu.randevu.tamamlandi',
    'randevu.randevu.gelmedi',
    'randevu.randevu.iptal',
  ],
  hassasAlanlar: [
    { tablo: 'randevu', kolonSifreli: 'kisi_ad_sifreli' },
    { tablo: 'randevu', kolonSifreli: 'kisi_soyad_sifreli' },
    { tablo: 'randevu', kolonSifreli: 'kisi_telefon_sifreli', kolonHmac: 'kisi_telefon_hmac' },
    { tablo: 'randevu', kolonSifreli: 'diger_sebep_sifreli' },
    { tablo: 'randevu', kolonSifreli: 'not_sifreli' },
    { tablo: 'randevu', kolonSifreli: 'tamamlama_notu_sifreli' },
  ],
  dosyaGorunurluk: 'yok',
  misafirYuzey: null,
  kapi: [],
  ayarSemasi: [],
  // Modül Dış API'leri (MODULE-STANDARD §1.19) — backend randevu.manifest.ts
  // ile senkron tutulur (dev-time doğrulama). Bkz. RandevuApiProvider.
  firmaModulApiler: [
    {
      id: 'public',
      ad: 'Public Randevu API',
      aciklama: 'Entegratöre (firma web sitesi) API-key + Turnstile ile randevu alma yüzeyi.',
      capability: 'randevu.public_api.*',
      originDestekli: true,
    },
    {
      id: 'n8n',
      ad: 'n8n Otomasyon API',
      aciklama: 'Sunucu-sunucu otomasyon (n8n/WhatsApp) için API-key + yetkili-telefon ile randevu yönetimi.',
      capability: 'randevu.n8n_api.*',
      originDestekli: false,
    },
  ],
};
