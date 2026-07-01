/**
 * AuditLogController — GET /audit-log (BACKEND.md §5.5).
 * Yalnız platform_admin. Append-only, salt-okuma. prisma.admin bypass.
 * Filtre: tenantId, actorUserId, action, resourceType, baslangic, bitis + sayfalama.
 */
import {
  Controller,
  Get,
  Query,
  UseGuards,
} from "@nestjs/common";
import { JwtAuthGuard } from "../../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../../common/guards/roles.guard";
import { Roles } from "../../../common/decorators/roles.decorator";
import { AuditLogService } from "./audit-log.service";

@Controller("audit-log")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles("platform_admin")
export class AuditLogController {
  constructor(private readonly auditLogService: AuditLogService) {}

  /**
   * GET /api/v1/audit-log
   * Platform geneli tüm audit kayıtları (platform_admin).
   * Filtre: tenantId, actorUserId, action, resourceType, baslangic, bitis.
   * Sayfalama: page, limit.
   * Yanıt: { data: AuditLogDto[], meta: { page, limit, total, totalPages } }
   *
   * Append-only salt-okuma — yazma işlemi yoktur.
   * RLS bypass (prisma.admin) — tüm tenant + platform kayıtları görülür.
   */
  @Get()
  async listele(
    @Query("tenantId") tenantId?: string,
    @Query("actorUserId") actorUserId?: string,
    @Query("action") action?: string,
    @Query("resourceType") resourceType?: string,
    @Query("baslangic") baslangic?: string,
    @Query("bitis") bitis?: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
  ) {
    return this.auditLogService.listele({
      tenantId,
      actorUserId,
      action,
      resourceType,
      baslangic,
      bitis,
      page: page ? parseInt(page, 10) : 1,
      limit: limit ? parseInt(limit, 10) : 20,
    });
  }
}
