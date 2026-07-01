import { Injectable } from "@nestjs/common";
import { PrismaService } from "../core/prisma/prisma.service";

/**
 * Audit log girişi (BUILD CONTRACT §2, SCHEMA.md §3.1).
 * action: capability ile aynı 3-segment biçim `<modül/çekirdek>.<kaynak>.<aksiyon>`
 * örn. "qr.urun.olustur", "core.firma.sil", "core.kullanici.olustur".
 */
export interface AuditLogEntry {
  /** 3-segment capability biçimi, örn. "qr.urun.olustur", "core.kullanici.olustur" */
  action: string;
  resourceType?: string;
  resourceId?: string;
  oldValue?: unknown;
  newValue?: unknown;
  actorUserId?: string | null;
  /** Tenant ID — null ise platform olayı (audit_log.tenant_id = NULL) */
  tenantId?: string | null;
  ip?: string | null;
  /** RLS bypass ile gerçekleştiyse true (SCHEMA.md §3.1) */
  isRlsBypass?: boolean;
}

/**
 * AuditService — tüm create/update/delete + hassas erişim loglaması (prd.md).
 *
 * Yönlendirme:
 *   - tenantId varsa: forCurrentTenant() ile tenant audit_log'una INSERT
 *     (RLS politikası WITH CHECK = tenant_id eşleşmeli → doğru tenant'a yazılır)
 *   - tenantId yoksa (platform olayı): admin client ile bypass INSERT
 *     (tenant_id NULL; isRlsBypass = true)
 *
 * audit_log append-only'dir: UPDATE/DELETE politikası tanımlı değil (SCHEMA.md §3.1).
 */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async log(entry: AuditLogEntry): Promise<void> {
    const data = {
      action: entry.action,
      resourceType: entry.resourceType ?? null,
      resourceId: entry.resourceId ?? null,
      oldValue: (entry.oldValue ?? undefined) as never,
      newValue: (entry.newValue ?? undefined) as never,
      actorUserId: entry.actorUserId ?? null,
      ip: entry.ip ?? null,
    };

    if (entry.tenantId) {
      // Tenant olayı — forCurrentTenant() ile RLS-korumalı INSERT
      const tenantClient = this.prisma.forTenant(entry.tenantId);
      await tenantClient.auditLog.create({
        data: {
          ...data,
          tenantId: entry.tenantId,
          isRlsBypass: entry.isRlsBypass ?? false,
        },
      });
    } else {
      // Platform olayı — admin (bypass) client ile INSERT
      await this.prisma.admin.auditLog.create({
        data: {
          ...data,
          tenantId: null,
          isRlsBypass: true,
        },
      });
    }
  }
}
