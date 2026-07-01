import {
  Injectable,
  CanActivate,
  ExecutionContext,
} from "@nestjs/common";
import type { Request } from "express";
import { unauthenticated } from "../errors";
import type { CurrentUser } from "../decorators/current-user.decorator";

/**
 * JwtAuthGuard — req.user yoksa 401 UNAUTHENTICATED fırlatır.
 *
 * Token doğrulama AuthContextMiddleware tarafından yapılır (req.user set edilir).
 * Bu guard yalnızca kullanıcının varlığını kontrol eder; geçersiz/eksik token
 * middleware'de sessizce geçilir, guard burada reddeder.
 *
 * @example
 * \@UseGuards(JwtAuthGuard)
 * \@Get('me')
 * getMe() { ... }
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: CurrentUser }>();

    if (!request.user) {
      throw unauthenticated();
    }

    return true;
  }
}
