/**
 * Audit Log DTO sözleşmesi — BACKEND.md §5.5 / GET /audit-log.
 * Append-only; super_admin RLS bypass olayları da görünür (is_rls_bypass).
 */
import type { ListQuery } from "../envelope.js";

/** Audit kaydı (append-only — SCHEMA §3.1). */
export interface AuditLogDto {
  id: string;
  tenantId: string | null;
  actorUserId: string | null;
  /** Capability ile aynı 3-segment biçim: `<modül/çekirdek>.<kaynak>.<aksiyon>`. */
  action: string;
  resourceType: string | null;
  resourceId: string | null;
  oldValue: unknown | null;
  newValue: unknown | null;
  ip: string | null;
  /** super_admin bypass izi. */
  isRlsBypass: boolean;
  createdAt: string;
}

export type AuditLogListeDto = AuditLogDto[];

/** GET /audit-log filtreleri. */
export interface AuditLogQuery extends ListQuery {
  tenantId?: string;
  actorUserId?: string;
  action?: string;
  resourceType?: string;
  /** ISO tarih aralığı. */
  baslangic?: string;
  bitis?: string;
}
