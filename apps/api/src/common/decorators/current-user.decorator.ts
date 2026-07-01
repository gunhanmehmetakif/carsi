import { createParamDecorator, ExecutionContext } from "@nestjs/common";

/**
 * Kimlik doğrulaması yapılmış kullanıcı bilgisi (BUILD CONTRACT §2).
 * JWT payload'dan AuthContextMiddleware tarafından req.user'a yazılır.
 * types/express.d.ts'de express.Request.user alanı ile uyumlu tip.
 */
export interface CurrentUser {
  userId: string;
  tenantId: string | null;
  role: "platform_admin" | "tenant_admin" | "tenant_user";
}

/**
 * @CurrentUser() — route handler parametresine `req.user` enjekte eder.
 * JwtAuthGuard ile birlikte kullanılmalıdır; guard çalışmazsa undefined olabilir.
 *
 * @example
 * \@Get('me')
 * \@UseGuards(JwtAuthGuard)
 * getMe(\@CurrentUser() user: CurrentUser) { ... }
 */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): CurrentUser => {
    const request = ctx.switchToHttp().getRequest<{ user?: CurrentUser }>();
    return request.user as CurrentUser;
  },
);
