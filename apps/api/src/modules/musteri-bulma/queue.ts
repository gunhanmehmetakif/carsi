/**
 * Müşteri Bulma modülü — BullMQ kuyruk sabiti + iş (job) sözleşmesi.
 * Producer: musteri-bulma.service.ts (enqueue). Consumer: musteri-bulma.worker.ts.
 */

export const MUSTERI_BULMA_QUEUE = "musteri-bulma-arama";

export interface AramaJob {
  aramaId: string;
  tenantId: string;
  userId: string;
  sektor: string;
  lat: number;
  lng: number;
  zoom: number;
}
