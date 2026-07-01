/**
 * Çöp Kutusu DTO sözleşmesi — BACKEND.md §5.5.
 * Endpoints: GET /cop-kutusu, POST /cop-kutusu/:id/geri-yukle (30 gün).
 */
import type { TrashTur } from "../enums.js";

/** Çöp kutusu kaydı (SCHEMA §3.2 trash_item). */
export interface TrashItemDto {
  id: string;
  tenantId: string | null;
  tur: TrashTur;
  /** Görüntülenecek ad (firma adı / modül adı). */
  ad: string;
  deletedBy: string | null;
  deletedAt: string;
  purgeAt: string;
  /** Kalan gün (UI uyarı rengi için). */
  kalanGun: number;
}

export type TrashListeDto = TrashItemDto[];

/** POST /cop-kutusu/:id/geri-yukle yanıtı. */
export interface GeriYukleResponseDto {
  id: string;
  restoredAt: string;
}
