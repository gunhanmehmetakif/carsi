/**
 * Müşteri Bulma modülü — BullMQ kuyruk sabiti + iş (job) sözleşmesi.
 * Producer: musteri-bulma.service.ts (enqueue). Consumer: musteri-bulma.worker.ts.
 */

export const MUSTERI_BULMA_QUEUE = "musteri-bulma-arama";

import type { TaramaNoktasi } from "./data/tr-konumlar";

export interface AramaJob {
  aramaId: string;
  tenantId: string;
  userId: string;
  sektor: string;
  /** Bölge filtresinin hedefi — dönen her adres buna göre elenir. */
  hedefIl: string;
  /** null → il geneli arama; yalnız il eşleşmesi aranır. */
  hedefIlce: string | null;
  /** Sırayla taranacak koordinatlar (ilçe hedefliyse 1, il geneliyse ilin tüm ilçeleri). */
  noktalar: TaramaNoktasi[];
  zoom: number;
}
