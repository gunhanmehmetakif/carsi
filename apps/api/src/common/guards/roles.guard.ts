import {
  Injectable,
  CanActivate,
  ExecutionContext,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import { ROLES_KEY } from "../decorators/roles.decorator";
import { forbidden } from "../errors";
import type { CurrentUser } from "../decorators/current-user.decorator";

/**
 * RolesGuard — @Roles() dekoratörüyle belirtilen rolleri kontrol eder.
 * Rol belirtilmemişse her zaman geçer. JwtAuthGuard'dan SONRA kullanılmalıdır.
 *
 * @example
 * \@UseGuards(JwtAuthGuard, RolesGuard)
 * \@Roles('platform_admin')
 * \@Get('firmalar')
 * listFirmalar() { ... }
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<
      CurrentUser["role"][]
    >(ROLES_KEY, [context.getHandler(), context.getClass()]);

    // Rol kısıtlaması yoksa geçer
    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: CurrentUser }>();
    const user = request.user;

    if (!user || !requiredRoles.includes(user.role)) {
      throw forbidden("Bu işlem için gerekli role sahip değilsiniz");
    }

    return true;
  }
}
