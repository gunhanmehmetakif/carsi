import {
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  Logger,
} from "@nestjs/common";
import { PrismaClient } from "@prisma/client";
import { createTenantClient } from "./tenant-extension";
import { getCurrentTenantId } from "./tenant-context";

/**
 * PrismaService — iki bağlantı (DEPLOY.md §3, SCHEMA.md §1.2):
 *   - base  (DATABASE_URL)       : RLS'e TABİ app rolü. Tenant işlemleri buradan.
 *   - admin (DATABASE_URL_ADMIN) : super_admin bypass (BYPASSRLS). Yalnız platform
 *                                  bağlamı + her kullanım audit_log.is_rls_bypass=true.
 *
 * `forTenant(tenantId)` → tenant-scoped genişletilmiş istemci (her işlem
 * `SET LOCAL app.tenant_id` ile sarılır). `forCurrentTenant()` AsyncLocalStorage'dan okur.
 */
@Injectable()
export class PrismaService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  /** RLS'e tabi temel istemci (app rolü). */
  readonly base: PrismaClient;
  /** super_admin bypass istemcisi (BYPASSRLS rolü). */
  readonly admin: PrismaClient;

  constructor() {
    this.base = new PrismaClient({
      datasources: { db: { url: process.env.DATABASE_URL } },
    });
    const adminUrl = process.env.DATABASE_URL_ADMIN ?? process.env.DATABASE_URL;
    this.admin = new PrismaClient({
      datasources: { db: { url: adminUrl } },
    });
  }

  async onModuleInit(): Promise<void> {
    await this.base.$connect();
    await this.admin.$connect();
    this.logger.log("Prisma bağlantıları kuruldu (app + admin/bypass).");
  }

  async onModuleDestroy(): Promise<void> {
    await this.base.$disconnect();
    await this.admin.$disconnect();
  }

  /** Belirli bir tenant bağlamında genişletilmiş istemci. */
  forTenant(tenantId: string) {
    return createTenantClient(this.base, tenantId);
  }

  /** AsyncLocalStorage'daki tenant_id ile genişletilmiş istemci (fail-closed). */
  forCurrentTenant() {
    const tenantId = getCurrentTenantId();
    if (!tenantId) {
      throw new Error(
        "Tenant bağlamı yok: app.tenant_id set edilemez (fail-closed). " +
          "Tenant işlemleri runWithTenant() içinde çalışmalı.",
      );
    }
    return this.forTenant(tenantId);
  }
}
