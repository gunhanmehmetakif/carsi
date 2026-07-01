import { Injectable, Logger } from "@nestjs/common";
import { PrismaClient } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";

/** super_admin bypass kullanımının audit izi (SCHEMA.md §3.1). */
export interface BypassAuditMeta {
  /** İşlemi yapan platform_admin (varsa). */
  actorUserId?: string | null;
  /** 3-segment biçim, örn. "core.firma.listele", "core.kullanici.olustur". */
  action: string;
  resourceType?: string | null;
  resourceId?: string | null;
  oldValue?: unknown;
  newValue?: unknown;
  ip?: string | null;
  /** Platform olayı değil de bir tenant'a aitse doldurulur (genelde null). */
  tenantId?: string | null;
}

/**
 * RlsBypassService — super_admin RLS bypass'ının TEK kapısı (prd.md, SCHEMA.md §0.2).
 *
 * Bypass yalnız platform-yönetim bağlamında ve **loglu** yapılır: verilen işlem
 * BYPASSRLS rolüyle (admin istemci) çalıştırılır ve AYNI işlemde `audit_log`'a
 * `is_rls_bypass = true` kaydı yazılır. Böylece "tek bypass mekanizması + her
 * kullanım loglanır" garantisi koda gömülür.
 */
@Injectable()
export class RlsBypassService {
  private readonly logger = new Logger(RlsBypassService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Bypass bağlamında bir işlem çalıştır ve kullanımını audit_log'a yaz.
   * @param meta  audit kaydı (action zorunlu)
   * @param work  admin (BYPASSRLS) istemciyle çalışacak iş
   */
  async run<T>(
    meta: BypassAuditMeta,
    work: (admin: PrismaClient) => Promise<T>,
  ): Promise<T> {
    const result = await work(this.prisma.admin);
    await this.writeAudit(meta);
    return result;
  }

  /** Bypass audit kaydı (admin istemci; tenant_id genelde NULL = platform olayı). */
  async writeAudit(meta: BypassAuditMeta): Promise<void> {
    await this.prisma.admin.auditLog.create({
      data: {
        tenantId: meta.tenantId ?? null,
        actorUserId: meta.actorUserId ?? null,
        action: meta.action,
        resourceType: meta.resourceType ?? null,
        resourceId: meta.resourceId ?? null,
        oldValue: (meta.oldValue ?? undefined) as never,
        newValue: (meta.newValue ?? undefined) as never,
        ip: meta.ip ?? null,
        isRlsBypass: true,
      },
    });
  }
}
