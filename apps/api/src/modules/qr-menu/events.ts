/**
 * QR Menü modülü — realtime event sabitleri (MODULE-STANDARD §1.2 realtimeEventler).
 * Olaylar yalnız ilgili firma odasına yayılır (tenant izolasyonu).
 */

export const QrEvents = {
  /** Misafir garson çağırdı → çalışan ekranına düşer. */
  GARSON_CAGRI_YENI: "qr.garson_cagri.yeni",
  /** Çalışan "İlgilenildi" dedi → tüm çalışanlar senkronize olur. */
  GARSON_CAGRI_GUNCELLENDI: "qr.garson_cagri.guncellendi",
  /** Ürün oluşturuldu / güncellendi / silindi → tüm çalışanlar ve misafir yüzey. */
  URUN_DEGISTI: "qr.urun.degisti",
} as const;

export type QrEventType = (typeof QrEvents)[keyof typeof QrEvents];
