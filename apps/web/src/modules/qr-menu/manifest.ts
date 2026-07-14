/**
 * QR Menü — frontend modül manifesti (FRONTEND.md §3.1, MODULE-STANDARD §1.13).
 * Sidebar + capability + realtime event ilan eder. Sidebar sayfaları Sidebar.tsx
 * tarafından entitlement∩grant filtresiyle işlenir (DOM'a hiç basılmaz, yetkisizse).
 *
 * Yüzey adlandırması: id="qr", panel route öneki="/qr-menu", API öneki="/qr".
 */
import type { ModuleManifest } from '@kodbox/module-contract';

export const qrMenuManifest: ModuleManifest = {
  id: 'qr',
  ad: 'QR Menü',
  ikon: 'qr-code',
  aciklama: 'Dijital menü modülünüzün günlük durumu.',
  capabilities: [
    'qr.kategori.yonet',
    'qr.urun.olustur',
    'qr.urun.duzenle',
    'qr.urun.sil',
    'qr.masa.yonet',
    'qr.garson_cagri.yonet',
    'qr.ayarlar.yonet',
  ],
  icOzellikler: ['qr.garson_cagri.*'],
  sidebar: {
    tip: 'grup',
    anaSayfa: '/qr-menu', // hub — grup modüllerde zorunlu (MODULE-STANDARD §1.18)
    sayfalar: [
      {
        ad: 'Kategoriler',
        yol: '/qr-menu/kategoriler',
        capability: 'qr.kategori.yonet',
        ikon: 'tag',
      },
      {
        ad: 'Ürünler',
        yol: '/qr-menu/urunler',
        capability: 'qr.urun.*',
        ikon: 'shopping-bag',
      },
      {
        ad: 'Masalar',
        yol: '/qr-menu/masalar',
        capability: 'qr.masa.yonet',
        ikon: 'layout-grid',
      },
      {
        ad: 'Garson Çağrı',
        yol: '/qr-menu/garson-cagri',
        icOzellik: 'qr.garson_cagri.*',
        ikon: 'bell',
      },
      {
        ad: 'Ayarlar',
        yol: '/qr-menu/ayarlar',
        capability: 'qr.ayarlar.yonet',
        ikon: 'settings',
      },
    ],
  },
  tablolar: ['qr_kategori', 'qr_urun', 'qr_masa', 'qr_garson_cagri', 'qr_menu_ayarlari'],
  realtimeEventler: ['qr.garson_cagri.yeni', 'qr.urun.degisti'],
  hassasAlanlar: [],
  dosyaGorunurluk: 'public',
  misafirYuzey: {
    yolOneki: '/menu',
    publicVeri: ['menu', 'kategori', 'urun'],
    yazmaEylemleri: ['garson_cagri.olustur'],
  },
  kapi: ['aktifMenuyuGetir(tenantId, masaKodu)'],
};


