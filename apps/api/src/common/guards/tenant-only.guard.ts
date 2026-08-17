import { Injectable, CanActivate, ExecutionContext } from "@nestjs/common";
import type { Request } from "express";
import { AppError, unauthenticated } from "../errors";
import type { CurrentUser } from "../decorators/current-user.decorator";

/**
 * TenantOnlyGuard — firma (tenant) bağlamı ZORUNLU olan uçların kapısı.
 *
 * Sorun (KVKK denetimi bulgu B13, `prd-kvkk.md` K0): `platform_admin` için
 * `AbilityService.can()` her zaman `true` döner, yani `RequireCapGuard`'ı geçer;
 * ama JWT'sinde `tenantId` yoktur → servis `prisma.forCurrentTenant()` çağırdığında
 * fail-closed **500** fırlatır. Veri sızmaz (doğru sonuç), ama yanlış sinyal:
 * "sunucu hatası" gibi görünür, oysa bu bilinçli bir yetki sınırıdır.
 *
 * Bu guard o sınırı açık hale getirir: tenant bağlamı yoksa **403 TENANT_BAGLAMI_YOK**.
 *
 * Kullanım (modül controller'larında, RequireCapGuard'dan ÖNCE):
 *   @UseGuards(JwtAuthGuard, TenantOnlyGuard, RequireCapGuard)
 *
 * Platform yüzeyleri (`/admin/*`, `/firmalar/*`) bu guard'ı KULLANMAZ — onlar
 * `RolesGuard` + `@Roles("platform_admin")` ile korunur.
 */
@Injectable()
export class TenantOnlyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: CurrentUser }>();
    const user = request.user;

    if (!user) {
      throw unauthenticated("Bu işlem için giriş yapmanız gerekiyor");
    }

    if (!user.tenantId) {
      throw new AppError(
        "TENANT_BAGLAMI_YOK",
        "Bu uç yalnız firma kullanıcıları içindir; platform yöneticisi firma verisine bu yoldan erişemez.",
        undefined,
        403,
      );
    }

    return true;
  }
}
