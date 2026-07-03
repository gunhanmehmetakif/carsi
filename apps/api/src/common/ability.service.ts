import { Injectable } from "@nestjs/common";
import { PrismaService } from "../core/prisma/prisma.service";
import { can as capCan, anyMatch } from "@kodbox/capability";
import type { CurrentUser } from "./decorators/current-user.decorator";

/**
 * AbilityService — efektif yetki hesaplama motoru (BUILD CONTRACT §2).
 *
 * Efektif yetki = Entitlement ∩ Grant (SCHEMA.md §2.5) — ama yalnız
 * `tenant_user` için. `tenant_admin` bu kesişimden MUAFTIR: firmasının
 * entitlement'larına otomatik sahiptir (grant'a hiç bakılmaz). Bu istisna
 * prd.md'de bilinçli bir karar olarak ilan edilmiştir (2026-07 revizyonu).
 * Yetki token'a gömülmez; her istekte DB'den okunur → anlık geri-alma desteklenir.
 *
 * Rol bazında davranış:
 *   - platform_admin  → getEffectiveCapabilities: ['*'], can: true (DB'ye hiç gitmez)
 *   - tenant_admin    → getEffectiveCapabilities: entitlement'lar aynen,
 *                       can: yalnız entitlement kontrolü (grant'a bakılmaz)
 *   - tenant_user     → entitlement ve grant forCurrentTenant() ile okunur
 *                       (RLS korumalı), @kodbox/capability'nin `can()` ile kesişim
 */
@Injectable()
export class AbilityService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Kullanıcının efektif capability listesini döndürür.
   * platform_admin → ['*']; tenant_admin → entitlement'a otomatik eşit;
   * tenant_user → entitlement ∩ grant.
   */
  async getEffectiveCapabilities(user: CurrentUser): Promise<string[]> {
    if (user.role === "platform_admin") {
      return ["*"];
    }

    if (!user.tenantId) {
      return [];
    }

    // forCurrentTenant() AsyncLocalStorage'dan tenant_id okur (middleware set eder)
    const tenantClient = this.prisma.forCurrentTenant();

    if (user.role === "tenant_admin") {
      // Firma admini grant'tan muaf — firmasının tüm entitlement'larına otomatik sahip.
      const entitlements = await tenantClient.entitlement.findMany({
        select: { capabilityKey: true },
      });
      return entitlements.map((e) => e.capabilityKey);
    }

    const [entitlements, grants] = await Promise.all([
      tenantClient.entitlement.findMany({
        select: { capabilityKey: true },
      }),
      tenantClient.grant.findMany({
        where: { userId: user.userId },
        select: { capabilityKey: true },
      }),
    ]);

    const entitlementKeys = entitlements.map((e) => e.capabilityKey);
    const grantKeys = grants.map((g) => g.capabilityKey);

    // Entitlement ∩ Grant: grant'lardan yalnızca entitlement'ların kapsadıkları
    return grantKeys.filter((gk) => anyMatch(entitlementKeys, gk));
  }

  /**
   * Kullanıcının belirli bir capability için yetkisi var mı?
   * platform_admin → true (bypass); tenant_admin → yalnız entitlement kontrolü
   * (grant'a bakılmaz); tenant_user → entitlement ∩ grant.
   */
  async can(user: CurrentUser, cap: string): Promise<boolean> {
    if (user.role === "platform_admin") {
      return true;
    }

    if (!user.tenantId) {
      return false;
    }

    const tenantClient = this.prisma.forCurrentTenant();

    if (user.role === "tenant_admin") {
      const entitlements = await tenantClient.entitlement.findMany({
        select: { capabilityKey: true },
      });
      return anyMatch(entitlements.map((e) => e.capabilityKey), cap);
    }

    const [entitlements, grants] = await Promise.all([
      tenantClient.entitlement.findMany({
        select: { capabilityKey: true },
      }),
      tenantClient.grant.findMany({
        where: { userId: user.userId },
        select: { capabilityKey: true },
      }),
    ]);

    const entitlementKeys = entitlements.map((e) => e.capabilityKey);
    const grantKeys = grants.map((g) => g.capabilityKey);

    return capCan(entitlementKeys, grantKeys, cap);
  }
}
