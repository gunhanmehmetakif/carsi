/**
 * Müşteri Bulma — frontend modül manifesti (FRONTEND.md §3.1).
 * İki sayfa → sidebar'da açılır grup (tip: "grup").
 * API öneki: /musteri-bulma (id="musteri-bulma").
 */
import type { ModuleManifest } from '@kodbox/module-contract';

export const musteriBulmaManifest: ModuleManifest = {
  id: 'musteri_bulma',
  ad: 'Müşteri Bulma',
  ikon: 'search',
  capabilities: [
    'musteri_bulma.arama.olustur',
    'musteri_bulma.arama.goruntule',
    'musteri_bulma.arama.disari_aktar',
    'musteri_bulma.arama.sil',
  ],
  icOzellikler: [],
  sidebar: {
    tip: 'grup',
    sayfalar: [
      {
        ad: 'Yeni Arama',
        yol: '/musteri-bulma',
        capability: 'musteri_bulma.arama.olustur',
      },
      {
        ad: 'Geçmiş',
        yol: '/musteri-bulma/gecmis',
        capability: 'musteri_bulma.arama.goruntule',
      },
    ],
  },
  tablolar: ['musteri_bulma_arama', 'musteri_bulma_sonuc'],
  realtimeEventler: ['musteri_bulma.arama.durum'],
  hassasAlanlar: [],
  dosyaGorunurluk: 'yok',
  misafirYuzey: null,
  kapi: [],
};
