/**
 * Bildirim tipleri — backend `BildirimOzetDto`/`BildirimListeResult` ile birebir
 * (apps/api/src/core/notifications/notification.service.ts). @kodbox/shared-types'ta
 * tanımlı DEĞİL (BACKEND.md §5.5) — qrApi deseninde olduğu gibi modül kendi tipini
 * tanımlar (bkz. FRONTEND.md §4.11/§6.C.7).
 */

export type BildirimOnem = 'info' | 'uyari' | 'kritik';

export interface BildirimOzetDto {
  /** notification.id — deep-link/okundu işaretleme bu id ile yapılır */
  id: string;
  tur: string;
  baslik: string;
  govde: string | null;
  veri: unknown;
  onem: BildirimOnem;
  kaynakModul: string;
  createdAt: string;
  /** null = okunmadı */
  okunduAt: string | null;
}

export interface BildirimListeMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

/**
 * Push abonelik istek gövdeleri — backend `PushAboneDto`/`PushAbonelikIptalDto`
 * ile birebir (apps/api/src/core/notifications/push-subscription.service.ts,
 * BACKEND.md §5.5). @kodbox/shared-types'ta tanımlı DEĞİL — bkz. BildirimOzetDto notu.
 */
export interface PushAboneRequestDto {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export interface PushAbonelikIptalRequestDto {
  endpoint: string;
}
