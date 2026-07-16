/**
 * Müşteri Bulma modülü — realtime event sabitleri (MODULE-STANDARD §1.2 realtimeEventler).
 * Olaylar yalnız ilgili firma odasına yayılır (tenant izolasyonu, §1.5).
 */

export const MusteriBulmaEvents = {
  /** Arama durumu değişti (bekliyor→calisiyor→tamamlandi/hata) → panel canlı ilerleme gösterir. */
  ARAMA_DURUM: "musteri_bulma.arama.durum",
} as const;

export type MusteriBulmaEventType =
  (typeof MusteriBulmaEvents)[keyof typeof MusteriBulmaEvents];

export interface AramaDurumPayload {
  aramaId: string;
  durum: "bekliyor" | "calisiyor" | "tamamlandi" | "hata";
  ilerleme?: number;
  sonucSayisi?: number;
  /** Hedef bölge dışında olduğu için kaydedilmeyen tekil sonuç sayısı. */
  elenenSayisi?: number;
  /** Bu aramanın harcadığı ücretli SerpAPI isteği sayısı (kota birimi). */
  istekSayisi?: number;
  hataMesaji?: string;
}
