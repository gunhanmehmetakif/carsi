/**
 * AuditLogService — Platform geneli audit log sorgulama (BACKEND.md §5.5).
 * Tüm kayıtları görür: tenant logları + platform (tenant_id IS NULL) olayları.
 * prisma.admin (RLS bypass) kullanılır — append-only, salt-okunur.
 */
import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";

export interface AuditLogFiltre {
  tenantId?: string;
  actorUserId?: string;
  action?: string;
  resourceType?: string;
  baslangic?: string;
  bitis?: string;
  page?: number;
  limit?: number;
}

export interface AuditLogListeResult {
  data: {
    id: string;
    tenantId: string | null;
    actorUserId: string | null;
    action: string;
    resourceType: string | null;
    resourceId: string | null;
    oldValue: unknown;
    newValue: unknown;
    ip: string | null;
    isRlsBypass: boolean;
    createdAt: string;
  }[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

/**
 * AuditLogService — platform_admin'e açık audit log sorgu servisi.
 *
 * Tüm tenant kayıtları + platform olayları (tenant_id = NULL) okunur.
 * RLS bypass zorunlu → prisma.admin kullanılır.
 * Append-only: SELECT dışında işlem yoktur.
 */
@Injectable()
export class AuditLogService {
  constructor(private readonly prisma: PrismaService) {}

  async listele(filtre: AuditLogFiltre): Promise<AuditLogListeResult> {
    const page = Math.max(1, filtre.page ?? 1);
    const limit = Math.min(100, Math.max(1, filtre.limit ?? 20));
    const skip = (page - 1) * limit;

    // Dinamik WHERE koşulu
    const where: Prisma.AuditLogWhereInput = {};

    if (filtre.tenantId) {
      where.tenantId = filtre.tenantId;
    }
    if (filtre.actorUserId) {
      where.actorUserId = filtre.actorUserId;
    }
    if (filtre.action) {
      where.action = { contains: filtre.action, mode: "insensitive" };
    }
    if (filtre.resourceType) {
      where.resourceType = filtre.resourceType;
    }

    // Tarih aralığı filtresi
    if (filtre.baslangic || filtre.bitis) {
      where.createdAt = {};
      if (filtre.baslangic) {
        where.createdAt.gte = new Date(filtre.baslangic);
      }
      if (filtre.bitis) {
        where.createdAt.lte = new Date(filtre.bitis);
      }
    }

    // Platform geneli — admin (bypass) client ile tüm kayıtlar okunur.
    // SCHEMA.md §3.1: "Platform-kapsamlı erişim DATABASE_URL_ADMIN üzerinden"
    const [kayitlar, total] = await Promise.all([
      this.prisma.admin.auditLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      this.prisma.admin.auditLog.count({ where }),
    ]);

    return {
      data: kayitlar.map((k) => ({
        id: k.id,
        tenantId: k.tenantId ?? null,
        actorUserId: k.actorUserId ?? null,
        action: k.action,
        resourceType: k.resourceType ?? null,
        resourceId: k.resourceId ?? null,
        oldValue: k.oldValue ?? null,
        newValue: k.newValue ?? null,
        ip: k.ip ?? null,
        isRlsBypass: k.isRlsBypass,
        createdAt: k.createdAt.toISOString(),
      })),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }
}
