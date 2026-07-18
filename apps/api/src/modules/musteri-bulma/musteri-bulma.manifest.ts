/**
 * Müşteri Bulma modülü — self-register manifesti (MODULE-STANDARD §1.2, §3.2, §1.17).
 *
 * Yüzey adlandırması (MODULE-STANDARD §1.13):
 *   id=musteri_bulma · klasör=modules/musteri-bulma · panel route=/musteri-bulma
 *   API öneki=/musteri-bulma · capability öneki=musteri_bulma.* · misafirYuzey=null
 *
 * Not: id ile klasör/route/API öneki KASITLI olarak farklıdır (§1.13) — id, platform
 * genelinde `CAPABILITY_PATTERN` (^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*(\.\*)?$) ile
 * doğrulanan capability/audit-action segmentlerinde kullanıldığından TİRE İÇEREMEZ
 * (yalnız harf/rakam/alt çizgi). Route/URL segmentleri (kebab-case) bu kısıtlamaya
 * tabi değildir, o yüzden "musteri-bulma" tireli kalabilir.
 *
 * SerpAPI (google_maps) ile Google Maps'te işletme arar, web sitesinden e-posta/
 * telefon/sosyal medya zenginleştirmesi yapar (eski n8n tabanlı bul.kodbox.com.tr
 * panelinin native BullMQ worker'a taşınmış hali).
 *
 * Kota (§1.17): aylikIstekKotasi — kaynak="sayac", birim = SerpAPI İSTEĞİ (sayfa
 * çağrısı), arama değil (SerpAPI istek başına ücretlendirir). Her sayfa çağrısı
 * worker.ts'te `musteri_bulma.arama.istek` audit'ine yazılır, KotaService bunu
 * otomatik sayar. Platform tavanı = SerpAPI hesabının aylık limiti (super_admin
 * /admin/moduller/musteri-bulma'da girer).
 */
import type { ModuleManifest } from "@kodbox/module-contract";
import { MusteriBulmaEvents } from "./events";

export const manifest: ModuleManifest = {
  id: "musteri_bulma",
  ad: "Müşteri Bulma",
  ikon: "search",
  aciklama: "Google Maps üzerinden sektör ve konuma göre potansiyel müşteri (lead) arama.",
  surum: "1.0.0",
  kategori: "Pazarlama",

  capabilities: [
    "musteri_bulma.arama.olustur",
    "musteri_bulma.arama.goruntule",
    "musteri_bulma.arama.disari_aktar",
    "musteri_bulma.arama.sil",
  ],

  icOzellikler: [],

  sidebar: {
    tip: "grup",
    // Hub (MODULE-STANDARD §1.18) — kök yol artık modülün ana sayfası. "Yeni Arama"
    // formu bu yüzden /musteri-bulma/yeni-arama'ya taşındı: hub, sayfalar[] içinde
    // tekrarlanamaz (aksi halde sidebar'da hem başlık hem alt satır aynı yolu gösterir).
    anaSayfa: "/musteri-bulma",
    sayfalar: [
      {
        ad: "Yeni Arama",
        yol: "/musteri-bulma/yeni-arama",
        capability: "musteri_bulma.arama.olustur",
      },
      {
        ad: "Geçmiş",
        yol: "/musteri-bulma/gecmis",
        capability: "musteri_bulma.arama.goruntule",
      },
    ],
  },

  tablolar: ["musteri_bulma_arama", "musteri_bulma_sonuc"],

  realtimeEventler: [MusteriBulmaEvents.ARAMA_DURUM],

  // Bilinçli olarak boş (SECURITY.md §13): musteri_bulma_sonuc'taki isim/telefon/
  // adres, SerpAPI ile Google Maps'ten çekilen KAMUYA AÇIK işletme verisidir —
  // firmanın kendi müşterisinin özel verisi değil. Şifreleme, listenin tüm amacı
  // olan arama/filtre/sıralamayı kırardı ve koruduğu şey zaten herkese açıktır.
  hassasAlanlar: [],

  dosyaGorunurluk: "yok",

  misafirYuzey: null,

  kapi: [],

  ayarSemasi: [],

  platformAyarSemasi: [],

  kotaSemasi: [
    {
      // Kota birimi = SerpAPI İSTEĞİ (sayfa çağrısı), arama değil — SerpAPI böyle
      // ücretlendirir. Her başarılı çağrı audit_log'a `musteri_bulma.arama.istek`
      // yazar, kota bunu sayar (kaynak="sayac").
      //
      // İstek sayısı arama başına SABİT DEĞİL: tarama, hedef bölgeden sonuç gelmeyi
      // bırakana dek sürer. İlçe hedefli arama tipik olarak birkaç istek; il geneli
      // arama ilin TÜM ilçelerini ayrı ayrı tarar (Balıkesir = 20 ilçe → onlarca
      // istek). Kota bu yüzden her sayfadan önce kontrol edilir ve biterse arama
      // kısmi tamamlanır; panel il geneli aramada tahmini maliyeti önden gösterir.
      key: "aylikIstekKotasi",
      ad: "Aylık SerpAPI İstek Kotası",
      pencere: "aylik",
      kaynak: "sayac",
      action: "musteri_bulma.arama.istek",
      aciklama:
        "Kota birimi = SerpAPI isteği. İlçe hedefli arama birkaç istek; il geneli arama ilin her ilçesini ayrı tarar (onlarca istek). Boş = sınırsız. Platform tavanı SerpAPI hesabının aylık limitidir; firma değeri onu aşamaz.",
      uyariEsigi: 0.9,
    },
  ],
};
