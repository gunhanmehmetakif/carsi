/**
 * QR Menü modülü — self-register manifesti (MODULE-STANDARD §1.2, §3.2).
 *
 * id         : "qr"  (capability öneki, DB module.id)
 * Panel route: /qr-menu/*   (Türkçe slug, FRONTEND.md §3.1)
 * API öneki  : /qr          (MODULE-STANDARD §1.13)
 * Misafir    : /menu        (qr.kodbox.com.tr/{slug}/menu/[masaKodu])
 */
import type { ModuleManifest } from "@kodbox/module-contract";

export const manifest: ModuleManifest = {
  id: "qr",
  ad: "QR Menü",
  ikon: "qr-code",
  aciklama: "Masa bazlı dijital menü, QR ile misafir erişimi ve garson çağırma.",
  surum: "1.0.0",
  kategori: "Restoran",

  capabilities: [
    "qr.kategori.yonet",
    "qr.urun.olustur",
    "qr.urun.duzenle",
    "qr.urun.sil",
    "qr.masa.yonet",
    "qr.garson_cagri.yonet",
    "qr.ayarlar.yonet",
  ],

  /**
   * İç-özellik: Garson çağırma (entitlement = qr.garson_cagri.*).
   * Kapalıysa capability verilemez; UI'da hiç işlenmez (FRONTEND.md §3.1).
   */
  icOzellikler: ["qr.garson_cagri.*"],

  sidebar: {
    tip: "grup", // >1 sayfa → açılır grup (MODULE-STANDARD §1.2)
    anaSayfa: "/qr-menu", // hub — grup modüllerde zorunlu (MODULE-STANDARD §1.18)
    sayfalar: [
      {
        ad: "Kategoriler",
        yol: "/qr-menu/kategoriler",
        capability: "qr.kategori.yonet",
      },
      {
        ad: "Ürünler",
        yol: "/qr-menu/urunler",
        capability: "qr.urun.*",
      },
      {
        ad: "Masalar",
        yol: "/qr-menu/masalar",
        capability: "qr.masa.yonet",
      },
      {
        ad: "Garson Çağrı",
        yol: "/qr-menu/garson-cagri",
        icOzellik: "qr.garson_cagri.*", // İç-özellik entitlement açıksa görünür
      },
      {
        ad: "Ayarlar",
        yol: "/qr-menu/ayarlar",
        capability: "qr.ayarlar.yonet",
      },
    ],
  },

  tablolar: ["qr_kategori", "qr_urun", "qr_masa", "qr_garson_cagri", "qr_menu_ayarlari"],

  realtimeEventler: [
    "qr.garson_cagri.yeni",
    "qr.garson_cagri.guncellendi",
    "qr.urun.degisti",
  ],

  hassasAlanlar: [], // QR menüde PII/hassas alan yok (açıkça ilan edildi)

  /**
   * Ürün görselleri misafire açık (public) → R2 public bucket.
   * Firma izolasyonu key öneki (tenant/<id>/...) ile korunur (FilesService).
   */
  dosyaGorunurluk: "public",

  misafirYuzey: {
    yolOneki: "/menu", // qr.kodbox.com.tr/{slug}/menu/[masaKodu]
    publicVeri: ["menu", "kategori", "urun"],
    yazmaEylemleri: ["garson_cagri.olustur"], // Yalnız entitlement açıksa
  },

  /** Dışa açılan kapı (MODULE-STANDARD §3.4) — şu an cross-module dep yok. */
  kapi: [],

  /** Firma-bazlı düz ayar yok — modülün tek limit alanı (`urunLimiti`) artık kota (aşağıda). */
  ayarSemasi: [],

  /**
   * Kota şeması (MODULE-STANDARD §1.17 "Modül Platform Ayarları & Kota").
   * Efektif limit = min(firma, platform tavanı); hem `/admin/moduller/qr` (platform)
   * hem `/admin/firmalar/:id/moduller/qr` (firma) ekranından aynı alan üzerinden düzenlenir.
   */
  kotaSemasi: [
    {
      key: "urunLimiti",
      ad: "Ürün Limiti",
      pencere: "toplam",
      kaynak: "mevcut", // canlı satır sayısı (aktif ürün adedi)
      aciklama: "Aktif ürün sayısı üst sınırı. Boş bırakılırsa sınırsız.",
    },
    {
      key: "aylikUrunEkleme",
      ad: "Aylık Ürün Ekleme",
      pencere: "aylik",
      kaynak: "sayac", // audit_log'ta qr.urun.olustur sayımı, bu takvim ayı
      action: "qr.urun.olustur",
      aciklama: "Bu ay eklenebilecek yeni ürün sayısı üst sınırı. Boş bırakılırsa sınırsız.",
      uyariEsigi: 0.9,
    },
  ],
};
