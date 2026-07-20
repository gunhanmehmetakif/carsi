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
    // R2 itibarıyla Talepler + Liste + Ayarlar sayfaları gerçek. Rapor
    // (/randevu/rapor) R5 kapsamı — sayfası henüz yazılmadı, sidebar'a
    // eklenmedi (ölü link olmasın diye). Backend randevu.manifest.ts ile
    // senkron: Rapor eklendiğinde iki katmanda birlikte açılır.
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
};
