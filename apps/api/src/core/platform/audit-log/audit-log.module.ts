/**
 * AuditLogModule — Platform audit log modülü (BACKEND.md §5.5).
 * GET /audit-log — yalnız platform_admin, prisma.admin bypass.
 * Append-only salt-okuma.
 */
import { Module } from "@nestjs/common";
import { AuditLogController } from "./audit-log.controller";
import { AuditLogService } from "./audit-log.service";

@Module({
  controllers: [AuditLogController],
  providers: [AuditLogService],
})
export class AuditLogModule {}
