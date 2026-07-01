import { Injectable } from "@nestjs/common";
import { PrismaService } from "../core/prisma/prisma.service";
import { can as capCan, anyMatch } from "@kodbox/capability";
import type { CurrentUser } from "./decorators/current-user.decorator";

/**
 * AbilityService — efektif yetki hesaplama motoru (BUILD CONTRACT §2).
 *
 * Efektif yetki = Entitlement ∩ Grant (SCHEMA.md §2.5).
 * Yetki token'a gömülmez; her istekte DB'den okunur → anlık geri-alma desteklenir.
 *
 * platform_admin için:
 *   - getEffectiveCapabilities → ['*']
 *   - can → true (bypass, herhangi bir DB sorgusu yapılmaz)
 *
 * Tenant kullanıcıları için:
 *   - entitlement ve grant forCurrentTenant() ile okunur (RLS korumalı)
 *   - @kodbox/capability'nin `can()` fonksiyonu ile kesişim hesaplanır
 */
@Injectable()
export class AbilityService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Kullanıcının efektif capability listesini döndürür.
   * platform_admin → ['*'], tenant kullanıcısı → entitlement ∩ grant.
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
   * platform_admin → true, yetki motoru çalışmaz.
   */
  async can(user: CurrentUser, cap: string): Promise<boolean> {
    if (user.role === "platform_admin") {
      return true;
    }

    if (!user.tenantId) {
      return false;
    }

    const tenantClient = this.prisma.forCurrentTenant();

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
