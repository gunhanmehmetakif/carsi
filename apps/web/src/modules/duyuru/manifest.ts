/**
 * Duyuru — frontend modül manifesti (FRONTEND.md §3.1).
 * Tek sayfa → sidebar'da düz link (tip: "link").
 * API öneki: /duyurular (id="duyuru").
 */
import type { ModuleManifest } from '@kodbox/module-contract';

export const duyuruManifest: ModuleManifest = {
  id: 'duyuru',
  ad: 'Duyurular',
  ikon: 'megaphone',
  capabilities: [
    'duyuru.duyuru.olustur',
    'duyuru.duyuru.duzenle',
    'duyuru.duyuru.sil',
  ],
  icOzellikler: [],
  sidebar: {
    tip: 'link',
    sayfalar: [
      {
        ad: 'Duyurular',
        yol: '/duyurular',
        capability: 'duyuru.duyuru.*',
      },
    ],
  },
  tablolar: ['duyuru'],
  realtimeEventler: ['duyuru.duyuru.yeni', 'duyuru.duyuru.guncellendi'],
  hassasAlanlar: [],
  dosyaGorunurluk: 'yok',
  misafirYuzey: null,
  kapi: ['aktifDuyurulariGetir(firmaId)'],
};
