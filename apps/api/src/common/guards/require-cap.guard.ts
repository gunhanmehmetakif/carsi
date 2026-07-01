import {
  Injectable,
  CanActivate,
  ExecutionContext,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import { REQUIRE_CAP_KEY } from "../decorators/require-cap.decorator";
import { AbilityService } from "../ability.service";
import { forbidden, unauthenticated } from "../errors";
import type { CurrentUser } from "../decorators/current-user.decorator";

/**
 * RequireCapGuard — @RequireCap(cap) ile belirtilen capability'i kontrol eder.
 * AbilityService.can() üzerinden Entitlement ∩ Grant hesaplar.
 * platform_admin her zaman geçer; yetki yoksa 403 FORBIDDEN fırlatır.
 * Kullanıcı yoksa 401 UNAUTHENTICATED fırlatır.
 *
 * @example
 * \@Post()
 * \@UseGuards(JwtAuthGuard, RequireCapGuard)
 * \@RequireCap('qr.urun.olustur')
 * create(\@Body() dto: CreateUrunDto) { ... }
 */
@Injectable()
export class RequireCapGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly abilityService: AbilityService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const cap = this.reflector.getAllAndOverride<string | undefined>(
      REQUIRE_CAP_KEY,
      [context.getHandler(), context.getClass()],
    );

    // Capability kısıtlaması yoksa geçer
    if (!cap) {
      return true;
    }

    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: CurrentUser }>();
    const user = request.user;

    if (!user) {
      throw unauthenticated("Bu işlem için giriş yapmanız gerekiyor");
    }

    const allowed = await this.abilityService.can(user, cap);
    if (!allowed) {
      throw forbidden();
    }

    return true;
  }
}
